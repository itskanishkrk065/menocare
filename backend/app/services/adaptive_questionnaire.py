"""Adaptive Questionnaire Engine for MenoCare.

Implements:
1. Exactly 7 fixed daily core questions presented every day.
2. Exactly 6 rotating questions per daily assessment with guaranteed 100% cycle coverage.
3. Deterministic adaptive follow-up questions with stable IDs and rule traceability.
4. Robust session state management: save & resume, interruption recovery, and completion integrity.
5. Patient-isolated deterministic rotation tracking and unanswered question recovery.
6. On completion: sync into the legacy Assessment/Response/BleedingRecord models and run the
   deterministic anomaly engine so adaptive check-ins raise the same alerts as daily check-ins.
"""

from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Optional, Any, Tuple
import copy
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from backend.app.models import (
    QuestionnaireSession, PatientRotationTracker, Assessment, Response, BleedingRecord,
    AnomalyAlert, PatientProfile, PatientDoctorAccess, DoctorProfile, LabReport, LabAnalyte,
    PatientMedication,
)
from backend.app.analytics.anomaly import AnomalyAlertEngine
from backend.app.analytics.patient_bundle import invalidate_patient_records
from backend.app.services.clinical_state_service import information_gain_priority, schedule_snapshot_refresh
from backend.app.core.json_types import decode_json_if_serialized

VALID_BLEEDING_STATUSES = frozenset({"none", "spotting", "light", "normal", "heavy"})
_INTERNAL_ANSWER_KEY_NOTES = "_additional_notes"


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    """Normalizes naive or tz-aware datetimes to UTC for safe cross-DB comparisons."""
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def _extract_optional_int(value: Any) -> Optional[int]:
    """Safely extracts an integer (rejecting bool and None) without raising TypeError."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float) and value.is_integer():
        return int(value)
    if isinstance(value, str):
        s = value.strip()
        if s and (s.isdigit() or (s.startswith("-") and s[1:].isdigit())):
            return int(s)
    return None


def _safe_int(value: Any, default: int = 0) -> int:
    """Safely coerces a value to int, falling back to default when None or invalid."""
    extracted = _extract_optional_int(value)
    return extracted if extracted is not None else default


def _extract_answer_intensity(ans: Any) -> Optional[int]:
    """Extracts Likert intensity from either a dict {'intensity': ...} or a plain int."""
    if isinstance(ans, dict):
        return _extract_optional_int(ans.get("intensity"))
    return _extract_optional_int(ans)


def _intensity_at_least(ans: Any, threshold: int) -> bool:
    """Safely checks whether an answer's intensity meets or exceeds threshold."""
    val = _extract_answer_intensity(ans)
    return val is not None and val >= threshold


def _trigger_heavy_bleeding(ans: Any) -> bool:
    """Triggers heavy bleeding screen ONLY on heavy bleeding, or normal bleeding with clots or severe pain (>=3)."""
    if isinstance(ans, str):
        return ans.strip().lower() == "heavy"
    if not isinstance(ans, dict):
        return False
    raw_status = ans.get("bleeding_status")
    if raw_status is None:
        raw_status = ans.get("status")
    status = raw_status.strip().lower() if isinstance(raw_status, str) else ""
    if status == "heavy":
        return True
    if status == "normal":
        if bool(ans.get("has_clots")):
            return True
        pain = _extract_optional_int(ans.get("pelvic_pain_intensity"))
        return pain is not None and pain >= 3
    return False


def _indicates_clots_or_soaking(flow_ans: Any) -> bool:
    """Interprets ADAPT_BL_FLOW answer (bool, int, str, or dict) for clots/soaking."""
    if flow_ans is None:
        return False
    if isinstance(flow_ans, bool):
        return flow_ans
    if isinstance(flow_ans, (int, float)):
        return flow_ans >= 1
    if isinstance(flow_ans, str):
        norm = flow_ans.strip().lower()
        if not norm or norm in ("no", "n", "false", "0", "none"):
            return False
        if norm.startswith(("no ", "not ", "never ", "false")):
            return False
        return norm in ("yes", "y", "true", "1") or ("clot" in norm) or ("soak" in norm)
    if isinstance(flow_ans, dict):
        if bool(flow_ans.get("has_clots")) or bool(flow_ans.get("clots")) or bool(flow_ans.get("soaking")):
            return True
        for key in ("answer", "value", "response", "boolean", "text_response", "notes"):
            if key in flow_ans and flow_ans[key] is not None:
                if _indicates_clots_or_soaking(flow_ans[key]):
                    return True
        intensity = _extract_optional_int(flow_ans.get("intensity"))
        if intensity is not None and intensity >= 1:
            return True
    return False

# ---------------------------------------------------------------------------
# 1. QUESTION BANK SPECIFICATION
# ---------------------------------------------------------------------------

