"""Deterministic Clinical Differential & Disease Pattern Screening Engine (v3.0.0).

Evaluates longitudinal patient symptom data, bleeding patterns, basal body temperature,
surgical/medication confounders, and unit-normalized/freshness-weighted verified labs
against the 15-disease clinical knowledge matrix.

Key clinical & statistical safeguards:
1. Strict Two-Tier Temporal & Continuity Gating:
   - Tier A (Acute Safety Red Flags): Evaluated immediately from Day 1 (e.g. recent
     Postmenopausal Bleeding within <=90 days, excluding post-hysterectomy).
   - Tier B (Chronic Comorbidity Screenings): Requires BOTH baseline maturity (>=30
     qualifying prospective complete days, backfill-capped) AND active window density
     (>=21/60d and >=10/30d, or 5-day fresh re-anchor after a long pause).
2. Rolling Clinical Windows & Prevalence Rates (Fixes 100-Day Longevity Penalty):
   - Daily symptoms & notes evaluated over a rolling 60-day active window; bleeding/pelvic
     pain over a rolling 120-day window.
   - Core & rotating symptoms require prevalence rate + minimum support + multi-week spread.
   - Free-text notes require corroboration (>=2 distinct days in 60d or objective anchor).
3. Informative Missingness ("Flare-Only Logging") & Reliability Scaling:
   - Symptom-derived weights scale with coverage reliability and flare-only bias discount;
     objective verified labs and Tier A red flags are never discounted.
4. Lab Integrity & Rule-Out Evidence:
   - US <-> SI unit normalization, chronological latest-wins ordering, freshness TTL
     (0-180d 100%, 181-365d 50%, >365d expired), RCV serial tracking, and negative/rule-out
     lab suppression (fresh normal TSH, Hb/Ferritin, HbA1c/Glucose suppress false flags).
5. Real-World Surgical, Contraceptive, HRT & Vasomotor-Domino Confounders + Cluster Arbitration.
"""

from datetime import date, datetime, timedelta, timezone
import math
import re
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

from backend.app.analytics.canonical_score import (
    ENGINE_VERSION,
    classify_continuity,
    detect_reporting_bias,
)
from backend.app.analytics.cycle_predictor import (
    _detect_hormonal_masking,
    _extract_surgical_flags,
)
from backend.app.analytics.eligibility import (
    REQUIRED_DIAGNOSTIC_OBSERVATION_DAYS,
    evaluate_observation_eligibility,
    is_non_symptom_code,
    is_postmenopausal_stage,
    is_reproductive_or_transition_stage,
    normalize_straw_stage,
    parse_record_date,
    parse_valid_intensity,
)
from backend.app.analytics.lab_normalizer import (
    is_fresh_normal_lab,
    normalize_lab_panel,
)
from backend.app.analytics.overview_summary import CODE_ALIASES
from backend.app.clinical.instruments import DIFFERENTIAL_CONDITIONS_CATALOG

# Flow statuses that count as a recorded bleeding day
BLEEDING_STATUSES = ("spotting", "light", "normal", "heavy")
REPRODUCTIVE_AND_TRANSITION_STAGES = ("reproductive_late", "early_transition", "late_transition")

# Rolling evaluation windows
SYMPTOM_WINDOW_DAYS = 60
BLEEDING_WINDOW_DAYS = 120
NOTE_WINDOW_DAYS = 60

# Differential clusters for primary vs secondary_differential arbitration
UTERINE_BLEEDING_CLUSTER = frozenset({
    "UTERINE_FIBROIDS",
    "ADENOMYOSIS",
    "ENDOMETRIOSIS_ENDOMETRIOMA",
    "FUNCTIONAL_OVARIAN_CYST",
})
FATIGUE_AFFECTIVE_CLUSTER = frozenset({
    "THYROID_HYPO",
    "IRON_DEFICIENCY_ANEMIA",
    "OBSTRUCTIVE_SLEEP_APNEA",
    "PERIMENOPAUSAL_DEPRESSION",
})

# Medication confounder tokens
HRT_SYSTEMIC_TOKENS = (
    "estradiol",
    "oestradiol",
    "estrogen",
    "premarin",
    "estrogel",
    "vivelle",
    "climara",
    "evorel",
    "utrogestan",
    "prometrium",
    "micronized progesterone",
    "bijuva",
    "combipatch",
    "activella",
    "angeliq",
    "tibolone",
    "hrt",
    "mht",
)
CONTINUOUS_COMBINED_HRT_TOKENS = (
    "continuous combined",
    "bijuva",
    "activella",
    "angeliq",
    "combipatch",
    "kliovance",
    "kliofem",
    "tibolone",
)
SSRI_SNRI_TOKENS = (
    "sertraline",
    "fluoxetine",
    "escitalopram",
    "citalopram",
    "paroxetine",
    "venlafaxine",
    "desvenlafaxine",
    "duloxetine",
)
THYROID_MED_TOKENS = ("levothyroxine", "synthroid", "eltroxin", "thyronorm", "liothyronine")
BETA_BLOCKER_TOKENS = ("propranolol", "metoprolol", "atenolol", "bisoprolol", "nebivolol", "carvedilol")

# Negation / resolution helpers for word-boundary clinical note matching
_SENTENCE_SPLIT_RE = re.compile(r"[.!?;\n]+")
_CLAUSE_BREAK_BEFORE_RE = re.compile(
    r"[,:/()]|\b(?:but|however|although|except|though|yet)\b"
    r"|\band\s+(?:i|my|have|had|now|still|also|experienc\w*|feel\w*|notic\w*)\b"
)
_CLAUSE_BREAK_AFTER_RE = re.compile(
    r"[,;:/()]|\b(?:but|however|although|except|though|yet|and)\b"
)
_DOUBLE_NEG_CONTINUE_RE = re.compile(
    r"\b(?:hasn'?t|haven'?t|didn'?t|doesn'?t|don'?t|won'?t|cannot|can'?t|not|never)\s+"
    r"(?:stop(?:ped|ping)?|resolv(?:ed|ing)|subsid(?:ed|ing)|gone\s+away|go\s+away|disappear(?:ed)?)\b"
)
_PRE_NEGATION_RE = re.compile(
    r"(?:"
    r"\b(?:no|not|never|none|denies|denied|without|stopped|resolved|ruled\s+out|negative\s+for|no\s+longer|free\s+of)\b"
    r"|\b(?:don'?t|dont|doesn'?t|didn'?t|haven'?t|hasn'?t|won'?t|isn'?t|aren'?t|wasn'?t|weren'?t)\b"
    r")"
    r"(?:\s+(?:any|a|an|the|my|of|more|really|ever|at|all|have|had|having|has|been|be|feel|felt|feeling|"
    r"experienc\w*|report\w*|notic\w*|get\w*|got|suffer\w*|severe|acute|mild|bad|new|active|current|"
    r"recurrent|frequent|intermittent|chronic|further|additional|unilateral|vaginal|vulvar|urinary|pelvic|abdominal)){0,4}"
    r"\s*$"
)
_POST_RESOLUTION_RE = re.compile(
    r"\b(?:stopped|resolved|subsided|disappeared|went\s+away|gone|no\s+longer)\b"
)


def _extract_medication_context(
    active_medications: Optional[Sequence[Any]],
    today: date,
) -> Dict[str, Any]:
    """Extracts clinically relevant medication confounders and HRT initiation windows."""
    med_items: List[Tuple[str, Optional[date]]] = []
    for m in active_medications or []:
        if isinstance(m, str):
            med_items.append((m.lower(), None))
        elif isinstance(m, dict):
            if m.get("is_active") is False:
                continue
            label = f"{m.get('name', '')} {m.get('dosage', '')} {m.get('frequency', '')} {m.get('category', '')}".lower()
            created = parse_record_date(m.get("created_at") or m.get("start_date"))
            med_items.append((label, created))
        else:
            if getattr(m, "is_active", True) is False:
                continue
            label = f"{getattr(m, 'name', '') or ''} {getattr(m, 'dosage', '') or ''} {getattr(m, 'frequency', '') or ''} {getattr(m, 'category', '') or ''}".lower()
            created = parse_record_date(getattr(m, "created_at", None))
            med_items.append((label, created))

    in_hrt_titration = False
    early_continuous_hrt = False
    hrt_days_since_start: Optional[int] = None
    has_ssri = False
    has_thyroid_med = False
    has_beta_blocker = False

    for text, created in med_items:
        age_days = (today - created).days if (created is not None and created <= today) else None
        if any(tok in text for tok in HRT_SYSTEMIC_TOKENS):
            if age_days is not None:
                if hrt_days_since_start is None or age_days < hrt_days_since_start:
                    hrt_days_since_start = age_days
                if age_days <= 84:  # 0-12 weeks titration window (IMS 2024 / NICE NG23)
                    in_hrt_titration = True
        if any(tok in text for tok in CONTINUOUS_COMBINED_HRT_TOKENS):
            if age_days is not None and age_days <= 180:  # 0-6 months benign breakthrough spotting
                early_continuous_hrt = True
        if any(tok in text for tok in SSRI_SNRI_TOKENS):
            has_ssri = True
        if any(tok in text for tok in THYROID_MED_TOKENS):
            has_thyroid_med = True
        if any(tok in text for tok in BETA_BLOCKER_TOKENS):
            has_beta_blocker = True

    hormonal_mask = _detect_hormonal_masking(active_medications)
    return {
        "in_hrt_titration": in_hrt_titration,
        "early_continuous_hrt": early_continuous_hrt,
        "hrt_days_since_start": hrt_days_since_start,
        "hormonal_mask": hormonal_mask,
        "has_ssri": has_ssri,
        "has_thyroid_med": has_thyroid_med,
        "has_beta_blocker": has_beta_blocker,
    }


