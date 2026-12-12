"""Anomaly detection and bidirectional alert generator.

Dispatches alerts when:
- Clinical red flags are detected immediately from Day 1 (recent Postmenopausal Bleeding within
  30 days, acute chest pain/pressure with palpitations, unilateral leg swelling / calf pain, and
  severe psychological crisis distress on recent check-ins within 3 days)
- Differential screening confidence crosses clinical threshold (>=60%) after meeting the strict
  30-day complete observation eligibility gate
- Sudden statistical symptom escalation occurs (>=2.0 jump over >=10 points in a 30-day baseline
  with recent check-in activity)
"""

from datetime import date, timedelta
import re
from typing import Any, Dict, List, Optional, Tuple

from backend.app.analytics.differential import BLEEDING_STATUSES, DifferentialScreeningEngine
from backend.app.analytics.eligibility import (
    REQUIRED_DIAGNOSTIC_OBSERVATION_DAYS,
    evaluate_observation_eligibility,
    is_non_symptom_code,
    is_postmenopausal_stage,
    parse_record_date,
    parse_valid_intensity,
)
from backend.app.analytics.overview_summary import CODE_ALIASES, SYMPTOM_CATALOG
from backend.app.clinical.instruments import RED_FLAG_INDICATORS


class AnomalyAlertEngine:
    """Detects anomalies and generates patient and doctor notification payloads."""

    # Maximum intensity ("very severe") on both mood and anxiety, on this many most-recent
    # check-in days within <=3 calendar days of each other, constituting sustained distress (RED_PSYCH).
    PSYCH_SUSTAINED_INTENSITY: int = 4
    PSYCH_SUSTAINED_DAYS: int = 2
    PSYCH_SUSTAINED_MAX_GAP_DAYS: int = 3

    # Acute check-in red flags only fire when the latest dated check-in is within this recency window.
    ACUTE_RECENCY_DAYS: int = 3

    # PMB acute alert triggers on bleeding within this recent window (when record_date is present).
    PMB_ALERT_RECENCY_DAYS: int = 30

    # Palpitation intensity that, combined with a chest-symptom note, raises RED_CHEST.
    CHEST_PALPITATION_INTENSITY: int = 3

    # Free-text patterns matched against lower-cased note clauses.
    # Explicit acute chest pain / pressure (sufficient on its own for RED_CHEST):
    CHEST_PAIN_PATTERNS: Tuple[str, ...] = (
        r"\bchest\s+(?:pain|pressure|ache|aches|aching|hurts?|heaviness)\b",
        r"\b(?:pain|pressure|heaviness|squeezing|crushing)\b(?:\s+\w+){0,3}?\s+in\s+(?:my|the)\s+chest\b",
        r"\b(?:heavy|crushing)\s+chest\b",
        r"\bcrushing\s+(?:chest\s+)?(?:pain|pressure)\b",
    )
    # Accompanying symptoms that only count alongside severe palpitations (chest
    # tightness and breathlessness are common with anxiety / vasomotor symptoms alone)
    CHEST_ACCOMPANYING_PATTERNS: Tuple[str, ...] = CHEST_PAIN_PATTERNS + (
        r"\bchest\s+(?:tightness|discomfort)\b",
        r"\btightness\b(?:\s+\w+){0,3}?\s+in\s+(?:my|the)\s+chest\b",
        r"\btight\s+chest\b",
        r"\b(?:shortness of breath|short of breath|breathless\w*|difficulty breathing|"
        r"trouble breathing|struggling to breathe|hard to breathe|winded|"
        r"(?:can(?:no|'?)t|could(?:n'?t| not)|unable to)\s+breathe)\b",
    )
    # Unilateral calf/leg swelling or pain (standalone shortness of breath / breathless / winded
    # removed to prevent false-positive DVT alerts without leg/calf findings):
    DVT_PATTERNS: Tuple[str, ...] = (
        r"\bcalf\b[^,.;]{0,20}\bsw(?:ell|ollen)",
        r"\bsw(?:ell|ollen)\w*[^,.;]{0,20}\bcalf\b",
        r"\b(?:(?:one|left|right|single|my|the)\s+)?leg\b[^,.;]{0,20}\bsw(?:ell|ollen)",
        r"\bsw(?:ell|ollen)\w*[^,.;]{0,20}\b(?:(?:one|left|right|single|my|the)\s+)?leg\b",
        r"\bcalf\b[^,.;]{0,20}\b(?:pain\w*|hurt\w*|ach\w*|sore|tender|throbb\w*)\b",
        r"\b(?:painful|sore|aching|throbbing|tender)\s+calf\b",
        r"\b(?:pain|ache|aches|aching|soreness|throbbing)\b[^,.;]{0,15}\bcalf\b",
        r"\b(?:one|left|right|single)\s+leg\b[^,.;]{0,20}\b(?:pain\w*|hurt\w*|ach\w*|sore|tender|throbb\w*)\b",
        r"\b(?:pain|ache|aches|aching|soreness|throbbing)\b[^,.;]{0,15}\b(?:one|left|right|single)\s+leg\b",
        r"\b(?:redness|red|warmth|warm)\b[^,.;]{0,15}\b(?:calf|leg)\b",
    )
    # Explicit crisis indicators (self-harm, suicidal ideation, acute psychological crisis)
    CRISIS_PATTERNS: Tuple[str, ...] = (
        r"\bsuicid\w*",
        r"\bself\s*-?\s*harm\w*",
        r"\b(?:kill|harm|hurt\w*)\s+myself\b",
        r"\b(?:end\w*|tak\w*)\s+(?:my|own)\s+(?:own\s+)?life(?!\s+insurance)\b",
        r"\b(?:don'?t|do not|dont)\s+want\s+to\s+(?:be\s+alive|live|keep\s+living|go\s+on|be\s+here)\b",
        r"\bbetter\s+off\s+dead\b",
        r"\b(?:want|wanna|wish)\s+to\s+die\b",
        r"\bwanna\s+die\b",
        r"\b(?:ready|going)\s+to\s+die\b",
        r"\bwish\s+(?:i\s+)?(?:was|were)\s+dead\b",
        r"\bend\s+it\s+all\b",
        r"\boverdos\w*",
        r"\b(?:mental\s+health|psychiatric|nervous)\s+crisis\b",
        r"\b(?:can'?t|cannot)\s+(?:take\s+(?:this\s+|it\s+)?any(?:more|longer)|go\s+on)\b",
    )

    # Tight clause-scoped negation & resolution patterns
    _SCOPE_BOUNDARY_RE = re.compile(
        r"[,;:/()\-]|\b(?:and|but|however|although|except|though|yet|so|because|while|since|then)\b"
    )
    # Double-negative continuation (e.g. "hasn't stopped", "has not resolved", "won't stop")
    # means the symptom is STILL ACTIVE rather than resolved.
    _DOUBLE_NEG_CONTINUE_RE = re.compile(
        r"\b(?:hasn'?t|haven'?t|didn'?t|doesn'?t|don'?t|won'?t|cannot|can'?t|not|never)\s+"
        r"(?:stop(?:ped|ping)?|resolv(?:ed|ing)|subsid(?:ed|ing)|gone\s+away|go\s+away|disappear(?:ed)?|eased|passed)\b"
    )
    # Direct pre-match negation anchored immediately before the matched phrase (allows only
    # tight auxiliary/modifier words so unrelated "haven't" in another clause never bleeds across).
    _DIRECT_PRE_NEGATION_RE = re.compile(
        r"(?:"
        r"\b(?:no|not|never|none|without|denies|denied|stopped|resolved|no\s+longer|free\s+of|ruled\s+out|negative\s+for)\b"
        r"|\b(?:don'?t|dont|doesn'?t|didn'?t|haven'?t|hasn'?t|won'?t|wouldn'?t|can'?t|cannot|isn'?t|aren'?t|wasn'?t|weren'?t)\b"
        r")"
        r"(?:\s+(?:any|a|an|the|my|of|more|really|ever|at|all|have|had|having|has|been|be|feel|felt|feeling|"
        r"experienc\w*|report\w*|notic\w*|get\w*|got|suffer\w*|think\w*|thought\w*|plan\w*|going|want\w*|wish\w*|to|"
        r"severe|acute|mild|bad|new|active|current|further|additional|unilateral|left|right|one|single)){0,4}"
        r"\s*$"
    )
    # Internal negation inside anatomical-symptom spans (e.g. "my leg is not swollen", "calf stopped swelling")
    _INTERNAL_SYMPTOM_NEGATION_RE = re.compile(
        r"\b(?:is|are|was|were|feels?|has|have|had)\s+(?:not|no|never|without)\b"
        r"|\b(?:no|not|never|without)\s+(?:longer\s+)?(?:sw(?:ell|ollen)\w*|pain\w*|hurt\w*|ach\w*|sore|tender|throbb\w*|red\w*|warm\w*|pressure|heaviness|tight\w*)\b"
        r"|\b(?:stopped|resolved|no\s+longer)\b"
    )
    _RESOLUTION_RE = re.compile(
        r"\b(?:resolved|stopped|subsided|disappeared|went\s+away|gone|no\s+longer|better\s+now|eased|passed)\b"
    )

    @classmethod
    def check_for_anomalies(
        cls,
        patient_id: str,
        doctor_id: Optional[str],
        doctor_name: Optional[str],
        patient_age: int,
        straw_stage: str,
        daily_records: List[Dict[str, Any]],
        bleeding_records: List[Dict[str, Any]],
        verified_labs: Dict[str, float],
        total_recorded_days: Optional[int] = None,
        amenorrhea_days: int = 0,
        today: Optional[date] = None,
    ) -> List[Dict[str, Any]]:
        """Scans patient longitudinal data and returns a list of alert payloads to persist."""
        alerts: List[Dict[str, Any]] = []
        effective_today = today if today is not None else date.today()
        daily_records = daily_records or []
        bleeding_records = bleeding_records or []

        # Determine authoritative observation day count for Tier B eligibility checks
        has_dated_daily_records = any(
            parse_record_date(r.get("date") or r.get("assessment_date")) is not None
            for r in daily_records
            if isinstance(r, dict)
        )
        if has_dated_daily_records:
            eligibility = evaluate_observation_eligibility(
                daily_records,
                today=effective_today,
                required_days=REQUIRED_DIAGNOSTIC_OBSERVATION_DAYS,
            )
            valid_days = eligibility["valid_observation_days"]
            effective_valid_days = (
                min(valid_days, max(0, int(total_recorded_days)))
                if total_recorded_days is not None
                else valid_days
            )
        else:
            effective_valid_days = max(0, int(total_recorded_days)) if total_recorded_days is not None else 0

        is_tier_b_eligible = effective_valid_days >= REQUIRED_DIAGNOSTIC_OBSERVATION_DAYS

        # -------------------------------------------------------------------
        # 1. Clinical Red Flags (Immediate Day 1 Eligible)
        # -------------------------------------------------------------------
        # Deduplicate bleeding records by record_date (keep latest, exclude future dates)
        dated_bleeding_by_date: Dict[date, Dict[str, Any]] = {}
        undated_bleeding: List[Dict[str, Any]] = []
        has_any_dated_bleeding = False
        for rec in bleeding_records:
            if not isinstance(rec, dict):
                continue
            parsed = parse_record_date(rec.get("record_date"))
            if parsed is not None:
                has_any_dated_bleeding = True
                if parsed <= effective_today:
                    dated_bleeding_by_date[parsed] = rec
            else:
                undated_bleeding.append(rec)

        deduped_bleeding = (
            [dated_bleeding_by_date[d] for d in sorted(dated_bleeding_by_date.keys())]
            if has_any_dated_bleeding
            else undated_bleeding
        )

        # Check for Postmenopausal Bleeding (RED_PMB) — normalized stage + recent <= 30d
        has_red_pmb_alert = False
        if is_postmenopausal_stage(straw_stage) and deduped_bleeding:
            active_recent_bleeding = False
            for r in deduped_bleeding:
                if r.get("status") not in BLEEDING_STATUSES:
                    continue
                parsed = parse_record_date(r.get("record_date"))
                if parsed is None or 0 <= (effective_today - parsed).days <= cls.PMB_ALERT_RECENCY_DAYS:
                    active_recent_bleeding = True
                    break

            if active_recent_bleeding:
                has_red_pmb_alert = True
                rf = RED_FLAG_INDICATORS["RED_PMB"]
                doc_text = f" with Dr. {doctor_name}" if doctor_name else " with your physician"
                alerts.append({
                    "patient_id": patient_id,
                    "doctor_id": doctor_id,
                    "trigger_type": "red_flag",
                    "condition_code": "RED_PMB",
                    "condition_name": rf["title"],
                    "confidence_score": 95.0,
                    "severity_level": "emergency",
                    "description": rf["criteria"],
                    "recommended_action": f"{rf['advisory']} Please schedule an urgent appointment{doc_text}.",
                })

        # -------------------------------------------------------------------
        # 1b. Acute Red Flags: chest pain / DVT / psychological crisis (Day 1 eligible)
        # -------------------------------------------------------------------
        alerts.extend(
            cls._evaluate_acute_red_flags(
                patient_id,
                doctor_id,
                doctor_name,
                daily_records,
                today=effective_today,
            )
        )

        # -------------------------------------------------------------------
        # 2. Disease Pattern Matching (strictly 30-day gated by Differential Engine)
        # -------------------------------------------------------------------
        differential_matches = DifferentialScreeningEngine.evaluate_patient_differential(
            patient_age=patient_age,
            straw_stage=straw_stage,
            daily_records=daily_records,
            bleeding_records=bleeding_records,
            verified_labs=verified_labs,
            total_recorded_days=total_recorded_days,
            amenorrhea_days=amenorrhea_days,
            today=effective_today,
        )

        for match in differential_matches:
            if match["confidence_score"] < 60.0:
                continue

            # Keep RED_PMB as the dedicated Tier A red flag for postmenopausal bleeding,
            # while NOT suppressing ENDOMETRIAL_HYPERPLASIA when triggered legitimately by Tier B.
            if match["condition_code"] == "ENDOMETRIAL_HYPERPLASIA":
                if has_red_pmb_alert:
                    continue
                if not is_tier_b_eligible:
                    continue

            doc_text = f" with Dr. {doctor_name}" if doctor_name else " with your healthcare provider"
            criteria_summary = "; ".join(match["matching_criteria_met"][:2])

            alerts.append({
                "patient_id": patient_id,
                "doctor_id": doctor_id,
                "trigger_type": "disease_pattern",
                "condition_code": match["condition_code"],
                "condition_name": f"Potential {match['condition_name']}",
                "confidence_score": match["confidence_score"],
                "severity_level": "urgent" if match["confidence_score"] >= 75.0 else "warning",
                "description": f"Clinical pattern detected ({match['confidence_score']}% confidence): {criteria_summary}.",
                "recommended_action": (
                    f"A screening pattern matching {match['condition_name']} was identified. "
                    f"Recommended workup: {match['recommended_workup']}. "
                    f"We advise scheduling an appointment{doc_text}."
                ),
            })

        # -------------------------------------------------------------------
        # 3. Statistical Escalation Spike (30-day baseline, >= 10 baseline points, recent)
        # -------------------------------------------------------------------
        recent_symptom_jump = cls._detect_recent_symptom_spike(daily_records, today=effective_today)
        if recent_symptom_jump:
            doc_text = f" with Dr. {doctor_name}" if doctor_name else " with your clinician"
            alerts.append({
                "patient_id": patient_id,
                "doctor_id": doctor_id,
                "trigger_type": "statistical_spike",
                "condition_code": recent_symptom_jump["symptom_code"],
                "condition_name": f"Acute Escalation in {recent_symptom_jump['symptom_name']}",
                "confidence_score": 80.0,
                "severity_level": "warning",
                "description": (
                    f"Reported {recent_symptom_jump['symptom_name']} severity escalated from a 30-day "
                    f"baseline of {recent_symptom_jump['baseline_avg']:.1f} to {recent_symptom_jump['recent_avg']:.1f} "
                    f"(delta: +{recent_symptom_jump['delta']:.1f})."
                ),
                "recommended_action": (
                    f"Significant symptom escalation observed over the last 3 days. "
                    f"Consider scheduling a follow-up consultation{doc_text} to discuss symptom relief options."
                ),
            })

        return alerts

    # -------------------------------------------------------------------
    # Acute red-flag helpers
    # -------------------------------------------------------------------

    @classmethod
    def _evaluate_acute_red_flags(
        cls,
        patient_id: str,
        doctor_id: Optional[str],
        doctor_name: Optional[str],
        daily_records: List[Dict[str, Any]],
        today: Optional[date] = None,
    ) -> List[Dict[str, Any]]:
        """Screens the most recent check-in (within <=3 days) for chest, DVT, and crisis red flags.

        Only fires when the latest dated check-in is within ACUTE_RECENCY_DAYS (or undated in unit
        tests), preventing stale historical notes or distress from re-firing indefinitely.
        """
        if not daily_records:
            return []

        effective_today = today if today is not None else date.today()
        latest_day_records, latest_day = cls._latest_checkin_day_records(daily_records, today=effective_today)
        if not latest_day_records:
            return []

        when = f" (check-in {latest_day})" if latest_day else ""
        latest_notes = " ".join(
            str(rec["notes"]).lower() for rec in latest_day_records if rec.get("notes")
        )
        # (condition_code, severity_level, confidence_score, evidence, next step)
        findings: List[Tuple[str, str, float, str, str]] = []

        # RED_CHEST: acute chest pain / pressure
        chest_evidence = cls._chest_red_flag_evidence(latest_day_records, latest_notes)
        if chest_evidence:
            findings.append((
                "RED_CHEST",
                "emergency",
                chest_evidence[0],
                f"{chest_evidence[1]}{when}",
                "Please seek emergency care now with {doctor}.",
            ))

        # RED_DVT: unilateral leg swelling / calf pain
        dvt_note = cls._notes_mention(latest_notes, cls.DVT_PATTERNS, check_internal_negation=True)
        if dvt_note:
            findings.append((
                "RED_DVT",
                "emergency",
                90.0,
                f'the latest check-in note reads "{dvt_note}"{when}',
                "Please seek emergency care now with {doctor}.",
            ))

        # RED_PSYCH: explicit crisis indicator, or sustained maximum mood + anxiety distress
        crisis_note = cls._notes_mention(latest_notes, cls.CRISIS_PATTERNS, check_internal_negation=False)
        if crisis_note:
            findings.append((
                "RED_PSYCH",
                "urgent",
                95.0,
                f'the latest check-in note reads "{crisis_note}"{when}',
                "Please also contact {doctor} for an urgent review.",
            ))
        elif cls._is_sustained_max_distress(daily_records, today=effective_today):
            findings.append((
                "RED_PSYCH",
                "urgent",
                85.0,
                (
                    f"mood and anxiety were both rated {cls.PSYCH_SUSTAINED_INTENSITY}/4 on each of the "
                    f"last {cls.PSYCH_SUSTAINED_DAYS} check-in days"
                ),
                "Please also contact {doctor} for an urgent review.",
            ))

        alerts: List[Dict[str, Any]] = []
        for condition_code, severity_level, confidence, evidence, next_step in findings:
            rf = RED_FLAG_INDICATORS[condition_code]
            alerts.append({
                "patient_id": patient_id,
                "doctor_id": doctor_id,
                "trigger_type": "red_flag",
                "condition_code": condition_code,
                "condition_name": rf["title"],
                "confidence_score": confidence,
                "severity_level": severity_level,
                "description": f"{rf['criteria']} Trigger: {evidence}.",
                "recommended_action": (
                    f"{rf['advisory']} "
                    + next_step.format(doctor=f"Dr. {doctor_name}" if doctor_name else "your physician")
                ),
            })
        return alerts

    @classmethod
    def _latest_checkin_day_records(
        cls,
        daily_records: List[Dict[str, Any]],
        today: Optional[date] = None,
    ) -> Tuple[List[Dict[str, Any]], Optional[str]]:
        """Returns records of the most recent check-in day (if within ACUTE_RECENCY_DAYS) and its label.

        When dated records exist:
          - Excludes future-dated records (> today).
          - Returns ([], None) if the most recent check-in is older than ACUTE_RECENCY_DAYS (3 days).
        When callers omit ``date`` entirely (legacy unit tests):
          - Uses the last supplied entry per question_code.
        """
        effective_today = today if today is not None else date.today()
        has_any_dated = False
        dated_pairs: List[Tuple[date, Dict[str, Any]]] = []

        for rec in daily_records:
            if not isinstance(rec, dict):
                continue
            parsed = parse_record_date(rec.get("date") or rec.get("assessment_date"))
            if parsed is not None:
                has_any_dated = True
                if parsed <= effective_today:
                    dated_pairs.append((parsed, rec))

        if has_any_dated:
            if not dated_pairs:
                return [], None
            latest_date = max(d for d, _ in dated_pairs)
            if (effective_today - latest_date).days > cls.ACUTE_RECENCY_DAYS:
                return [], None
            # Deduplicate latest day's records per question_code keeping latest submission
            latest_by_code: Dict[Any, Dict[str, Any]] = {}
            for idx, (d, rec) in enumerate(dated_pairs):
                if d == latest_date:
                    key = rec.get("question_code") or f"__row_{idx}"
                    latest_by_code[key] = rec
            return list(latest_by_code.values()), latest_date.isoformat()

        latest_by_code: Dict[Any, Dict[str, Any]] = {}
        for idx, rec in enumerate(daily_records):
            if isinstance(rec, dict):
                key = rec.get("question_code") or f"__row_{idx}"
                latest_by_code[key] = rec
        return list(latest_by_code.values()), None

    @classmethod
    def _notes_mention(
        cls,
        notes_text: str,
        patterns: Tuple[str, ...],
        *,
        check_internal_negation: bool = True,
    ) -> Optional[str]:
        """Returns the clause containing the first reported (non-negated) match, else None."""
        clauses = [clause.strip(" ,") for clause in re.split(r"[.!?;\n]+", notes_text) if clause.strip()]
        for pattern in patterns:
            for clause in clauses:
                for match in re.finditer(pattern, clause):
                    if not cls._is_not_current(
                        clause,
                        match,
                        check_internal_negation=check_internal_negation,
                    ):
                        return clause[:120]
        return None

    @classmethod
    def _is_not_current(
        cls,
        clause: str,
        match: "re.Match[str]",
        *,
        check_internal_negation: bool = True,
    ) -> bool:
        """True when a matched phrase is directly denied or has resolved within its tight clause scope.

        Uses tight clause-scoped negation so unrelated contractions or verbs in a different clause
        (e.g. "I haven't been okay I want to die") NEVER suppress a real report, and double-negative
        continuations (e.g. "My leg hasn't stopped swelling", "chest pain hasn't resolved") are
        recognized as ongoing active symptoms rather than denials.
        """
        matched_text = match.group(0)

        # 1. Internal negation inside anatomical-symptom spans (e.g. "my leg is not swollen",
        #    "my calf stopped swelling"), while preserving double-negative continuations
        #    (e.g. "my leg hasn't stopped swelling").
        if check_internal_negation:
            if cls._INTERNAL_SYMPTOM_NEGATION_RE.search(matched_text) and not cls._DOUBLE_NEG_CONTINUE_RE.search(matched_text):
                return True

        # 2. Tight pre-match negation immediately governing the match within the current segment.
        before = clause[max(0, match.start() - 50):match.start()]
        boundaries = list(cls._SCOPE_BOUNDARY_RE.finditer(before))
        scope_before = before[boundaries[-1].end():] if boundaries else before
        if not cls._DOUBLE_NEG_CONTINUE_RE.search(scope_before):
            if cls._DIRECT_PRE_NEGATION_RE.search(scope_before):
                return True

        # 3. Tight post-match resolution within the current segment (respecting double negatives).
        after = clause[match.end():match.end() + 35]
        after_boundary = cls._SCOPE_BOUNDARY_RE.search(after)
        scope_after = after[:after_boundary.start()] if after_boundary else after
        if cls._RESOLUTION_RE.search(scope_after) and not cls._DOUBLE_NEG_CONTINUE_RE.search(scope_after):
            return True

        return False

    @classmethod
    def _chest_red_flag_evidence(
        cls, latest_day_records: List[Dict[str, Any]], latest_notes: str
    ) -> Optional[Tuple[float, str]]:
        """Returns (confidence, evidence) when the latest check-in meets the RED_CHEST rule."""
        # 1. The adaptive cardiac red-flag screen was answered "Yes" (palpitations with
        #    chest tightness, shortness of breath, or dizziness).
        for rec in latest_day_records:
            if rec.get("question_code") != "ADAPT_CAR_CHEST":
                continue
            note = str(rec.get("notes") or "").strip().lower()
            is_yes = (
                note in ("yes", "y", "true", "1")
                if note
                else (parse_valid_intensity(rec.get("intensity")) or 0.0) >= 1.0
            )
            if is_yes:
                return (
                    95.0,
                    "the cardiac red-flag follow-up was answered yes "
                    "(palpitations with chest tightness, shortness of breath, or dizziness)",
                )

        # 2. Explicit acute chest pain / pressure in the patient's own words.
        chest_pain_note = cls._notes_mention(
            latest_notes, cls.CHEST_PAIN_PATTERNS, check_internal_negation=True
        )
        if chest_pain_note:
            return 95.0, f'the latest check-in note reads "{chest_pain_note}"'

        # 3. Severe palpitations accompanied by a chest / breathing symptom note.
        palpitation_intensity = 0
        for rec in latest_day_records:
            raw_code = rec.get("question_code")
            canon = CODE_ALIASES.get(raw_code, raw_code) if isinstance(raw_code, str) else raw_code
            if canon == "ROT_CAR_PAL":
                val = parse_valid_intensity(rec.get("intensity"))
                if val is not None:
                    palpitation_intensity = int(val)  # latest entry wins

        accompanying_note = cls._notes_mention(
            latest_notes, cls.CHEST_ACCOMPANYING_PATTERNS, check_internal_negation=True
        )
        if palpitation_intensity >= cls.CHEST_PALPITATION_INTENSITY and accompanying_note:
            return (
                90.0,
                f'palpitations were rated {palpitation_intensity}/4 and the note reads "{accompanying_note}"',
            )
        return None

    @classmethod
    def _is_sustained_max_distress(
        cls,
        daily_records: List[Dict[str, Any]],
        today: Optional[date] = None,
    ) -> bool:
        """True when mood AND anxiety are both rated 4/4 on the last 2 check-in days,
        those 2 days are within <= 3 calendar days of each other, AND the latest check-in is recent (<= 3 days).
        """
        effective_today = today if today is not None else date.today()
        by_day: Dict[date, Dict[str, float]] = {}

        for rec in daily_records:
            if not isinstance(rec, dict):
                continue
            parsed_day = parse_record_date(rec.get("date") or rec.get("assessment_date"))
            if parsed_day is None or parsed_day > effective_today:
                continue
            raw_code = rec.get("question_code")
            if is_non_symptom_code(raw_code):
                continue
            code = CODE_ALIASES.get(str(raw_code).strip(), str(raw_code).strip())
            intensity = parse_valid_intensity(rec.get("intensity"))
            if intensity is None:
                continue
            by_day.setdefault(parsed_day, {})[code] = intensity

        sorted_days = sorted(by_day.keys())
        if len(sorted_days) < cls.PSYCH_SUSTAINED_DAYS:
            return False

        recent_days = sorted_days[-cls.PSYCH_SUSTAINED_DAYS:]
        first_recent, last_recent = recent_days[0], recent_days[-1]

        # Must be recent (within ACUTE_RECENCY_DAYS) and clustered within <= 3 calendar days
        if (effective_today - last_recent).days > cls.ACUTE_RECENCY_DAYS:
            return False
        if (last_recent - first_recent).days > cls.PSYCH_SUSTAINED_MAX_GAP_DAYS:
            return False

        return all(
            by_day[day].get("PS_MD", 0.0) >= cls.PSYCH_SUSTAINED_INTENSITY
            and by_day[day].get("PS_AX", 0.0) >= cls.PSYCH_SUSTAINED_INTENSITY
            for day in recent_days
        )

    @classmethod
    def _detect_recent_symptom_spike(
        cls,
        daily_records: List[Dict[str, Any]],
        today: Optional[date] = None,
    ) -> Optional[Dict[str, Any]]:
        """Detects if any canonical symptom jumped by delta >= 2.0 over a 30-day baseline (>=10 baseline points).

        Canonicalizes codes via CODE_ALIASES, skips non-symptom metadata codes (CORE_BL_STAT, ADAPT_*, MRS_*),
        deduplicates by calendar date (keeping latest), skips None/invalid intensities, checks recency, and
        returns human-readable symptom display names from SYMPTOM_CATALOG.
        """
        if not daily_records:
            return None

        effective_today = today if today is not None else date.today()
        dated_by_code: Dict[str, Dict[date, float]] = {}
        undated_by_code: Dict[str, List[float]] = {}
        has_any_dated = False

        for rec in daily_records:
            if not isinstance(rec, dict):
                continue
            raw_code = rec.get("question_code")
            if is_non_symptom_code(raw_code):
                continue
            cleaned_code = str(raw_code).strip()
            code = CODE_ALIASES.get(cleaned_code, cleaned_code)
            intensity = parse_valid_intensity(rec.get("intensity"))
            if intensity is None:
                continue

            parsed_day = parse_record_date(rec.get("date") or rec.get("assessment_date"))
            if parsed_day is not None:
                has_any_dated = True
                if parsed_day <= effective_today:
                    dated_by_code.setdefault(code, {})[parsed_day] = intensity
            else:
                undated_by_code.setdefault(code, []).append(intensity)

        best_spike: Optional[Dict[str, Any]] = None

        if has_any_dated:
            for code in sorted(dated_by_code.keys()):
                day_map = dated_by_code[code]
                sorted_dates = sorted(day_map.keys())
                if len(sorted_dates) < 13:
                    continue

                recent_dates = sorted_dates[-3:]
                latest_date = recent_dates[-1]
                # Only trigger on recent escalations
                if (effective_today - latest_date).days > cls.ACUTE_RECENCY_DAYS:
                    continue

                baseline_window_start = recent_dates[0] - timedelta(days=30)
                baseline_dates = [
                    d for d in sorted_dates[:-3] if d >= baseline_window_start
                ]
                if len(baseline_dates) < 10:
                    continue

                baseline = sum(day_map[d] for d in baseline_dates) / len(baseline_dates)
                recent = sum(day_map[d] for d in recent_dates) / len(recent_dates)
                delta = recent - baseline
                if delta >= 2.0 and recent >= 3.0:
                    display_name = SYMPTOM_CATALOG.get(code, {}).get("name", code)
                    candidate = {
                        "symptom_code": code,
                        "symptom_name": display_name,
                        "baseline_avg": round(baseline, 2),
                        "recent_avg": round(recent, 2),
                        "delta": round(delta, 2),
                    }
                    if best_spike is None or candidate["delta"] > best_spike["delta"]:
                        best_spike = candidate
            return best_spike

        # Undated fallback (legacy synthetic inputs)
        for code in sorted(undated_by_code.keys()):
            intensities = undated_by_code[code]
            if len(intensities) < 13:
                continue
            baseline_slice = intensities[-33:-3]
            if len(baseline_slice) < 10:
                continue
            recent_slice = intensities[-3:]
            baseline = sum(baseline_slice) / len(baseline_slice)
            recent = sum(recent_slice) / len(recent_slice)
            delta = recent - baseline
            if delta >= 2.0 and recent >= 3.0:
                display_name = SYMPTOM_CATALOG.get(code, {}).get("name", code)
                candidate = {
                    "symptom_code": code,
                    "symptom_name": display_name,
                    "baseline_avg": round(baseline, 2),
                    "recent_avg": round(recent, 2),
                    "delta": round(delta, 2),
                }
                if best_spike is None or candidate["delta"] > best_spike["delta"]:
                    best_spike = candidate
        return best_spike