CORE_QUESTIONS: List[Dict[str, Any]] = [
    {
        "code": "CORE_VM_HF",
        "category": "core",
        "domain": "vasomotor",
        "name": "Hot Flashes",
        "prompt_text": "Did you experience hot flashes or sudden flushing in the past 24 hours?",
        "input_type": "likert_0_4",
        "requires_frequency": True,
        "frequency_label": "Number of episodes",
        "is_required": True,
    },
    {
        "code": "CORE_VM_NS",
        "category": "core",
        "domain": "vasomotor",
        "name": "Night Sweats",
        "prompt_text": "Did you experience night sweats that woke you or drenched clothing/bedding?",
        "input_type": "likert_0_4",
        "requires_frequency": True,
        "frequency_label": "Awakenings caused by sweats",
        "is_required": True,
    },
    {
        "code": "CORE_SL_DIS",
        "category": "core",
        "domain": "sleep",
        "name": "Sleep Disruption",
        "prompt_text": "How disrupted, restless, or fragmented was your sleep last night?",
        "input_type": "likert_0_4",
        "requires_frequency": False,
        "is_required": True,
    },
    {
        "code": "CORE_PS_MOOD",
        "category": "core",
        "domain": "psychological",
        "name": "Mood Instability",
        "prompt_text": "How intense were your mood swings, low mood, or tearfulness today?",
        "input_type": "likert_0_4",
        "requires_frequency": False,
        "is_required": True,
    },
    {
        "code": "CORE_PS_ANX",
        "category": "core",
        "domain": "psychological",
        "name": "Anxiety & Tension",
        "prompt_text": "Did you feel unexplained anxiety, nervousness, or inner tension?",
        "input_type": "likert_0_4",
        "requires_frequency": False,
        "is_required": True,
    },
    {
        "code": "CORE_PH_FAT",
        "category": "core",
        "domain": "somatic",
        "name": "Physical Fatigue",
        "prompt_text": "How severe was your physical fatigue or lack of energy today?",
        "input_type": "likert_0_4",
        "requires_frequency": False,
        "is_required": True,
    },
    {
        "code": "CORE_BL_STAT",
        "category": "core",
        "domain": "menstrual",
        "name": "Bleeding & Cycle Status",
        "prompt_text": "What was your menstrual bleeding or spotting status today?",
        "input_type": "categorical_bleeding",  # 'none', 'spotting', 'light', 'normal', 'heavy'
        "requires_frequency": False,
        "is_required": True,
    },
]

ROTATING_QUESTION_BANK: List[Dict[str, Any]] = [
    {
        "code": "ROT_COG_FOG",
        "category": "rotating",
        "domain": "neurocognitive",
        "name": "Brain Fog",
        "prompt_text": "Did you experience difficulty concentrating, mental exhaustion, or brain fog?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_MSK_JNT",
        "category": "rotating",
        "domain": "musculoskeletal",
        "name": "Joint Discomfort",
        "prompt_text": "Did you have joint aches, morning stiffness, or muscular pain?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_URO_DRY",
        "category": "rotating",
        "domain": "urogenital",
        "name": "Vaginal Dryness",
        "prompt_text": "Did you notice vaginal dryness, itching, or discomfort with intimacy?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_CAR_PAL",
        "category": "rotating",
        "domain": "cardiac",
        "name": "Heart Palpitations",
        "prompt_text": "Did you experience unexpected heart fluttering, racing, or pounding?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_SKN_DRY",
        "category": "rotating",
        "domain": "dermatological",
        "name": "Skin Changes",
        "prompt_text": "Did you experience unusual skin dryness, itching, or tingling sensations?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_GAS_BLT",
        "category": "rotating",
        "domain": "gastrointestinal",
        "name": "Abdominal Bloating",
        "prompt_text": "Did you feel noticeable abdominal bloating, fluid retention, or digestive distress?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_COG_MEM",
        "category": "rotating",
        "domain": "neurocognitive",
        "name": "Memory Lapses",
        "prompt_text": "Did you experience short-term memory slips, misplacing words or everyday items?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_URO_URG",
        "category": "rotating",
        "domain": "urogenital",
        "name": "Urinary Urgency",
        "prompt_text": "Did you experience increased urinary frequency, urgency, or nighttime bathroom trips?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_SEX_LIB",
        "category": "rotating",
        "domain": "sexual_health",
        "name": "Libido & Intimacy",
        "prompt_text": "Have you noticed changes in sexual desire or comfort during intimate activity?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_NEU_HA",
        "category": "rotating",
        "domain": "neurological",
        "name": "Headaches & Migraines",
        "prompt_text": "Did you suffer from tension headaches, hormonal migraines, or head pressure?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_PS_IRR",
        "category": "rotating",
        "domain": "psychological",
        "name": "Irritability",
        "prompt_text": "Did you feel an unusually short temper, quick irritability, or sensory overwhelm?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_SL_EMA",
        "category": "rotating",
        "domain": "sleep",
        "name": "Early Awakening",
        "prompt_text": "Did you wake up 2+ hours earlier than intended, unable to fall back asleep?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_MSK_BCK",
        "category": "rotating",
        "domain": "musculoskeletal",
        "name": "Back & Pelvic Ache",
        "prompt_text": "Did you experience lower back ache, pelvic heaviness, or muscle stiffness?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_THY_CHL",
        "category": "rotating",
        "domain": "metabolic",
        "name": "Cold Sensitivity",
        "prompt_text": "Did you experience heightened sensitivity to cold, shivering, or cold extremities?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_MET_APP",
        "category": "rotating",
        "domain": "metabolic",
        "name": "Appetite & Cravings",
        "prompt_text": "Did you notice sudden cravings for sugar/carbs or shifts in your appetite?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_VAS_DIZ",
        "category": "rotating",
        "domain": "vasomotor",
        "name": "Dizziness & Lightheadedness",
        "prompt_text": "Did you feel lightheaded, slightly unsteady on your feet, or off-balance?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_URO_PAIN",
        "category": "rotating",
        "domain": "urogenital",
        "name": "Pelvic or Urogenital Discomfort",
        "prompt_text": "Did you have burning or localized discomfort during urination or intimate activity?",
        "input_type": "likert_0_4",
    },
    {
        "code": "ROT_PS_CONF",
        "category": "rotating",
        "domain": "psychological",
        "name": "Emotional Overwhelm",
        "prompt_text": "Did you experience feelings of self-doubt, loss of confidence, or burnout?",
        "input_type": "likert_0_4",
    },
]