class DifferentialScreeningEngine:
    """Evaluates clinical disease patterns deterministically with 3-axis gating & confounder guards."""

    @staticmethod
    def _is_negated_or_resolved(sentence: str, match: "re.Match[str]") -> bool:
        """Returns True if a keyword/pattern match in a sentence is negated or resolved."""
        before = sentence[max(0, match.start() - 60):match.start()]
        breaks = list(_CLAUSE_BREAK_BEFORE_RE.finditer(before))
        scope_before = before[breaks[-1].end():] if breaks else before

        if not _DOUBLE_NEG_CONTINUE_RE.search(scope_before):
            if _PRE_NEGATION_RE.search(scope_before):
                return True

        after = sentence[match.end():match.end() + 35]
        after_break = _CLAUSE_BREAK_AFTER_RE.search(after)
        scope_after = after[:after_break.start()] if after_break else after
        if _POST_RESOLUTION_RE.search(scope_after) and not _DOUBLE_NEG_CONTINUE_RE.search(scope_after):
            return True

        return False

    @classmethod
    def _matches_any_pattern(cls, notes_corpus: List[str], patterns: List[str]) -> bool:
        """Word-boundary regex search across notes with negation and resolution guards."""
        for note_text in notes_corpus:
            sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(note_text) if s.strip()]
            for sentence in sentences:
                for pat in patterns:
                    for match in re.finditer(pat, sentence):
                        if not cls._is_negated_or_resolved(sentence, match):
                            return True
        return False

    @classmethod
    def _matches_any_keyword(cls, notes_corpus: List[str], keywords: List[str]) -> bool:
        patterns = [r"\b" + re.escape(kw.strip().lower()) + r"\b" for kw in keywords if kw and kw.strip()]
        return cls._matches_any_pattern(notes_corpus, patterns)

    @classmethod
    def _matching_note_dates(
        cls,
        notes_by_date: Dict[date, List[str]],
        patterns: List[str],
    ) -> Set[date]:
        matched_dates: Set[date] = set()
        for d, texts in notes_by_date.items():
            if cls._matches_any_pattern(texts, patterns):
                matched_dates.add(d)
        return matched_dates

    @staticmethod
    def _safe_float(value: Any) -> Optional[float]:
        if value is None or isinstance(value, bool):
            return None
        try:
            num = float(value)
        except (TypeError, ValueError):
            return None
        if math.isnan(num) or math.isinf(num):
            return None
        return num

    @classmethod
    def evaluate_patient_differential(
        cls,
        patient_age: int,
        straw_stage: str,
        daily_records: List[Dict[str, Any]],
        bleeding_records: List[Dict[str, Any]],
        verified_labs: Dict[str, float],
        total_recorded_days: Optional[int] = None,
        amenorrhea_days: int = 0,
        today: Optional[date] = None,
        *,
        lab_observations: Optional[List[Dict[str, Any]]] = None,
        surgical_history: Optional[Dict[str, Any]] = None,
        active_medications: Optional[Sequence[Any]] = None,
    ) -> List[Dict[str, Any]]:
        """Evaluates patient data against all 15 clinical condition rules."""
        results, _ = cls.evaluate_patient_differential_with_context(
            patient_age=patient_age,
            straw_stage=straw_stage,
            daily_records=daily_records,
            bleeding_records=bleeding_records,
            verified_labs=verified_labs,
            total_recorded_days=total_recorded_days,
            amenorrhea_days=amenorrhea_days,
            today=today,
            lab_observations=lab_observations,
            surgical_history=surgical_history,
            active_medications=active_medications,
        )
        return results

    @classmethod
    def evaluate_patient_differential_with_context(
        cls,
        patient_age: int,
        straw_stage: str,
        daily_records: List[Dict[str, Any]],
        bleeding_records: List[Dict[str, Any]],
        verified_labs: Dict[str, float],
        total_recorded_days: Optional[int] = None,
        amenorrhea_days: int = 0,
        today: Optional[date] = None,
        *,
        lab_observations: Optional[List[Dict[str, Any]]] = None,
        surgical_history: Optional[Dict[str, Any]] = None,
        active_medications: Optional[Sequence[Any]] = None,
        force_tier_b: bool = False,
    ) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        """Evaluates all 15 condition rules and returns `(results, clinical_context)` for full provenance.

        ``force_tier_b`` runs the chronic rules even when the 30-day gate is shut. It exists for
        ablation studies ("what would screening have produced before maturity?"); production
        callers never set it, and results from a forced run must not be surfaced as alerts.
        """
        results: List[Dict[str, Any]] = []
        effective_today = today if today is not None else date.today()
        canonical_stage = normalize_straw_stage(straw_stage)
        daily_records = daily_records or []
        bleeding_records = bleeding_records or []

        surg_flags = _extract_surgical_flags(surgical_history)
        med_ctx = _extract_medication_context(active_medications, effective_today)

        suppressed_rules: Dict[str, str] = {}
        suggested_workups: List[Dict[str, Any]] = []
        global_confounder_notes: List[str] = []
        # Per-condition record of what each rule found (objective vs raw symptom points), so the
        # unified evidence model can re-express this engine's own output without recomputing it.
        rule_evaluations: List[Dict[str, Any]] = []

        if med_ctx["in_hrt_titration"]:
            global_confounder_notes.append(
                "Patient is within the first 12 weeks of HRT initiation/titration — symptom relief is still stabilizing."
            )
        if med_ctx["hormonal_mask"] == "hormonal_suppression":
            global_confounder_notes.append(
                "Hormonal IUD / progestin therapy detected — amenorrhea is pharmacologic and excluded from POI/menopause staging."
            )
        if med_ctx["has_ssri"]:
            global_confounder_notes.append(
                "Active SSRI/SNRI noted — can independently cause night sweats, sleep disruption, or libido shifts."
            )
        if med_ctx["has_beta_blocker"]:
            global_confounder_notes.append(
                "Active beta-blocker noted — can independently contribute to fatigue or cold extremities."
            )
        if med_ctx["has_thyroid_med"]:
            global_confounder_notes.append(
                "Active thyroid replacement noted — palpitations/anxiety/heat intolerance may reflect dose adjustment needs."
            )
        if (
            patient_age < 50
            and surg_flags["has_uterus"]
            and not surg_flags["bilateral_oophorectomy"]
            and med_ctx["hormonal_mask"] != "hormonal_suppression"
            and is_reproductive_or_transition_stage(canonical_stage)
            and amenorrhea_days >= 45
        ):
            global_confounder_notes.append(
                f"Amenorrhea of {amenorrhea_days} days under age 50 with intact uterus — rule out pregnancy before attributing to menopausal transition or POI."
            )

        # -------------------------------------------------------------------
        # 1. 3-Axis Eligibility + Continuity + Reporting-Bias Evaluation
        # -------------------------------------------------------------------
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
            gate_valid_days = eligibility["gate_count_observation_days"]
            if total_recorded_days is not None:
                effective_observation_days = min(gate_valid_days, max(0, int(total_recorded_days)))
            else:
                effective_observation_days = gate_valid_days

            continuity = classify_continuity(
                daily_records,
                today=effective_today,
                lifetime_complete_days=effective_observation_days,
            )
            bias_info = detect_reporting_bias(daily_records, today=effective_today)
            screening_gate = continuity["screening_gate"]
            gate_reason = continuity["gate_reason"]
            reliability_factor = float(continuity["reliability_factor"])
            bias_discount = float(bias_info["discount_factor"])
            if bias_info["reporting_bias_suspected"] and bias_info["reason"]:
                global_confounder_notes.append(bias_info["reason"])
        else:
            # Legacy synthetic unit-test mode without date keys on daily_records
            effective_observation_days = max(0, int(total_recorded_days)) if total_recorded_days is not None else 0
            continuity = {
                "state": "active" if effective_observation_days >= REQUIRED_DIAGNOSTIC_OBSERVATION_DAYS else "stale",
                "screening_gate": "open" if effective_observation_days >= REQUIRED_DIAGNOSTIC_OBSERVATION_DAYS else "locked",
                "gate_reason": None,
                "reliability_factor": 1.0,
                "freeze_acute_spikes": False,
            }
            bias_info = {"reporting_bias_suspected": False, "discount_factor": 1.0, "reason": None}
            screening_gate = continuity["screening_gate"]
            gate_reason = None
            reliability_factor = 1.0
            bias_discount = 1.0

        # Effective multiplier applied strictly to symptom-derived points (never objective labs or Tier A)
        symptom_reliability = round(reliability_factor * bias_discount, 3)

        # -------------------------------------------------------------------
        # 2. Lab Normalization (US <-> SI, Freshness TTL, Chronological Latest-Wins, RCV)
        # -------------------------------------------------------------------
        lab_panel = normalize_lab_panel(
            verified_labs=verified_labs,
            lab_observations=lab_observations,
            today=effective_today,
        )
        active_labs = lab_panel["active"]

        def lab_val(canon_key: str) -> Optional[float]:
            entry = active_labs.get(canon_key)
            return entry["value"] if entry and entry.get("weight", 0.0) > 0.0 else None

        def lab_weight(canon_key: str) -> float:
            entry = active_labs.get(canon_key)
            return float(entry["weight"]) if entry else 0.0

        lh = lab_val("lh")
        fsh = lab_val("fsh")
        tsh = lab_val("tsh")
        free_t4 = lab_val("free_t4")
        hemoglobin = lab_val("hemoglobin")
        ferritin = lab_val("ferritin")
        estradiol = lab_val("estradiol")
        testosterone = lab_val("testosterone")
        fasting_glucose = lab_val("fasting_glucose")
        hba1c = lab_val("hba1c")
        total_cholesterol = lab_val("total_cholesterol")
        ldl = lab_val("ldl")
        hdl = lab_val("hdl")
        triglycerides = lab_val("triglycerides")
        vit_d3 = lab_val("vit_d3")
        dexa_t_score = lab_val("dexa_t_score")
        ca125 = lab_val("ca125")
        ahi = lab_val("ahi")

        # -------------------------------------------------------------------
        # 3. Deduplicate Bleeding Records + Rolling 120-Day Clinical Window
        # -------------------------------------------------------------------
        dated_bleeding_by_date: Dict[date, Dict[str, Any]] = {}
        undated_bleeding: List[Dict[str, Any]] = []
        has_any_dated_bleeding = False

        for rec in bleeding_records:
            if not isinstance(rec, dict):
                continue
            parsed = cls._parse_record_date(rec.get("record_date"))
            if parsed is not None:
                has_any_dated_bleeding = True
                if parsed <= effective_today:
                    dated_bleeding_by_date[parsed] = rec
            else:
                undated_bleeding.append(rec)

        bleeding_cutoff = effective_today - timedelta(days=BLEEDING_WINDOW_DAYS - 1)
        if has_any_dated_bleeding:
            deduped_bleeding_all = [dated_bleeding_by_date[d] for d in sorted(dated_bleeding_by_date.keys())]
            deduped_bleeding_window = [
                dated_bleeding_by_date[d]
                for d in sorted(dated_bleeding_by_date.keys())
                if d >= bleeding_cutoff
            ]
        else:
            deduped_bleeding_all = list(undated_bleeding)
            deduped_bleeding_window = list(undated_bleeding)

        max_bleeding_consecutive_days = cls._compute_max_bleeding_consecutive_days(deduped_bleeding_window)
        has_heavy_bleeding = any(r.get("status") == "heavy" for r in deduped_bleeding_window)
        heavy_bleeding_days = sum(1 for r in deduped_bleeding_window if r.get("status") == "heavy")
        has_spotting = any(r.get("status") == "spotting" for r in deduped_bleeding_window)
        has_clots = any(r.get("has_clots") is True for r in deduped_bleeding_window)

        temperatures: List[float] = []
        for r in deduped_bleeding_window:
            temp = cls._safe_float(r.get("basal_body_temp"))
            if temp is not None:
                temperatures.append(temp)
        has_elevated_temperature = any(t >= 37.2 for t in temperatures)

        pelvic_pain_values: List[float] = []
        for r in deduped_bleeding_window:
            pain = cls._safe_float(r.get("pelvic_pain_intensity"))
            pelvic_pain_values.append(pain if pain is not None and pain >= 0.0 else 0.0)
        max_pelvic_pain = int(max(pelvic_pain_values, default=0.0))
        pelvic_pain_days_ge_2 = sum(1 for value in pelvic_pain_values if value >= 2.0)

        # -------------------------------------------------------------------
        # 4. Deduplicate Symptoms & Notes within Rolling 60-Day Clinical Window
        # -------------------------------------------------------------------
        symptom_cutoff = effective_today - timedelta(days=SYMPTOM_WINDOW_DAYS - 1)
        note_cutoff = effective_today - timedelta(days=NOTE_WINDOW_DAYS - 1)

        dated_scores_by_code: Dict[str, Dict[date, float]] = {}
        undated_scores_by_code: Dict[str, List[float]] = {}
        dated_notes_by_day: Dict[date, List[str]] = {}
        undated_notes: List[str] = []

        for idx, record in enumerate(daily_records):
            if not isinstance(record, dict):
                continue
            parsed_date = parse_record_date(record.get("date") or record.get("assessment_date"))
            if parsed_date is not None and parsed_date > effective_today:
                continue

            raw_code = record.get("question_code")
            note_raw = record.get("notes")
            cleaned_raw_code = str(raw_code).strip() if isinstance(raw_code, str) else ""
            canon_code = CODE_ALIASES.get(cleaned_raw_code, cleaned_raw_code) if cleaned_raw_code else ""

            if note_raw and isinstance(note_raw, str) and note_raw.strip():
                lower_note = note_raw.strip().lower()
                if parsed_date is not None:
                    if parsed_date >= note_cutoff:
                        dated_notes_by_day.setdefault(parsed_date, []).append(lower_note)
                else:
                    undated_notes.append(lower_note)

            if is_non_symptom_code(raw_code):
                continue

            valid_intensity = parse_valid_intensity(record.get("intensity"))
            if valid_intensity is None:
                continue

            if parsed_date is not None:
                if parsed_date >= symptom_cutoff:
                    dated_scores_by_code.setdefault(canon_code, {})[parsed_date] = valid_intensity
            else:
                undated_scores_by_code.setdefault(canon_code, []).append(valid_intensity)

        def window_map(code: str) -> Dict[date, float]:
            return dated_scores_by_code.get(code, {})

        def window_values(code: str) -> List[float]:
            if has_dated_daily_records:
                dm = window_map(code)
                return [dm[d] for d in sorted(dm.keys())]
            return undated_scores_by_code.get(code, [])

        def series_mean(code: str) -> Optional[float]:
            vals = window_values(code)
            return sum(vals) / len(vals) if vals else None

        def assessed_day_count(code: str) -> int:
            return len(window_values(code))

        def days_at_least(code: str, threshold: float) -> int:
            return sum(1 for v in window_values(code) if v >= threshold)

        def distinct_weeks_at_least(code: str, threshold: float) -> int:
            if not has_dated_daily_records:
                return 2 if days_at_least(code, threshold) >= 2 else (1 if days_at_least(code, threshold) == 1 else 0)
            dm = window_map(code)
            weeks = {(effective_today - d).days // 7 for d, v in dm.items() if v >= threshold}
            return len(weeks)

        def is_persistent_core(
            code: str,
            threshold: float,
            *,
            min_rate: float = 0.25,
            min_days: int = 5,
            min_weeks: int = 2,
        ) -> Tuple[bool, int, int]:
            """Rate + min-count + multi-week persistence check (prevents 100-day raw-count inflation)."""
            vals = window_values(code)
            n = len(vals)
            k = sum(1 for v in vals if v >= threshold)
            if not has_dated_daily_records:
                return (k >= min_days), k, n
            wks = distinct_weeks_at_least(code, threshold)
            ok = n >= 10 and k >= min_days and (k / n) >= min_rate and wks >= min_weeks
            return ok, k, n

        def is_persistent_rotating(
            code: str,
            threshold: float,
            *,
            min_assessed: int = 4,
            min_rate: float = 0.40,
            min_days: int = 2,
        ) -> Tuple[bool, int, int]:
            vals = window_values(code)
            n = len(vals)
            k = sum(1 for v in vals if v >= threshold)
            if not has_dated_daily_records:
                return (k >= min_days), k, n
            ok = n >= min_assessed and k >= min_days and (k / n) >= min_rate
            return ok, k, n

        def notes_corroborated_patterns(
            patterns: List[str],
            *,
            has_anchor: bool = False,
            min_days_without_anchor: int = 2,
        ) -> bool:
            if not has_dated_daily_records:
                return cls._matches_any_pattern(undated_notes, patterns)
            matched = cls._matching_note_dates(dated_notes_by_day, patterns)
            if has_anchor:
                return len(matched) >= 1
            return len(matched) >= min_days_without_anchor

        def notes_corroborated_keywords(
            keywords: List[str],
            *,
            has_anchor: bool = False,
            min_days_without_anchor: int = 2,
        ) -> bool:
            patterns = [r"\b" + re.escape(kw.strip().lower()) + r"\b" for kw in keywords if kw and kw.strip()]
            return notes_corroborated_patterns(
                patterns,
                has_anchor=has_anchor,
                min_days_without_anchor=min_days_without_anchor,
            )

        # Vasomotor persistence within rolling 60-day window
        if has_dated_daily_records:
            vm_hf_map = window_map("VM_HF")
            vm_ns_map = window_map("VM_NS")
            all_vm_dates = sorted(set(vm_hf_map.keys()) | set(vm_ns_map.keys()))
            vm_ge3_dates = [
                d for d in all_vm_dates
                if max(vm_hf_map.get(d, -1.0), vm_ns_map.get(d, -1.0)) >= 3.0
            ]
            vm_assessed_n = len(all_vm_dates)
            vasomotor_ge_3_days = len(vm_ge3_dates)
            vm_ge3_weeks = len({(effective_today - d).days // 7 for d in vm_ge3_dates})
            vasomotor_persistent = (
                vm_assessed_n >= 10
                and vasomotor_ge_3_days >= 7
                and (vasomotor_ge_3_days / vm_assessed_n) >= 0.25
                and vm_ge3_weeks >= 2
            )
        else:
            hf_vals = undated_scores_by_code.get("VM_HF", [])
            ns_vals = undated_scores_by_code.get("VM_NS", [])
            max_vm_len = max(len(hf_vals), len(ns_vals))
            vasomotor_ge_3_days = sum(
                1
                for i in range(max_vm_len)
                if max(
                    hf_vals[i] if i < len(hf_vals) else -1.0,
                    ns_vals[i] if i < len(ns_vals) else -1.0,
                ) >= 3.0
            )
            vasomotor_persistent = vasomotor_ge_3_days >= 7

        fatigue_persistent_7, fatigue_ge_3_days, fatigue_assessed_n = is_persistent_core(
            "PH_FT", 3.0, min_rate=0.25, min_days=7, min_weeks=2
        )
        fatigue_persistent_5, _, _ = is_persistent_core(
            "PH_FT", 3.0, min_rate=0.20, min_days=5, min_weeks=2
        )

        def _is_recent_bleeding(rec: Dict[str, Any], window_days: int = 90) -> bool:
            parsed = cls._parse_record_date(rec.get("record_date"))
            if parsed is None:
                return True
            delta = (effective_today - parsed).days
            return 0 <= delta <= window_days

        def _evidence_tier(*, has_objective_anchor: bool, is_tier_a: bool = False) -> str:
            if is_tier_a or has_objective_anchor:
                return "high"
            if screening_gate == "open" and not bias_info["reporting_bias_suspected"]:
                return "moderate"
            return "preliminary"

        def _emit(
            condition_code: str,
            objective_pts: float,
            symptom_pts: float,
            criteria: List[str],
            *,
            threshold: float = 40.0,
            has_objective_anchor: bool = False,
            is_tier_a: bool = False,
            confounders: Optional[List[str]] = None,
            cap_preliminary_below_alert: bool = False,
            suppress: Optional[str] = None,
        ) -> None:
            """Records one rule's evidence and, unless ``suppress`` is given, emits it as a result.

            A suppressed rule (ruled out by a fresh lab) is still evaluated and recorded, so its
            symptom evidence is never lost; it simply does not appear in ``results``.
            """
            scaled_sym = symptom_pts if is_tier_a else (symptom_pts * symptom_reliability)
            total = objective_pts + scaled_sym
            ev_tier = _evidence_tier(has_objective_anchor=has_objective_anchor, is_tier_a=is_tier_a)
            if cap_preliminary_below_alert and ev_tier == "preliminary":
                total = min(total, 55.0)
            rule_evaluations.append({
                "condition_code": condition_code,
                "objective_points": round(objective_pts, 3),
                "symptom_points": round(symptom_pts, 3),
                "symptom_points_scaled": round(scaled_sym, 3),
                "symptom_reliability_applied": 1.0 if is_tier_a else symptom_reliability,
                "is_tier_a": is_tier_a,
                "evidence_strength": ev_tier,
                "threshold": threshold,
                "total": round(total, 1),
                "emitted": bool(total >= threshold) and not suppress,
                "suppressed_reason": suppress,
                "criteria": list(criteria),
                "confounders": list(confounders or []),
            })
            if suppress:
                return
            if total >= threshold:
                results.append(
                    cls._format_result(
                        condition_code,
                        total,
                        criteria,
                        evidence_strength=ev_tier,
                        data_reliability_factor=1.0 if is_tier_a else symptom_reliability,
                        confounder_notes=confounders or [],
                    )
                )

        # ===================================================================
        # TIER A: ACUTE SAFETY RED FLAGS (Evaluated Immediately from Day 1)
        # ===================================================================
        pmb_triggered = False
        if not surg_flags["has_uterus"]:
            suppressed_rules["ENDOMETRIAL_HYPERPLASIA"] = "Post-hysterectomy (no uterus)"
        elif is_postmenopausal_stage(canonical_stage) and deduped_bleeding_all:
            recent_bleeds = [
                r for r in deduped_bleeding_all
                if r.get("status") in BLEEDING_STATUSES and _is_recent_bleeding(r, 90)
            ]
            if recent_bleeds:
                pmb_triggered = True
                # Early continuous combined HRT (0-6 months): light spotting without clots is
                # common & benign (IMS 2024 / NICE NG23); heavy bleeding or clots remain 95% emergency.
                only_light_spotting = all(
                    r.get("status") == "spotting" and not r.get("has_clots")
                    for r in recent_bleeds
                )
                if med_ctx["early_continuous_hrt"] and only_light_spotting:
                    _emit(
                        "ENDOMETRIAL_HYPERPLASIA",
                        55.0,
                        0.0,
                        [
                            "Early continuous-combined HRT breakthrough spotting (within first 6 months) — monitor and review with clinician if persistent beyond 6 months or heavier."
                        ],
                        has_objective_anchor=False,
                        is_tier_a=True,
                        confounders=["Early continuous-combined HRT breakthrough bleeding window (0–6 months)."],
                    )
                else:
                    _emit(
                        "ENDOMETRIAL_HYPERPLASIA",
                        95.0,
                        0.0,
                        ["URGENT RED FLAG: Active vaginal bleeding or spotting in postmenopausal patient"],
                        has_objective_anchor=True,
                        is_tier_a=True,
                    )

        # ===================================================================
        # TIER B: CHRONIC COMORBIDITY SCREENINGS (3-Axis Eligibility + Continuity Gate)
        # ===================================================================
        tier_b_allowed = (
            effective_observation_days >= REQUIRED_DIAGNOSTIC_OBSERVATION_DAYS
            and screening_gate in ("open", "degraded")
        )
        if not tier_b_allowed and not force_tier_b:
            results.sort(key=lambda x: x["confidence_score"], reverse=True)
            context = {
                "engine_version": ENGINE_VERSION,
                "tier_executed": "A_only",
                "continuity": continuity,
                "screening_gate": screening_gate,
                "gate_reason": gate_reason,
                "reporting_bias": bias_info,
                "lab_audit": {
                    "expired": lab_panel["expired"],
                    "aging": lab_panel["aging"],
                    "rcv_alerts": lab_panel["rcv_alerts"],
                    "conversions": lab_panel["conversions"],
                },
                "suppressed_rules": suppressed_rules,
                "suggested_workups": suggested_workups,
                "confounder_notes": global_confounder_notes,
                "rule_evaluations": rule_evaluations,
            }
            return results, context

        # -------------------------------------------------------------------
        # Rule 3b (Tier B): Endometrial Hyperplasia — Prolonged Late-Transition Bleeding
        # -------------------------------------------------------------------
        if (
            surg_flags["has_uterus"]
            and not pmb_triggered
            and canonical_stage == "late_transition"
            and max_bleeding_consecutive_days >= 10
        ):
            _emit(
                "ENDOMETRIAL_HYPERPLASIA",
                0.0,
                75.0,
                [
                    f"Prolonged heavy perimenopausal bleeding for {max_bleeding_consecutive_days} "
                    f"consecutive days (unopposed estrogen hyperplasia risk)"
                ],
                has_objective_anchor=False,
                cap_preliminary_below_alert=False,
            )

        # -------------------------------------------------------------------
        # Rule 1: PCOD / PCOS (Polycystic Ovarian Syndrome)
        # -------------------------------------------------------------------
        pcod_obj = 0.0
        pcod_sym = 0.0
        pcod_criteria: List[str] = []
        pcod_anchor = False

        if med_ctx["hormonal_mask"] != "scheduled_withdrawal" and max_bleeding_consecutive_days >= 7:
            pcod_sym += 35.0
            pcod_criteria.append(f"Prolonged continuous bleeding for {max_bleeding_consecutive_days} consecutive days")

        if lh is not None and fsh is not None and fsh > 0:
            ratio = lh / fsh
            if ratio >= 2.0:
                w = min(lab_weight("lh"), lab_weight("fsh"))
                pcod_obj += 35.0 * w
                pcod_anchor = pcod_anchor or (w >= 1.0)
                pcod_criteria.append(f"Elevated LH:FSH ratio of {ratio:.2f}:1 (hallmark of anovulatory PCOS)")

        if has_elevated_temperature:
            pcod_sym += 15.0
            pcod_criteria.append("Elevated basal body temperature / prolonged hyperthermic phase")

        if testosterone is not None and testosterone > 50.0:
            w = lab_weight("testosterone")
            pcod_obj += 15.0 * w
            pcod_anchor = pcod_anchor or (w >= 1.0)
            pcod_criteria.append(f"Elevated serum testosterone ({testosterone} ng/dL)")

        androgenic_keywords = ["hirsutism", "facial hair", "acne", "hair loss", "hair thinning", "weight gain"]
        if notes_corroborated_keywords(androgenic_keywords, has_anchor=(pcod_anchor or pcod_sym >= 35.0)):
            pcod_sym += 15.0
            pcod_criteria.append("Patient reported androgenic signs (acne, hair thinning, or facial hair)")

        _emit("PCOD_PCOS", pcod_obj, pcod_sym, pcod_criteria, has_objective_anchor=pcod_anchor)

        # -------------------------------------------------------------------
        # Rule 2: Hypothyroidism (Primary or Hashimoto's) — with Rule-Out Guard
        # -------------------------------------------------------------------
        tsh_fresh_normal = is_fresh_normal_lab(active_labs, "tsh", min_val=0.4, max_val=4.5)
        ft4_low = free_t4 is not None and free_t4 < 0.8

        thyroid_ruled_out = bool(tsh_fresh_normal and not ft4_low)

        # Evaluated even when ruled out, so the rule record keeps the symptom evidence the
        # condition would have carried (used by the unified engine and by ablation studies).
        thy_obj = 0.0
        thy_sym = 0.0
        thy_criteria: List[str] = []
        thy_anchor = False

        if tsh is not None and tsh > 4.5:
            w = lab_weight("tsh")
            thy_obj += 50.0 * w
            thy_anchor = thy_anchor or (w >= 1.0)
            thy_criteria.append(f"Elevated TSH of {tsh:.2f} uIU/mL (above normal reference 0.4 - 4.5)")

        if ft4_low and free_t4 is not None:
            w = lab_weight("free_t4")
            thy_obj += 25.0 * w
            thy_anchor = thy_anchor or (w >= 1.0)
            thy_criteria.append(f"Low Free T4 of {free_t4:.2f} ng/dL (below normal reference 0.8 - 1.8)")

        if fatigue_persistent_7:
            thy_sym += 25.0
            thy_criteria.append(
                f"Persistent severe fatigue on {fatigue_ge_3_days} of {fatigue_assessed_n} recent tracked days"
            )

        cold_ok, cold_days, _ = is_persistent_rotating("ROT_THY_CHL", 2.0)
        hypo_keywords = [
            "cold intolerance",
            "feeling cold",
            "constantly chilled",
            "constipation",
            "constipated",
            "sluggish",
            "puffy face",
        ]
        if cold_ok or notes_corroborated_keywords(hypo_keywords, has_anchor=thy_anchor):
            thy_sym += 25.0
            if cold_ok:
                thy_criteria.append(
                    f"Reported characteristic hypothyroid symptoms (cold sensitivity on {cold_days} recent tracked days)"
                )
            else:
                thy_criteria.append("Reported characteristic hypothyroid symptoms (cold intolerance, constipation)")

        # Without a thyroid lab, persistent symptoms suggest TSH/FT4 workup rather than alarming alert
        if thyroid_ruled_out:
            suppressed_rules["THYROID_HYPO"] = f"Ruled out by fresh normal TSH ({tsh:.2f} uIU/mL)"
            _emit(
                "THYROID_HYPO", thy_obj, thy_sym, thy_criteria, has_objective_anchor=thy_anchor,
                suppress="fresh normal TSH",
            )
        elif not thy_anchor and thy_obj == 0.0 and thy_sym >= 40.0:
            suggested_workups.append({
                "condition_code": "THYROID_HYPO",
                "suggested_lab": "Serum TSH and Free T4",
                "reason": "Persistent fatigue with cold sensitivity/hypothyroid cues but no recent thyroid lab on file.",
            })
            _emit(
                "THYROID_HYPO",
                0.0,
                min(thy_sym, 50.0),
                thy_criteria + ["No recent TSH/Free T4 lab on file — recommend thyroid panel before confirming."],
                has_objective_anchor=False,
                cap_preliminary_below_alert=True,
            )
        else:
            _emit("THYROID_HYPO", thy_obj, thy_sym, thy_criteria, has_objective_anchor=thy_anchor)

        # -------------------------------------------------------------------
        # Rule 4: Uterine Leiomyomas (Fibroids) - PALM-L (requires uterus)
        # -------------------------------------------------------------------
        if not surg_flags["has_uterus"]:
            suppressed_rules["UTERINE_FIBROIDS"] = "Post-hysterectomy (no uterus)"
        else:
            fib_obj = 0.0
            fib_sym = 0.0
            fib_criteria: List[str] = []
            fib_anchor = False

            if max_bleeding_consecutive_days >= 7 and has_heavy_bleeding:
                fib_sym += 40.0
                fib_criteria.append("Menorrhagia: Heavy flow lasting >=7 consecutive days")

            if has_clots:
                fib_sym += 15.0
                fib_criteria.append("Frequent passage of blood clots during menstruation")

            if hemoglobin is not None and hemoglobin < 12.0:
                w = lab_weight("hemoglobin")
                fib_obj += 20.0 * w
                fib_anchor = w >= 1.0 and (fib_sym >= 40.0)
                fib_criteria.append(f"Secondary anemia from heavy blood loss (Hemoglobin: {hemoglobin} g/dL)")

            fibroid_keywords = ["pelvic pressure", "bloating", "fullness", "frequent urination", "bladder pressure"]
            if max_pelvic_pain >= 3 or notes_corroborated_keywords(
                fibroid_keywords, has_anchor=(fib_sym >= 40.0 or fib_anchor)
            ):
                fib_sym += 25.0
                fib_criteria.append("Pelvic heaviness, fullness, or urinary frequency")

            _emit("UTERINE_FIBROIDS", fib_obj, fib_sym, fib_criteria, has_objective_anchor=fib_anchor)

        # -------------------------------------------------------------------
        # Rule 5: Functional Ovarian Cyst (requires intact ovaries)
        # -------------------------------------------------------------------
        if surg_flags["bilateral_oophorectomy"]:
            suppressed_rules["FUNCTIONAL_OVARIAN_CYST"] = "Post bilateral oophorectomy"
        else:
            cyst_sym = 0.0
            cyst_criteria: List[str] = []

            if pelvic_pain_days_ge_2 >= 2:
                cyst_sym += 40.0
                cyst_criteria.append(
                    f"Reported recurrent localized pelvic pain (severity up to {max_pelvic_pain}/4) "
                    f"on {pelvic_pain_days_ge_2} tracked days"
                )
            elif max_pelvic_pain >= 2:
                cyst_sym += 20.0
                cyst_criteria.append(f"Reported localized unilateral pelvic pain (severity: {max_pelvic_pain}/4)")

            if max_pelvic_pain >= 2:
                if has_spotting:
                    cyst_sym += 30.0
                    cyst_criteria.append("Irregular intermenstrual spotting characteristic of anovulatory follicular cyst")

                bloat_ok, _, _ = is_persistent_rotating("ROT_GAS_BLT", 2.0)
                cyst_keywords = ["sharp pain", "side pain", "ovary pain", "bloated abdomen", "bloating", "bloated"]
                if bloat_ok or notes_corroborated_keywords(cyst_keywords, has_anchor=(pelvic_pain_days_ge_2 >= 2)):
                    cyst_sym += 20.0
                    cyst_criteria.append("Noted unilateral pelvic discomfort, sharp lower abdominal pain, or bloating")

            _emit("FUNCTIONAL_OVARIAN_CYST", 0.0, cyst_sym, cyst_criteria, has_objective_anchor=False)

        # -------------------------------------------------------------------
        # Rule 6: Iron Deficiency Anemia — with Fresh Normal Hb + Ferritin Rule-Out
        # -------------------------------------------------------------------
        hb_fresh_normal = is_fresh_normal_lab(active_labs, "hemoglobin", min_val=12.5)
        ferritin_fresh_normal = is_fresh_normal_lab(active_labs, "ferritin", min_val=50.0)
        anemia_ruled_out = bool(
            (hb_fresh_normal and ferritin_fresh_normal)
            or (ferritin_fresh_normal and (hemoglobin is None or hemoglobin >= 12.0))
        )

        # Evaluated even when ruled out, so the rule record keeps the symptom evidence.
        ane_obj = 0.0
        ane_sym = 0.0
        ane_criteria: List[str] = []
        ane_anchor = False

        if hemoglobin is not None and hemoglobin < 12.0:
            w = lab_weight("hemoglobin")
            ane_obj += 45.0 * w
            ane_anchor = ane_anchor or (w >= 1.0)
            ane_criteria.append(f"Low Hemoglobin of {hemoglobin} g/dL (normal >= 12.0)")

        if ferritin is not None and ferritin < 30.0:
            w = lab_weight("ferritin")
            ane_obj += 35.0 * w
            ane_anchor = ane_anchor or (w >= 1.0)
            ane_criteria.append(f"Depleted serum ferritin of {ferritin} ng/mL (depleted iron stores)")

        if fatigue_persistent_7 and has_heavy_bleeding:
            ane_sym += 20.0
            ane_criteria.append("Severe persistent fatigue paired with recurrent heavy menstrual bleeding")

        if anemia_ruled_out:
            suppressed_rules["IRON_DEFICIENCY_ANEMIA"] = "Ruled out by fresh normal hemoglobin/ferritin"
            _emit("IRON_DEFICIENCY_ANEMIA", ane_obj, ane_sym, ane_criteria, has_objective_anchor=ane_anchor,
                  suppress="fresh normal hemoglobin/ferritin")
        else:
            _emit("IRON_DEFICIENCY_ANEMIA", ane_obj, ane_sym, ane_criteria, has_objective_anchor=ane_anchor)

        # -------------------------------------------------------------------
        # Rule 7: Premature Ovarian Insufficiency (POI) — ESHRE 2024 & Confounder Guards
        # -------------------------------------------------------------------
        if patient_age < 40:
            if surg_flags["bilateral_oophorectomy"] or canonical_stage == "induced_or_surgical":
                suppressed_rules["POI_EARLY_MENOPAUSE"] = "Induced/surgical menopause (not spontaneous POI)"
            elif not surg_flags["has_uterus"] or surg_flags["endometrial_ablation"]:
                suppressed_rules["POI_EARLY_MENOPAUSE"] = "Amenorrhea is surgical (hysterectomy/ablation)"
            elif med_ctx["hormonal_mask"] == "hormonal_suppression" and (fsh is None or fsh < 25.0):
                suppressed_rules["POI_EARLY_MENOPAUSE"] = "Amenorrhea confounded by hormonal IUD / progestin therapy without postmenopausal FSH"
            else:
                poi_obj = 0.0
                poi_sym = 0.0
                poi_criteria: List[str] = []
                poi_anchor = False

                if (
                    med_ctx["hormonal_mask"] != "hormonal_suppression"
                    and (
                        amenorrhea_days >= 90
                        or canonical_stage in ("early_postmenopause", "late_postmenopause", "late_transition")
                    )
                ):
                    poi_obj += 40.0
                    poi_criteria.append(f"Prolonged amenorrhea ({amenorrhea_days or '>=90'} days) under age 40")

                if fsh is not None and fsh >= 25.0:
                    w = lab_weight("fsh")
                    poi_obj += 45.0 * w
                    poi_anchor = w >= 1.0
                    poi_criteria.append(f"Confirmed postmenopausal FSH ({fsh:.1f} mIU/mL >= 25.0)")

                if vasomotor_persistent:
                    poi_sym += 15.0
                    poi_criteria.append(f"Persistent severe vasomotor episodes on {vasomotor_ge_3_days} recent tracked days")

                if estradiol is not None and estradiol < 25.0:
                    w = lab_weight("estradiol")
                    poi_obj += 10.0 * w
                    poi_criteria.append(f"Hypoestrogenic state (Estradiol {estradiol} pg/mL < 25)")

                poi_notes = [
                    "Per ESHRE 2024 POI guidelines, exclude pregnancy, thyroid dysfunction (TSH), and hyperprolactinemia; confirm with repeat FSH if uncertain."
                ]
                _emit(
                    "POI_EARLY_MENOPAUSE",
                    poi_obj,
                    poi_sym,
                    poi_criteria,
                    threshold=50.0,
                    has_objective_anchor=poi_anchor,
                    confounders=poi_notes,
                )

        # -------------------------------------------------------------------
        # Rule 8: Osteopenia / Osteoporosis
        # -------------------------------------------------------------------
        osteo_obj = 0.0
        osteo_criteria: List[str] = []
        osteo_anchor = False

        if dexa_t_score is not None:
            w = lab_weight("dexa_t_score")
            if dexa_t_score <= -2.5:
                osteo_obj += 80.0 * w
                osteo_anchor = w >= 1.0
                osteo_criteria.append(f"DEXA scan T-score of {dexa_t_score} indicates clinical Osteoporosis (<= -2.5)")
            elif dexa_t_score <= -1.0:
                osteo_obj += 60.0 * w
                osteo_anchor = w >= 1.0
                osteo_criteria.append(f"DEXA scan T-score of {dexa_t_score} indicates Osteopenia (-1.0 to -2.5)")

        if vit_d3 is not None and vit_d3 < 20.0:
            w = lab_weight("vit_d3")
            osteo_obj += 20.0 * w
            osteo_criteria.append(f"Deficient Vitamin D3 ({vit_d3} ng/mL), accelerating bone mineral density loss")

        _emit("OSTEOPENIA_OSTEOPOROSIS", osteo_obj, 0.0, osteo_criteria, has_objective_anchor=osteo_anchor)

        # -------------------------------------------------------------------
        # Rule 9: Genitourinary Syndrome of Menopause (GSM)
        # -------------------------------------------------------------------
        gsm_domains: List[str] = []
        dry_ok, _, _ = is_persistent_rotating("ROT_URO_DRY", 2.0)
        if dry_ok or notes_corroborated_patterns([r"\b(?:vaginal|vulvar|intimate)\s+dryness\b"]):
            gsm_domains.append("vaginal dryness")

        pain_ok, _, _ = is_persistent_rotating("ROT_URO_PAIN", 2.0)
        if pain_ok or notes_corroborated_patterns([
            r"\bpainful\s+(?:sex|intercourse|intimacy)\b",
            r"\bdyspareunia\b",
            r"\bpain\s+(?:with|during)\s+(?:sex|intercourse|intimacy)\b",
            r"\b(?:vaginal|vulvar|urinary)\s+burning\b",
            r"\bburning\s+(?:when\s+urinat\w*|on\s+urination|while\s+peeing|during\s+urination|in\s+(?:the\s+)?vagina)\b",
            r"\bdysuria\b",
        ]):
            gsm_domains.append("urogenital discomfort / dyspareunia")

        urg_ok, _, _ = is_persistent_rotating("ROT_URO_URG", 2.0)
        if urg_ok or notes_corroborated_patterns([
            r"\burinary\s+urgency\b",
            r"\burinary\s+tract\s+infection\b",
            r"\bbladder\s+infection\b",
            r"\butis?\b",
        ]):
            gsm_domains.append("urinary urgency / UTI symptoms")

        if len(gsm_domains) >= 2:
            _emit(
                "GSM_ATROPHIC_VAGINITIS",
                0.0,
                65.0,
                [f"Reported cardinal GSM symptoms: {', '.join(gsm_domains)}"],
                has_objective_anchor=False,
            )
        elif len(gsm_domains) == 1:
            _emit(
                "GSM_ATROPHIC_VAGINITIS",
                0.0,
                40.0,
                [f"Reported urogenital symptom: {gsm_domains[0]}"],
                has_objective_anchor=False,
            )

        # -------------------------------------------------------------------
        # Rule 10: Cardiovascular Dyslipidemia & Endothelial Risk
        # -------------------------------------------------------------------
        has_abnormal_lipid_marker = (
            (ldl is not None and ldl >= 130.0)
            or (total_cholesterol is not None and total_cholesterol >= 200.0)
            or (triglycerides is not None and triglycerides >= 150.0)
            or (hdl is not None and hdl < 50.0)
        )
        if has_abnormal_lipid_marker:
            cvd_obj = 0.0
            cvd_sym = 0.0
            cvd_criteria: List[str] = []
            cvd_anchor = False

            if ldl is not None and ldl >= 130.0:
                w = lab_weight("ldl")
                cvd_obj += 40.0 * w
                cvd_anchor = cvd_anchor or (w >= 1.0)
                cvd_criteria.append(f"Elevated LDL cholesterol of {ldl} mg/dL (atherogenic threshold >= 130)")
            if total_cholesterol is not None and total_cholesterol >= 200.0:
                w = lab_weight("total_cholesterol")
                cvd_obj += 30.0 * w
                cvd_anchor = cvd_anchor or (w >= 1.0)
                cvd_criteria.append(f"Total cholesterol of {total_cholesterol} mg/dL (borderline-high threshold >= 200)")
            if triglycerides is not None and triglycerides >= 150.0:
                w = lab_weight("triglycerides")
                cvd_obj += 25.0 * w
                cvd_anchor = cvd_anchor or (w >= 1.0)
                cvd_criteria.append(f"Elevated triglycerides of {triglycerides} mg/dL (>= 150)")
            if hdl is not None and hdl < 50.0:
                w = lab_weight("hdl")
                cvd_obj += 25.0 * w
                cvd_anchor = cvd_anchor or (w >= 1.0)
                cvd_criteria.append(f"Low cardioprotective HDL of {hdl} mg/dL (< 50)")

            palp_ok, palp_days, _ = is_persistent_rotating("ROT_CAR_PAL", 2.0, min_days=3)
            if palp_ok:
                cvd_sym += 20.0
                cvd_criteria.append(f"Recurrent heart palpitations reported on {palp_days} recent tracked days")
            if notes_corroborated_keywords([
                "high blood pressure",
                "elevated blood pressure",
                "blood pressure is high",
                "exertional dyspnea",
                "shortness of breath on exertion",
            ], has_anchor=cvd_anchor):
                cvd_sym += 15.0
                cvd_criteria.append("Reported exertional dyspnea or elevated blood pressure")
            if is_postmenopausal_stage(canonical_stage):
                cvd_obj += 15.0
                cvd_criteria.append("Postmenopausal estrogen withdrawal (established cardiovascular risk window)")

            _emit("CVD_DYSLIPIDEMIA", cvd_obj, cvd_sym, cvd_criteria, has_objective_anchor=cvd_anchor)

        # -------------------------------------------------------------------
        # Rule 11: Metabolic Syndrome / Type 2 Diabetes Dysglycemia — with Rule-Out
        # -------------------------------------------------------------------
        a1c_fresh_normal = is_fresh_normal_lab(active_labs, "hba1c", max_val=5.49)
        fbg_fresh_normal = is_fresh_normal_lab(active_labs, "fasting_glucose", max_val=94.9)
        has_dysglycemia_marker = (
            (hba1c is not None and hba1c >= 5.7)
            or (fasting_glucose is not None and fasting_glucose >= 100.0)
            or (triglycerides is not None and triglycerides >= 150.0)
        )
        def _metabolic_symptom_items(met_anchor: bool) -> Tuple[float, List[str]]:
            """Symptom evidence for the metabolic rule: fatigue plus appetite or weight cues."""
            points = 0.0
            items: List[str] = []
            if fatigue_persistent_5:
                points += 15.0
                items.append(f"Chronic lethargy with severe fatigue on {fatigue_ge_3_days} recent tracked days")
            app_ok, _, _ = is_persistent_rotating("ROT_MET_APP", 3.0)
            if app_ok or notes_corroborated_keywords([
                "weight gain",
                "gaining weight",
                "unexplained weight",
                "sugar cravings",
                "carb cravings",
                "craving sugar",
                "always hungry",
                "excessive thirst",
                "frequent urination",
                "polyuria",
            ], has_anchor=met_anchor):
                points += 15.0
                items.append("Reported visceral weight gain, sugar cravings, or polyuria")
            return points, items

        metabolic_ruled_out = bool(
            a1c_fresh_normal and fbg_fresh_normal and not (triglycerides is not None and triglycerides >= 150.0)
        )
        if metabolic_ruled_out:
            # Evaluated even when ruled out, so the rule record keeps the symptom evidence.
            met_sym, met_sym_criteria = _metabolic_symptom_items(False)
            suppressed_rules["METABOLIC_SYNDROME_T2D"] = "Ruled out by fresh normal HbA1c and fasting glucose"
            _emit("METABOLIC_SYNDROME_T2D", 0.0, met_sym, met_sym_criteria, has_objective_anchor=False,
                  suppress="fresh normal HbA1c and fasting glucose")
        elif has_dysglycemia_marker:
            met_obj = 0.0
            met_sym = 0.0
            met_criteria: List[str] = []
            met_anchor = False

            if hba1c is not None and hba1c >= 5.7:
                w = lab_weight("hba1c")
                band = "diabetic" if hba1c >= 6.5 else "prediabetic"
                met_obj += 45.0 * w
                met_anchor = met_anchor or (w >= 1.0)
                met_criteria.append(f"HbA1c of {hba1c}% in the {band} range (threshold >= 5.7%)")
            if fasting_glucose is not None and fasting_glucose >= 100.0:
                w = lab_weight("fasting_glucose")
                met_obj += 40.0 * w
                met_anchor = met_anchor or (w >= 1.0)
                met_criteria.append(f"Impaired fasting glucose of {fasting_glucose} mg/dL (threshold >= 100)")
            if triglycerides is not None and triglycerides >= 150.0:
                w = lab_weight("triglycerides")
                met_obj += 15.0 * w
                met_criteria.append(f"Hypertriglyceridemia of {triglycerides} mg/dL (metabolic syndrome criterion >= 150)")

            met_sym, met_sym_criteria = _metabolic_symptom_items(met_anchor)
            met_criteria.extend(met_sym_criteria)

            _emit("METABOLIC_SYNDROME_T2D", met_obj, met_sym, met_criteria, has_objective_anchor=met_anchor)

        # -------------------------------------------------------------------
        # Rule 12: Adenomyosis (PALM-A) — requires intact uterus
        # -------------------------------------------------------------------
        if not surg_flags["has_uterus"]:
            suppressed_rules["ADENOMYOSIS"] = "Post-hysterectomy (no uterus)"
        elif is_reproductive_or_transition_stage(canonical_stage) and max_pelvic_pain >= 2:
            adeno_sym = 30.0
            adeno_criteria = [
                f"Moderate-to-severe pelvic pain / dysmenorrhea (up to {max_pelvic_pain}/4) "
                f"on {pelvic_pain_days_ge_2} logged cycle day(s)"
            ]
            if max_bleeding_consecutive_days >= 7 or heavy_bleeding_days >= 3:
                adeno_sym += 35.0
                adeno_criteria.append(
                    f"Heavy or prolonged uterine bleeding ({heavy_bleeding_days} heavy day(s), "
                    f"longest run: {max_bleeding_consecutive_days} day(s))"
                )
            if has_clots:
                adeno_sym += 20.0
                adeno_criteria.append("Passage of blood clots during menstruation")

            _emit("ADENOMYOSIS", 0.0, adeno_sym, adeno_criteria, has_objective_anchor=False)

        # -------------------------------------------------------------------
        # Rule 13: Endometriosis / Ovarian Endometrioma
        # -------------------------------------------------------------------
        endo_obj = 0.0
        endo_sym = 0.0
        endo_criteria: List[str] = []
        endo_anchor = False

        if pelvic_pain_days_ge_2 >= 2:
            endo_sym += 35.0
            endo_criteria.append(
                f"Recurrent pelvic pain on {pelvic_pain_days_ge_2} logged cycle days "
                f"(up to {max_pelvic_pain}/4), consistent with cyclical dysmenorrhea"
            )
        elif max_pelvic_pain >= 2:
            endo_sym += 20.0
            endo_criteria.append(f"Reported pelvic pain (up to {max_pelvic_pain}/4)")

        if endo_sym > 0.0:
            uro_pain_ok, _, _ = is_persistent_rotating("ROT_URO_PAIN", 3.0)
            if uro_pain_ok or notes_corroborated_keywords([
                "dyspareunia",
                "painful sex",
                "pain during sex",
                "pain with intercourse",
                "pain during intercourse",
                "painful intimacy",
                "pain during intimacy",
                "dyschezia",
                "painful bowel movements",
            ], has_anchor=(pelvic_pain_days_ge_2 >= 2)):
                endo_sym += 20.0
                endo_criteria.append("Dyspareunia or discomfort during intimacy")
            blt_ok, _, _ = is_persistent_rotating("ROT_GAS_BLT", 3.0, min_days=3)
            if blt_ok or notes_corroborated_keywords(["bloating", "bloated"], has_anchor=(pelvic_pain_days_ge_2 >= 2)):
                endo_sym += 15.0
                endo_criteria.append("Cyclical abdominal bloating or pelvic fullness")
            if has_spotting:
                endo_sym += 15.0
                endo_criteria.append("Intermenstrual spotting")
            if ca125 is not None and ca125 > 35.0:
                w = lab_weight("ca125")
                endo_obj += 20.0 * w
                endo_anchor = w >= 1.0
                endo_criteria.append(f"Mildly elevated CA-125 of {ca125} U/mL (> 35)")

            _emit("ENDOMETRIOSIS_ENDOMETRIOMA", endo_obj, endo_sym, endo_criteria, has_objective_anchor=endo_anchor)

        # -------------------------------------------------------------------
        # Rule 14: Perimenopausal Affective Disorder / Depression (+ Vasomotor Domino Discount)
        # -------------------------------------------------------------------
        mood_mean = series_mean("PS_MD")
        mood_assessed_days = assessed_day_count("PS_MD")
        mood_weeks = distinct_weeks_at_least("PS_MD", 2.0)
        night_sweats_mean = series_mean("VM_NS")
        vasomotor_domino = (night_sweats_mean is not None and night_sweats_mean >= 2.5)

        if mood_mean is not None and mood_mean >= 2.5 and mood_assessed_days >= 10 and mood_weeks >= 2:
            dep_sym = 35.0
            dep_criteria = [
                f"Persistently low mood: mean mood intensity of {mood_mean:.1f}/4 "
                f"across {mood_assessed_days} recent assessed days"
            ]
            dep_confounders: List[str] = []

            sleep_assessed = assessed_day_count("SL_SQ")
            if sleep_assessed > 0:
                sleep_disrupted_share = days_at_least("SL_SQ", 2.0) / sleep_assessed
                if sleep_disrupted_share >= 0.40:
                    dep_sym += 20.0
                    dep_criteria.append(
                        f"Sleep disruption on {sleep_disrupted_share:.0%} of recent assessed days (>= 40%)"
                    )

            fatigue_assessed = assessed_day_count("PH_FT")
            if fatigue_assessed > 0:
                fatigue_share = days_at_least("PH_FT", 2.0) / fatigue_assessed
                if fatigue_share >= 0.40:
                    dep_sym += 15.0
                    dep_criteria.append(
                        f"Fatigue or low energy on {fatigue_share:.0%} of recent assessed days (>= 40%)"
                    )

            irr_ok, _, _ = is_persistent_rotating("ROT_PS_IRR", 3.0)
            if irr_ok:
                dep_sym += 10.0
                dep_criteria.append("Severe irritability reported on multiple recent tracked days")

            if notes_corroborated_keywords([
                "depressed",
                "depression",
                "hopeless",
                "worthless",
                "anhedonia",
                "crying",
                "tearful",
                "low mood",
                "can't cope",
                "emotional blunting",
            ], has_anchor=True):
                dep_sym += 15.0
                dep_criteria.append("Self-reported depressive symptoms (low mood, hopelessness, or tearfulness)")

            if vasomotor_domino:
                dep_sym *= 0.72
                dep_confounders.append(
                    f"Vasomotor domino effect: severe night sweats (mean {night_sweats_mean:.1f}/4) may be driving secondary sleep disruption and low mood."
                )

            _emit(
                "PERIMENOPAUSAL_DEPRESSION",
                0.0,
                dep_sym,
                dep_criteria,
                has_objective_anchor=False,
                confounders=dep_confounders,
                cap_preliminary_below_alert=vasomotor_domino,
            )

        # -------------------------------------------------------------------
        # Rule 15: Obstructive Sleep Apnea (OSA)
        # -------------------------------------------------------------------
        sleep_mean = series_mean("SL_SQ")
        sleep_assessed_days = assessed_day_count("SL_SQ")
        sleep_weeks = distinct_weeks_at_least("SL_SQ", 2.0)
        sleep_study_confirms_osa = ahi is not None and ahi >= 5.0
        unrefreshing_sleep_without_night_sweats = (
            sleep_mean is not None
            and sleep_mean >= 2.5
            and sleep_assessed_days >= 10
            and sleep_weeks >= 2
            and night_sweats_mean is not None
            and night_sweats_mean < 1.5
        )

        if sleep_study_confirms_osa or unrefreshing_sleep_without_night_sweats:
            osa_obj = 0.0
            osa_sym = 0.0
            osa_criteria: List[str] = []
            osa_anchor = False

            if unrefreshing_sleep_without_night_sweats:
                osa_sym += 35.0
                osa_criteria.append(
                    f"Persistently disrupted sleep: mean intensity of {sleep_mean:.1f}/4 "
                    f"across {sleep_assessed_days} recent assessed night(s)"
                )
                osa_sym += 15.0
                osa_criteria.append(
                    f"Sleep disruption not explained by night sweats (mean {night_sweats_mean:.1f}/4, below 1.5)"
                )
            fatigue_mean = series_mean("PH_FT")
            if fatigue_mean is not None and fatigue_mean >= 2.5:
                osa_sym += 30.0
                osa_criteria.append(f"High daytime fatigue: mean intensity of {fatigue_mean:.1f}/4")
            if notes_corroborated_patterns([
                r"\bsnor(?:e|es|ed|ing)\b",
                r"\bgasping\b",
                r"\bchoking\b",
                r"\bstopped\s+breathing\b",
                r"\bpause\s+in\s+breathing\b",
                r"\bmorning\s+headaches?\b",
                r"\bwitnessed\s+apnea\b",
            ], has_anchor=(sleep_study_confirms_osa or unrefreshing_sleep_without_night_sweats)):
                osa_sym += 20.0
                osa_criteria.append("Reported snoring, gasping, choking, or morning headaches")
            if sleep_study_confirms_osa:
                w = lab_weight("ahi")
                osa_obj += 50.0 * w
                osa_anchor = w >= 1.0
                osa_criteria.append(f"Sleep study apnea-hypopnea index of {ahi}/h (>= 5)")

            _emit("OBSTRUCTIVE_SLEEP_APNEA", osa_obj, osa_sym, osa_criteria, has_objective_anchor=osa_anchor)

        # Sort descending by (evidence_strength priority, confidence_score)
        strength_rank = {"high": 3, "moderate": 2, "preliminary": 1}
        results.sort(
            key=lambda x: (x["confidence_score"], strength_rank.get(x.get("evidence_strength", "moderate"), 2)),
            reverse=True,
        )

        # Cluster arbitration: mark top condition per overlapping cluster as "primary",
        # remaining candidates as "secondary_differential" so clinicians see clean differential ranking.
        cls._apply_cluster_arbitration(results)

        context = {
            "engine_version": ENGINE_VERSION,
            "tier_executed": "A+B",
            "continuity": continuity,
            "screening_gate": screening_gate,
            "gate_reason": gate_reason,
            "reporting_bias": bias_info,
            "lab_audit": {
                "expired": lab_panel["expired"],
                "aging": lab_panel["aging"],
                "rcv_alerts": lab_panel["rcv_alerts"],
                "conversions": lab_panel["conversions"],
            },
            "suppressed_rules": suppressed_rules,
            "suggested_workups": suggested_workups,
            "confounder_notes": global_confounder_notes,
            "rule_evaluations": rule_evaluations,
        }
        if force_tier_b:
            context["tier_b_forced"] = True
        return results, context

    @staticmethod
    def _apply_cluster_arbitration(results: List[Dict[str, Any]]) -> None:
        """Ranks overlapping clinical clusters competitively (primary vs secondary_differential)."""
        for cluster_name, cluster_codes in (
            ("uterine_bleeding", UTERINE_BLEEDING_CLUSTER),
            ("fatigue_affective", FATIGUE_AFFECTIVE_CLUSTER),
        ):
            members = [r for r in results if r["condition_code"] in cluster_codes]
            if len(members) <= 1:
                for m in members:
                    m["cluster"] = cluster_name
                    m["cluster_role"] = "primary"
                continue
            # Members are already sorted descending by score
            for idx, m in enumerate(members):
                m["cluster"] = cluster_name
                if idx == 0 or m.get("evidence_strength") == "high":
                    m["cluster_role"] = "primary"
                else:
                    m["cluster_role"] = "secondary_differential"
                    m.setdefault("confounder_notes", []).append(
                        f"Overlaps with primary differential candidate ({members[0]['condition_name']}) — consider ruling out together."
                    )

    @staticmethod
    def _parse_record_date(raw_date: Any) -> Optional[date]:
        return parse_record_date(raw_date)

    @classmethod
    def _compute_max_bleeding_consecutive_days(cls, bleeding_records: List[Dict[str, Any]]) -> int:
        if not bleeding_records:
            return 0

        dated_by_day: Dict[date, Dict[str, Any]] = {}
        undated_records: List[Dict[str, Any]] = []

        for rec in bleeding_records:
            if not isinstance(rec, dict):
                continue
            parsed = cls._parse_record_date(rec.get("record_date"))
            if parsed is not None:
                dated_by_day[parsed] = rec
            else:
                undated_records.append(rec)

        def _extract_duration(rec: Dict[str, Any]) -> int:
            if rec.get("status") not in BLEEDING_STATUSES:
                return 0
            raw_dur = rec.get("duration_days")
            if raw_dur is None or isinstance(raw_dur, bool):
                return 0
            try:
                dur = int(raw_dur)
            except (TypeError, ValueError):
                return 0
            return max(0, dur)

        if dated_by_day:
            max_streak = 0
            current_streak = 0
            max_duration_days = 0
            previous_recorded_day: Optional[date] = None

            for record_date in sorted(dated_by_day.keys()):
                rec = dated_by_day[record_date]
                is_bleeding = rec.get("status") in BLEEDING_STATUSES
                if not is_bleeding:
                    current_streak = 0
                elif previous_recorded_day is not None and (record_date - previous_recorded_day).days == 1:
                    current_streak += 1
                else:
                    current_streak = 1
                previous_recorded_day = record_date
                if current_streak > max_streak:
                    max_streak = current_streak
                dur = _extract_duration(rec)
                if dur > max_duration_days:
                    max_duration_days = dur

            return max(max_streak, max_duration_days)

        max_streak = 0
        current_streak = 0
        max_duration_days = 0
        for rec in undated_records:
            if rec.get("status") in BLEEDING_STATUSES:
                current_streak += 1
                if current_streak > max_streak:
                    max_streak = current_streak
                dur = _extract_duration(rec)
                if dur > max_duration_days:
                    max_duration_days = dur
            else:
                current_streak = 0
        return max(max_streak, max_duration_days)

    @classmethod
    def _format_result(
        cls,
        condition_code: str,
        score: float,
        criteria: List[str],
        *,
        evidence_strength: str = "moderate",
        data_reliability_factor: float = 1.0,
        confounder_notes: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        catalog_entry = next((c for c in DIFFERENTIAL_CONDITIONS_CATALOG if c["code"] == condition_code), None)
        clamped_score = round(min(100.0, max(0.0, score)), 1)

        if clamped_score >= 80.0:
            risk_tier = "critical"
        elif clamped_score >= 60.0:
            risk_tier = "high"
        elif clamped_score >= 40.0:
            risk_tier = "moderate"
        else:
            risk_tier = "low"

        name = catalog_entry["name"] if catalog_entry else condition_code
        category = catalog_entry["category"] if catalog_entry else "General"
        workup = catalog_entry["recommended_workup"] if catalog_entry else "Consult clinician for assessment."

        return {
            "condition_code": condition_code,
            "condition_name": name,
            "category": category,
            "confidence_score": clamped_score,
            "risk_tier": risk_tier,
            "evidence_strength": evidence_strength,
            "data_reliability_factor": round(data_reliability_factor, 3),
            "cluster_role": "primary",
            "confounder_notes": list(confounder_notes or []),
            "matching_criteria_met": criteria,
            "recommended_workup": workup,
            "engine_version": ENGINE_VERSION,
        }