# Safety-critical screens (ADAPT_CAR_CHEST, ADAPT_BL_FLOW) are evaluated FIRST so they
# are never dropped by MAX_ADAPTIVE_COUNT = 2 in favor of non-safety follow-ups.
ADAPTIVE_FOLLOWUP_RULES: List[Dict[str, Any]] = [
    {
        "code": "ADAPT_CAR_CHEST",
        "category": "adaptive",
        "name": "Cardiac Red-Flag Screen",
        "trigger_question": "ROT_CAR_PAL",
        "trigger_condition": lambda ans: _intensity_at_least(ans, 2),
        "prompt_text": "Did heart palpitations occur alongside chest tightness, shortness of breath, or dizziness?",
        "input_type": "boolean",
        "max_depth": 1,
    },
    {
        "code": "ADAPT_BL_FLOW",
        "category": "adaptive",
        "name": "Heavy Bleeding Assessment",
        "trigger_question": "CORE_BL_STAT",
        "trigger_condition": _trigger_heavy_bleeding,
        "prompt_text": "Did you pass large blood clots (>2.5 cm) or soak through protection in under 2 hours?",
        "input_type": "boolean",
        "max_depth": 1,
    },
    {
        "code": "ADAPT_VM_TRIG",
        "category": "adaptive",
        "name": "Hot Flash Trigger Factors",
        "trigger_question": "CORE_VM_HF",
        "trigger_condition": lambda ans: _intensity_at_least(ans, 3),
        "prompt_text": "What seemed to trigger your severe hot flash? (e.g., hot drink, stress, warm room, alcohol)",
        "input_type": "text",
        "max_depth": 1,
    },
    {
        "code": "ADAPT_SL_LAT",
        "category": "adaptive",
        "name": "Sleep-Onset Latency",
        "trigger_question": "CORE_SL_DIS",
        "trigger_condition": lambda ans: _intensity_at_least(ans, 3),
        "prompt_text": "Approximately how long did it take you to fall asleep last night? (<30 min, 30-60 min, >60 min)",
        "input_type": "single_choice",
        "options": ["<30 minutes", "30-60 minutes", ">60 minutes"],
        "max_depth": 1,
    },
    {
        "code": "ADAPT_URO_TREAT",
        "category": "adaptive",
        "name": "Vaginal Symptom Management",
        "trigger_question": "ROT_URO_DRY",
        "trigger_condition": lambda ans: _intensity_at_least(ans, 2),
        "prompt_text": "Are you currently using local vaginal estrogen cream/tablet or a non-hormonal moisturizer?",
        "input_type": "single_choice",
        "options": ["Prescription local estrogen", "Non-hormonal moisturizer/lubricant", "None"],
        "max_depth": 1,
    },
]

# Lookup maps
ALL_QUESTIONS_BY_CODE: Dict[str, Dict[str, Any]] = {
    q["code"]: q for q in CORE_QUESTIONS + ROTATING_QUESTION_BANK + ADAPTIVE_FOLLOWUP_RULES
}


class AdaptiveQuestionnaireScheduler:
    """Manages rotation schedules, coverage guarantees, and session life cycle."""

    CORE_COUNT: int = 7
    ROTATING_COUNT: int = 6
    MAX_ADAPTIVE_COUNT: int = 2

    @classmethod
    def get_question_by_code(cls, code: str) -> Optional[Dict[str, Any]]:
        return ALL_QUESTIONS_BY_CODE.get(code)

    @classmethod
    def calculate_cycle_length(cls, pool_size: Optional[int] = None) -> int:
        """Calculates total days in one rotation cycle given question bank size."""
        size = pool_size or len(ROTATING_QUESTION_BANK)
        if size < cls.ROTATING_COUNT:
            raise ValueError(f"Question bank has {size} items; requires at least {cls.ROTATING_COUNT} eligible rotating items.")
        return (size + cls.ROTATING_COUNT - 1) // cls.ROTATING_COUNT

    @classmethod
    async def get_or_create_tracker(
        cls, db: AsyncSession, patient_id: str, today: date
    ) -> PatientRotationTracker:
        """Fetches or initializes the patient's rotation tracker."""
        res = await db.execute(
            select(PatientRotationTracker).where(PatientRotationTracker.patient_id == patient_id)
        )
        tracker = res.scalars().first()
        if not tracker:
            tracker = PatientRotationTracker(
                patient_id=patient_id,
                cycle_number=1,
                cycle_start_date=today,
                assigned_pool_history=[],
                completed_pool_history=[],
                unanswered_recovery_pool=[],
            )
            db.add(tracker)
            await db.flush()
        return tracker

    @classmethod
    def select_rotating_questions_for_assessment(
        cls,
        tracker: PatientRotationTracker,
        priority: Optional[Dict[str, float]] = None,
    ) -> List[str]:
        """Selects exactly 6 rotating questions guaranteeing cycle coverage and fair remainder handling.

        ``priority`` (code -> higher first) only changes the order among the questions that are
        already due. Which questions are due, and the guarantee that each comes round once per
        cycle, are decided exactly as before. Recovered questions keep coming first.
        """
        all_codes = [q["code"] for q in ROTATING_QUESTION_BANK]
        pool_size = len(all_codes)
        if pool_size < cls.ROTATING_COUNT:
            raise ValueError(f"Configuration error: Question bank has {pool_size} questions, requires at least {cls.ROTATING_COUNT}.")

        raw_completed = decode_json_if_serialized(tracker.completed_pool_history, list)
        raw_assigned = decode_json_if_serialized(tracker.assigned_pool_history, list)
        raw_recovery = decode_json_if_serialized(tracker.unanswered_recovery_pool, list)
        completed_set = set(raw_completed if isinstance(raw_completed, list) else [])
        assigned_in_cycle = raw_assigned if isinstance(raw_assigned, list) else []
        recovery_pool = raw_recovery if isinstance(raw_recovery, list) else []

        # 1. First priority: any recovered questions from previous incomplete assessments
        selected: List[str] = []
        for code in recovery_pool:
            if code not in selected and len(selected) < cls.ROTATING_COUNT:
                selected.append(code)

        # 2. Second priority: questions not yet assigned OR completed in this cycle
        unassigned_in_cycle = [
            c for c in all_codes
            if c not in assigned_in_cycle and c not in completed_set and c not in selected
        ]
        if priority:
            unassigned_in_cycle.sort(key=lambda c: -float(priority.get(c, 0.0)))
        for code in unassigned_in_cycle:
            if len(selected) < cls.ROTATING_COUNT:
                selected.append(code)

        # 3. Third priority: questions assigned on missed/incomplete days that are still not completed
        if len(selected) < cls.ROTATING_COUNT:
            uncompleted_in_cycle = [
                c for c in all_codes
                if c not in completed_set and c not in selected
            ]
            for code in uncompleted_in_cycle:
                if len(selected) < cls.ROTATING_COUNT:
                    selected.append(code)

        # 4. Fourth priority: if non-divisible remainder still needs slots, fill from bank
        if len(selected) < cls.ROTATING_COUNT:
            remaining_candidates = [c for c in all_codes if c not in selected]
            for code in remaining_candidates:
                if len(selected) < cls.ROTATING_COUNT:
                    selected.append(code)

        assert len(selected) == cls.ROTATING_COUNT, f"Must select exactly {cls.ROTATING_COUNT} rotating questions, got {len(selected)}"
        return selected

    @classmethod
    def evaluate_adaptive_followups(cls, current_answers: Dict[str, Any]) -> List[str]:
        """Evaluates deterministic trigger rules (safety screens first) and returns up to 2 follow-up codes."""
        if not isinstance(current_answers, dict):
            return []
        triggered_codes: List[str] = []
        for rule in ADAPTIVE_FOLLOWUP_RULES:
            q_code = rule["trigger_question"]
            ans = current_answers.get(q_code)
            if ans is not None and rule["trigger_condition"](ans):
                if rule["code"] not in triggered_codes:
                    triggered_codes.append(rule["code"])
                if len(triggered_codes) >= cls.MAX_ADAPTIVE_COUNT:
                    break
        return triggered_codes

    @classmethod
    def _validate_required_answer(cls, code: str, ans: Any) -> None:
        """Validates an answer for a required core or rotating question; raises ValueError if invalid."""
        if ans is None:
            raise ValueError(f"Missing answer for required question {code}.")

        q_meta = cls.get_question_by_code(code) or {}
        input_type = q_meta.get("input_type", "likert_0_4")

        if input_type == "categorical_bleeding":
            if isinstance(ans, str):
                status_val = ans.strip().lower()
                if status_val not in VALID_BLEEDING_STATUSES:
                    raise ValueError(
                        f"Invalid bleeding_status '{ans}' for {code}. Must be one of {sorted(VALID_BLEEDING_STATUSES)}."
                    )
                return
            if isinstance(ans, dict):
                if not ans:
                    raise ValueError(f"Empty answer object is not allowed for required question {code}.")
                raw_status = ans.get("bleeding_status")
                if raw_status is None:
                    raw_status = ans.get("status")
                if not isinstance(raw_status, str) or raw_status.strip().lower() not in VALID_BLEEDING_STATUSES:
                    raise ValueError(
                        f"Invalid or missing bleeding_status for {code}. Must be one of {sorted(VALID_BLEEDING_STATUSES)}."
                    )
                if ans.get("pelvic_pain_intensity") is not None:
                    pain = _extract_optional_int(ans.get("pelvic_pain_intensity"))
                    if pain is None or pain < 0 or pain > 4:
                        raise ValueError(f"pelvic_pain_intensity for {code} must be an integer between 0 and 4.")
                if ans.get("intensity") is not None:
                    intensity = _extract_optional_int(ans.get("intensity"))
                    if intensity is None or intensity < 0 or intensity > 4:
                        raise ValueError(f"intensity for {code} must be an integer between 0 and 4.")
                if ans.get("duration_days") is not None:
                    dur = _extract_optional_int(ans.get("duration_days"))
                    if dur is None or dur < 0:
                        raise ValueError(f"duration_days for {code} must be a non-negative integer.")
                return
            raise ValueError(f"Invalid answer format for {code}.")

        # Default: likert_0_4
        if isinstance(ans, bool):
            raise ValueError(f"Invalid boolean intensity for {code}; expected integer 0..4.")
        if isinstance(ans, dict):
            if not ans or "intensity" not in ans or ans.get("intensity") is None:
                raise ValueError(f"Missing intensity value for required question {code}.")
            val = _extract_optional_int(ans.get("intensity"))
            if val is None or val < 0 or val > 4:
                raise ValueError(f"Intensity for {code} must be an integer between 0 and 4.")
            if ans.get("functional_impact") is not None:
                impact = _extract_optional_int(ans.get("functional_impact"))
                if impact is None or impact < 0 or impact > 4:
                    raise ValueError(f"functional_impact for {code} must be an integer between 0 and 4.")
            if ans.get("frequency_count") is not None:
                freq = _extract_optional_int(ans.get("frequency_count"))
                if freq is None or freq < 0:
                    raise ValueError(f"frequency_count for {code} must be a non-negative integer.")
            return

        val = _extract_optional_int(ans)
        if val is None or val < 0 or val > 4:
            raise ValueError(f"Intensity for {code} must be an integer between 0 and 4.")

    @classmethod
    async def get_or_create_daily_session(
        cls,
        db: AsyncSession,
        patient_id: str,
        assessment_date: date,
    ) -> Tuple[QuestionnaireSession, List[Dict[str, Any]]]:
        """Gets existing session or initializes a new daily session with exactly 7 core and 6 rotating questions."""
        res = await db.execute(
            select(QuestionnaireSession)
            .where(
                QuestionnaireSession.patient_id == patient_id,
                QuestionnaireSession.assessment_date == assessment_date,
            )
            .order_by(QuestionnaireSession.updated_at.desc(), QuestionnaireSession.created_at.desc())
        )
        session = res.scalars().first()

        if session:
            # Interruption recovery: preserve exact assignment
            raw_core = decode_json_if_serialized(session.core_question_codes, list)
            raw_rot = decode_json_if_serialized(session.rotating_question_codes, list)
            raw_adapt = decode_json_if_serialized(session.adaptive_question_codes, list)
            core_codes = raw_core if isinstance(raw_core, list) else []
            rot_codes = raw_rot if isinstance(raw_rot, list) else []
            adapt_codes = raw_adapt if isinstance(raw_adapt, list) else []
        else:
            tracker = await cls.get_or_create_tracker(db, patient_id, assessment_date)

            # Inspect most recent prior in_progress session (< target_date), mark interrupted,
            # and queue its unanswered rotating codes into unanswered_recovery_pool.
            prior_res = await db.execute(
                select(QuestionnaireSession)
                .where(
                    QuestionnaireSession.patient_id == patient_id,
                    QuestionnaireSession.status == "in_progress",
                    QuestionnaireSession.assessment_date < assessment_date,
                )
                .order_by(
                    QuestionnaireSession.assessment_date.desc(),
                    QuestionnaireSession.created_at.desc(),
                )
            )
            prior_session = prior_res.scalars().first()
            if prior_session:
                prior_session.status = "interrupted"
                prior_session.updated_at = datetime.now(timezone.utc)
                raw_prior_ans = decode_json_if_serialized(prior_session.answers, dict)
                prior_answers = raw_prior_ans if isinstance(raw_prior_ans, dict) else {}
                raw_completed = decode_json_if_serialized(tracker.completed_pool_history, list)
                raw_recovery = decode_json_if_serialized(tracker.unanswered_recovery_pool, list)
                raw_prior_rot = decode_json_if_serialized(prior_session.rotating_question_codes, list)
                completed_set = set(raw_completed if isinstance(raw_completed, list) else [])
                recovery = list(raw_recovery if isinstance(raw_recovery, list) else [])
                for code in (raw_prior_rot if isinstance(raw_prior_rot, list) else []):
                    ans_val = prior_answers.get(code)
                    is_answered = ans_val is not None and ans_val != {} and ans_val != ""
                    if not is_answered and code not in completed_set and code not in recovery:
                        recovery.append(code)
                tracker.unanswered_recovery_pool = recovery

            core_codes = [q["code"] for q in CORE_QUESTIONS]
            # When enabled, the questions that are due are ordered by how much their answers are
            # expected to teach. The set is unchanged; only the order is.
            priority = await information_gain_priority(
                db, patient_id, assessment_date, [q["code"] for q in ROTATING_QUESTION_BANK],
                {q["code"]: str(q.get("text") or q.get("name") or q["code"]) for q in ROTATING_QUESTION_BANK},
            )
            rot_codes = cls.select_rotating_questions_for_assessment(tracker, priority=priority)
            adapt_codes = []

            session = QuestionnaireSession(
                patient_id=patient_id,
                assessment_date=assessment_date,
                status="in_progress",
                core_question_codes=core_codes,
                rotating_question_codes=rot_codes,
                adaptive_question_codes=adapt_codes,
                answers={},
                questionnaire_version="v1.0-adaptive",
            )
            db.add(session)

            # Update tracker assigned history
            new_assigned = list(tracker.assigned_pool_history or [])
            for c in rot_codes:
                if c not in new_assigned:
                    new_assigned.append(c)
            tracker.assigned_pool_history = new_assigned

            # Remove newly assigned questions from recovery pool if they were present
            tracker.unanswered_recovery_pool = [
                c for c in (tracker.unanswered_recovery_pool or []) if c not in rot_codes
            ]
            await db.commit()
            await db.refresh(session)

        # Build full question objects
        full_questions = cls._assemble_question_objects(core_codes, rot_codes, adapt_codes)
        return session, full_questions

    @classmethod
    def _assemble_question_objects(
        cls, core_codes: List[str], rot_codes: List[str], adapt_codes: List[str]
    ) -> List[Dict[str, Any]]:
        questions = []
        # Core questions
        for c in core_codes:
            q = cls.get_question_by_code(c)
            if q:
                q_copy = copy.deepcopy(q)
                q_copy["is_required"] = True
                questions.append(q_copy)
        # Rotating questions
        for c in rot_codes:
            q = cls.get_question_by_code(c)
            if q:
                q_copy = copy.deepcopy(q)
                q_copy["is_required"] = True
                questions.append(q_copy)
        # Adaptive follow-up questions
        for c in adapt_codes:
            q = cls.get_question_by_code(c)
            if q:
                q_copy = copy.deepcopy(q)
                # `trigger_condition` is an engine-only callable (not JSON-serializable);
                # only the follow-up prompt itself is ever returned to clients.
                q_copy.pop("trigger_condition", None)
                q_copy["is_required"] = False
                questions.append(q_copy)
        return questions

    @classmethod
    async def save_session_draft(
        cls,
        db: AsyncSession,
        session_id: str,
        patient_id: str,
        answers: Dict[str, Any],
        additional_notes: Optional[str] = None,
    ) -> Tuple[QuestionnaireSession, List[Dict[str, Any]]]:
        """Merges draft answers into existing session state and re-evaluates adaptive follow-ups."""
        res = await db.execute(
            select(QuestionnaireSession).where(
                QuestionnaireSession.id == session_id,
                QuestionnaireSession.patient_id == patient_id,
            )
        )
        session = res.scalars().first()
        if not session:
            raise ValueError(f"Session {session_id} not found for patient {patient_id}")

        if session.status == "completed":
            raise ValueError("Cannot edit a completed assessment session.")

        # Merge incoming answers into existing draft so Save & Resume never loses prior entries
        raw_existing_answers = decode_json_if_serialized(session.answers, dict)
        existing_answers = raw_existing_answers if isinstance(raw_existing_answers, dict) else {}
        merged_answers = {**existing_answers, **(answers or {})}
        if additional_notes is not None:
            cleaned_note = additional_notes.strip()
            if cleaned_note:
                merged_answers[_INTERNAL_ANSWER_KEY_NOTES] = cleaned_note
            else:
                merged_answers.pop(_INTERNAL_ANSWER_KEY_NOTES, None)

        # Evaluate adaptive followups on merged answers
        triggered = cls.evaluate_adaptive_followups(merged_answers)
        session.adaptive_question_codes = triggered
        session.answers = merged_answers
        session.updated_at = datetime.now(timezone.utc)
        await db.commit()

        questions = cls._assemble_question_objects(
            session.core_question_codes,
            session.rotating_question_codes,
            session.adaptive_question_codes,
        )
        return session, questions

    @classmethod
    async def complete_session(
        cls,
        db: AsyncSession,
        session_id: str,
        patient_id: str,
        final_answers: Dict[str, Any],
        time_to_complete_seconds: int = 60,
        additional_notes: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Validates all required questions are answered, marks session completed, and advances rotation cycle.

        Allows cleanly updating an already-completed session's Assessment & BleedingRecord without
        re-advancing ``tracker.completed_pool_history`` or corrupting the next rotation cycle.
        ``additional_notes`` is the optional session-level free-text note; it is persisted on
        the synced assessment's first core response (mirroring POST /assessments/daily, which
        anchors ``additional_symptom_notes`` on the first sentinel item) so the anomaly and
        differential engines can screen it alongside the structured answers.
        """
        res = await db.execute(
            select(QuestionnaireSession).where(
                QuestionnaireSession.id == session_id,
                QuestionnaireSession.patient_id == patient_id,
            )
        )
        session = res.scalars().first()
        if not session:
            raise ValueError(f"Session {session_id} not found for patient {patient_id}")

        raw_answers = final_answers if isinstance(final_answers, dict) else {}
        payload_note = raw_answers.get(_INTERNAL_ANSWER_KEY_NOTES)
        draft_note = (session.answers or {}).get(_INTERNAL_ANSWER_KEY_NOTES)

        # Strip internal keys (e.g. _additional_notes) before validation & Response sync
        cleaned_answers = {
            k: v for k, v in raw_answers.items() if not str(k).startswith("_")
        }

        # 1. Validation: All 7 core questions and all 6 rotating questions must be answered with valid values
        missing_core = [
            c for c in session.core_question_codes
            if c not in cleaned_answers or cleaned_answers[c] is None or cleaned_answers[c] == {} or cleaned_answers[c] == ""
        ]
        missing_rot = [
            c for c in session.rotating_question_codes
            if c not in cleaned_answers or cleaned_answers[c] is None or cleaned_answers[c] == {} or cleaned_answers[c] == ""
        ]

        if missing_core or missing_rot:
            unanswered = missing_core + missing_rot
            raise ValueError(
                f"Assessment incomplete. Exactly 7 core and 6 rotating questions must be answered. Missing: {unanswered}"
            )

        for code in list(session.core_question_codes) + list(session.rotating_question_codes):
            cls._validate_required_answer(code, cleaned_answers[code])

        # 2. Check for triggered adaptive follow-ups and persist ONLY assigned + currently triggered codes
        triggered = cls.evaluate_adaptive_followups(cleaned_answers)
        allowed_codes = set(session.core_question_codes) | set(session.rotating_question_codes) | set(triggered)
        persisted_answers = {
            code: val for code, val in cleaned_answers.items() if code in allowed_codes
        }

        # Validate intensity bounds on any triggered adaptive answers that carry an explicit intensity
        for code in triggered:
            ans_val = persisted_answers.get(code)
            if isinstance(ans_val, dict) and ans_val.get("intensity") is not None:
                val = _extract_optional_int(ans_val.get("intensity"))
                if val is None or val < 0 or val > 4:
                    raise ValueError(f"Intensity for {code} must be an integer between 0 and 4.")

        if additional_notes is not None:
            notes_text = additional_notes.strip() or None
        elif isinstance(payload_note, str):
            notes_text = payload_note.strip() or None
        elif isinstance(draft_note, str):
            notes_text = draft_note.strip() or None
        else:
            notes_text = None

        was_already_completed = (session.status == "completed")
        stored_session_answers = dict(persisted_answers)
        if notes_text:
            stored_session_answers[_INTERNAL_ANSWER_KEY_NOTES] = notes_text

        session.adaptive_question_codes = triggered
        session.answers = stored_session_answers
        session.status = "completed"
        session.completed_at = datetime.now(timezone.utc)
        session.updated_at = session.completed_at

        # 3. Update rotation tracker ONLY on initial completion (never re-advance on re-edit)
        tracker = await cls.get_or_create_tracker(db, patient_id, session.assessment_date)
        is_cycle_complete = False
        if not was_already_completed:
            completed_pool = list(tracker.completed_pool_history or [])
            for c in session.rotating_question_codes:
                if c not in completed_pool:
                    completed_pool.append(c)
            tracker.completed_pool_history = completed_pool
            tracker.unanswered_recovery_pool = [
                c for c in (tracker.unanswered_recovery_pool or [])
                if c not in session.rotating_question_codes
            ]

            # Check if cycle is complete (all 18 rotating questions answered)
            all_rotating_codes = [q["code"] for q in ROTATING_QUESTION_BANK]
            is_cycle_complete = all(c in completed_pool for c in all_rotating_codes)

            if is_cycle_complete:
                # Advance to next cycle
                tracker.cycle_number += 1
                tracker.cycle_start_date = session.assessment_date
                tracker.assigned_pool_history = []
                tracker.completed_pool_history = []
                tracker.unanswered_recovery_pool = []
            tracker.updated_at = datetime.now(timezone.utc)

        # 4. Upsert into core Assessment & Response models to keep existing analytics and dashboards fully compatible
        existing_assessment_res = await db.execute(
            select(Assessment)
            .where(
                Assessment.patient_id == patient_id,
                Assessment.assessment_date == session.assessment_date,
            )
            .order_by(Assessment.completed_at.desc())
        )
        assessment = existing_assessment_res.scalars().first()
        if not assessment:
            assessment = Assessment(
                patient_id=patient_id,
                assessment_date=session.assessment_date,
                time_to_complete_seconds=time_to_complete_seconds,
                completed_at=session.completed_at,
            )
            db.add(assessment)
            await db.flush()
        else:
            assessment.completed_at = session.completed_at
            assessment.time_to_complete_seconds = time_to_complete_seconds

        # Delete prior responses if overwriting
        res_del = await db.execute(select(Response).where(Response.assessment_id == assessment.id))
        for old_r in res_del.scalars().all():
            await db.delete(old_r)
        await db.flush()

        notes_anchor_code = next(
            (c for c in session.core_question_codes if c in persisted_answers),
            next(iter(persisted_answers), None),
        )

        for code, ans in persisted_answers.items():
            intensity = 0
            frequency = 0
            impact = 0
            notes: Optional[str] = None
            if isinstance(ans, dict):
                intensity = _safe_int(ans.get("intensity"), 0)
                frequency = _safe_int(ans.get("frequency_count"), 0)
                impact = _safe_int(ans.get("functional_impact"), 0)
                raw_note = ans.get("notes") or ans.get("text_response")
                if raw_note is not None:
                    notes = str(raw_note)
                else:
                    for alt_key in ("answer", "value", "response", "boolean"):
                        if alt_key in ans and ans[alt_key] is not None:
                            alt_val = ans[alt_key]
                            if isinstance(alt_val, bool):
                                intensity = 1 if alt_val else 0
                                notes = "yes" if alt_val else "no"
                            else:
                                notes = str(alt_val)
                            break
            elif isinstance(ans, bool):
                intensity = 1 if ans else 0
                notes = "yes" if ans else "no"
            elif isinstance(ans, int):
                intensity = ans
            elif isinstance(ans, str):
                notes = ans

            if notes_text and code == notes_anchor_code:
                existing = notes if isinstance(notes, str) else ""
                notes = f"{existing}\n{notes_text}" if existing.strip() else notes_text

            db.add(
                Response(
                    assessment_id=assessment.id,
                    question_code=code,
                    intensity=intensity,
                    frequency_count=frequency,
                    functional_impact=impact,
                    notes=notes,
                )
            )

        # 5. Upsert BleedingRecord if CORE_BL_STAT was provided (dict OR bare string)
        bl_ans = persisted_answers.get("CORE_BL_STAT")
        if bl_ans is not None and isinstance(bl_ans, (dict, str)):
            if isinstance(bl_ans, str):
                status_val = bl_ans.strip().lower()
                pain_val = 0
                duration_val = 0
                has_clots_val = False
                bbt_val: Optional[float] = None
            else:
                raw_status = bl_ans.get("bleeding_status")
                if raw_status is None:
                    raw_status = bl_ans.get("status", "none")
                status_val = raw_status.strip().lower() if isinstance(raw_status, str) else "none"
                pain_val = _safe_int(bl_ans.get("pelvic_pain_intensity"), 0)
                duration_val = _safe_int(bl_ans.get("duration_days"), 0)
                has_clots_val = bool(bl_ans.get("has_clots", False))
                raw_bbt = bl_ans.get("basal_body_temp")
                try:
                    bbt_val = float(raw_bbt) if raw_bbt is not None else None
                except (TypeError, ValueError):
                    bbt_val = None

            # Map ADAPT_BL_FLOW (clots / soaking) to has_clots = True
            if _indicates_clots_or_soaking(persisted_answers.get("ADAPT_BL_FLOW")):
                has_clots_val = True

            existing_bl_res = await db.execute(
                select(BleedingRecord)
                .where(
                    BleedingRecord.patient_id == patient_id,
                    BleedingRecord.record_date == session.assessment_date,
                )
                .order_by(BleedingRecord.created_at.desc())
            )
            bl_rec = existing_bl_res.scalars().first()
            if not bl_rec:
                bl_rec = BleedingRecord(
                    patient_id=patient_id,
                    record_date=session.assessment_date,
                    status=status_val,
                    duration_days=duration_val,
                    has_clots=has_clots_val,
                    basal_body_temp=bbt_val,
                    pelvic_pain_intensity=pain_val,
                )
                db.add(bl_rec)
            else:
                bl_rec.status = status_val
                bl_rec.duration_days = duration_val
                bl_rec.has_clots = has_clots_val
                bl_rec.basal_body_temp = bbt_val
                bl_rec.pelvic_pain_intensity = pain_val

        await db.commit()
        invalidate_patient_records(str(patient_id))

        # 6. Deterministic anomaly screening over the patient's full history (the same engine
        #    as POST /assessments/daily). Only non-duplicate alerts are persisted.
        new_alerts = await cls._trigger_anomaly_alerts(db, patient_id)

        return {
            "success": True,
            "session_id": session.id,
            "assessment_id": assessment.id,
            "assessment_date": str(session.assessment_date),
            "core_answered": len(session.core_question_codes),
            "rotating_answered": len(session.rotating_question_codes),
            "adaptive_answered": len(session.adaptive_question_codes),
            "cycle_number": tracker.cycle_number,
            "cycle_completed": is_cycle_complete,
            "total_questions": len(persisted_answers),
            "new_alerts_triggered": new_alerts,
        }

    @classmethod
    async def _trigger_anomaly_alerts(
        cls,
        db: AsyncSession,
        patient_id: str,
    ) -> List[Dict[str, Any]]:
        """Screens the patient's complete history and persists any non-duplicate alerts.

        Uses a 7-day deduplication window for chronic/non-emergency alerts while allowing
        new emergency / red-flag alerts to re-fire whenever a prior alert was acknowledged
        or outside the active window.
        """
        profile_res = await db.execute(
            select(PatientProfile).where(PatientProfile.id == patient_id)
        )
        profile = profile_res.scalars().first()
        if not profile:
            return []

        # Linked clinician (if any) is copied onto the alert for doctor-side triage
        link_res = await db.execute(
            select(PatientDoctorAccess)
            .where(
                PatientDoctorAccess.patient_id == patient_id,
                PatientDoctorAccess.status == "active",
            )
            .options(selectinload(PatientDoctorAccess.doctor).selectinload(DoctorProfile.user))
        )
        doc_link = link_res.scalars().first()
        doctor_id = doc_link.doctor_id if doc_link else None
        doctor_name = (
            doc_link.doctor.user.full_name
            if doc_link and doc_link.doctor and doc_link.doctor.user
            else None
        )

        hist_resp_res = await db.execute(
            select(Response, Assessment.assessment_date, Assessment.id, Assessment.completed_at)
            .join(Assessment, Response.assessment_id == Assessment.id)
            .where(Assessment.patient_id == patient_id)
            .order_by(Assessment.assessment_date.asc(), Assessment.completed_at.asc())
        )
        daily_records = [
            {
                "question_code": r.Response.question_code,
                "intensity": r.Response.intensity,
                "notes": r.Response.notes,
                "date": str(r.assessment_date),
                "assessment_id": r.id,
                "completed_at": r.completed_at,
            }
            for r in hist_resp_res.all()
        ]

        hist_bleeding_res = await db.execute(
            select(BleedingRecord)
            .where(BleedingRecord.patient_id == patient_id)
            .order_by(BleedingRecord.record_date.asc(), BleedingRecord.created_at.asc())
        )
        bleeding_records = [
            {
                "status": b.status,
                "duration_days": b.duration_days,
                "has_clots": b.has_clots,
                "basal_body_temp": b.basal_body_temp,
                "pelvic_pain_intensity": b.pelvic_pain_intensity,
                "record_date": str(b.record_date),
            }
            for b in hist_bleeding_res.scalars().all()
        ]

        # Chronologically ordered verified labs WITH report_date & unit
        labs_res = await db.execute(
            select(LabAnalyte, LabReport.report_date, LabReport.created_at)
            .join(LabReport, LabAnalyte.lab_report_id == LabReport.id)
            .where(
                LabReport.patient_id == patient_id,
                LabAnalyte.is_verified_by_user == True,
            )
            .order_by(
                LabReport.report_date.asc().nulls_first(),
                LabReport.created_at.asc(),
            )
        )
        lab_rows = labs_res.all()
        verified_labs = {lab.analyte_name: lab.numeric_value for lab, _, _ in lab_rows}
        lab_observations = [
            {
                "analyte_name": lab.analyte_name,
                "numeric_value": lab.numeric_value,
                "unit": lab.unit,
                "report_date": r_date,
                "created_at": c_at,
            }
            for lab, r_date, c_at in lab_rows
        ]

        meds_res = await db.execute(
            select(PatientMedication).where(
                PatientMedication.patient_id == patient_id,
                PatientMedication.is_active == True,
            )
        )
        merged_meds: List[Any] = list(meds_res.scalars().all()) + list(profile.current_medications or [])

        # Derive amenorrhea_days from surgical_history (with LMP fallback if available)
        surg = profile.surgical_history if isinstance(profile.surgical_history, dict) else {}
        amenorrhea_days = _safe_int(surg.get("amenorrhea_days"), 0)
        if amenorrhea_days <= 0 and isinstance(surg.get("last_menstrual_period"), str):
            try:
                lmp_date = date.fromisoformat(surg["last_menstrual_period"][:10])
                amenorrhea_days = max(0, (date.today() - lmp_date).days)
            except ValueError:
                amenorrhea_days = 0

        detected_alerts = AnomalyAlertEngine.check_for_anomalies(
            patient_id=patient_id,
            doctor_id=doctor_id,
            doctor_name=doctor_name,
            patient_age=datetime.now(timezone.utc).year - profile.birth_year,
            straw_stage=profile.straw_stage,
            daily_records=daily_records,
            bleeding_records=bleeding_records,
            verified_labs=verified_labs,
            total_recorded_days=len({r["date"] for r in daily_records if r.get("date")}),
            amenorrhea_days=amenorrhea_days,
            lab_observations=lab_observations,
            surgical_history=surg,
            active_medications=merged_meds,
        )
        if not detected_alerts:
            return []

        existing_res = await db.execute(
            select(AnomalyAlert).where(AnomalyAlert.patient_id == patient_id)
        )
        filtered_alerts = AnomalyAlertEngine.filter_with_hysteresis_and_cooldown(
            detected_alerts,
            existing_res.scalars().all(),
        )

        # The stored unified clinical state is refreshed once this transaction is committed
        # (see the two exits below), so the session never waits for the engine.

        created_alerts: List[Tuple[Dict[str, Any], AnomalyAlert]] = []
        for alert_data in filtered_alerts:
            alert_obj = AnomalyAlert(**alert_data)
            db.add(alert_obj)
            created_alerts.append((alert_data, alert_obj))

        if not created_alerts:
            schedule_snapshot_refresh(patient_id=patient_id, as_of=date.today(), source="adaptive")
            return []

        await db.commit()
        schedule_snapshot_refresh(patient_id=patient_id, as_of=date.today(), source="adaptive")

        return [
            {
                **alert_data,
                "id": alert_obj.id,
                "is_acknowledged_by_patient": alert_obj.is_acknowledged_by_patient,
                "is_acknowledged_by_doctor": alert_obj.is_acknowledged_by_doctor,
                "created_at": alert_obj.created_at.isoformat(),
            }
            for alert_data, alert_obj in created_alerts
        ]
