"""Deterministic Clinical Differential & Disease Pattern Screening Engine.

Evaluates longitudinal patient symptom data, bleeding patterns, basal body temperature,
and verified local lab markers against the 15-disease clinical knowledge matrix.
Outputs objective confidence scores (0-100%) and triggers anomaly alerts.

Includes strict two-tier temporal gating:
- Tier A (Acute Safety Red Flags): Evaluated immediately from Day 1 (e.g. recent Postmenopausal
  Bleeding within <=90 days).
- Tier B (Chronic Comorbidity Screenings): Strictly requires >= 30 unique complete daily
  observation days (all 6 core symptoms recorded on valid non-future calendar dates).
  Verified labs NEVER bypass the 30-day observation threshold for diagnosis-oriented
  chronic differential screening.

Symptom codes are canonicalized before any rule runs: adaptive check-in codes (CORE_VM_HF, ...)
and legacy aliases (SO_FT, MD_AN, MD_MS, SL_IN, SL_NW, SO_JA, CG_BF, UG_VD) resolve to the
same canonical codes so every check-in flow feeds identical symptom trajectories.
"""

from datetime import date, datetime, timedelta
import math
import re
from typing import Dict, List, Optional, Any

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
from backend.app.analytics.overview_summary import CODE_ALIASES
from backend.app.clinical.instruments import DIFFERENTIAL_CONDITIONS_CATALOG, RED_FLAG_INDICATORS

# Flow statuses that count as a recorded bleeding day
BLEEDING_STATUSES = ("spotting", "light", "normal", "heavy")

# Canonical STRAW+10 stages in which adenomyosis (a cycling, pre-menopausal uterus disorder) is screened
REPRODUCTIVE_AND_TRANSITION_STAGES = ("reproductive_late", "early_transition", "late_transition")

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


class DifferentialScreeningEngine:
    """Evaluates clinical disease patterns deterministically with weighted scoring and 30-day gating."""

    @staticmethod
    def _is_negated_or_resolved(sentence: str, match: "re.Match[str]") -> bool:
        """Returns True if a keyword/pattern match in a sentence is negated or resolved."""
        before = sentence[max(0, match.start() - 60):match.start()]
        breaks = list(_CLAUSE_BREAK_BEFORE_RE.finditer(before))
        scope_before = before[breaks[-1].end():] if breaks else before

        # Double negation before match (e.g. "haven't stopped having bloating") means still active
        if not _DOUBLE_NEG_CONTINUE_RE.search(scope_before):
            if _PRE_NEGATION_RE.search(scope_before):
                return True

        # Check immediate post-match resolution (e.g. "bloating resolved" / "constipation stopped")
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
        """Searches exact word-boundary keywords with negation guards."""
        patterns = [r"\b" + re.escape(kw.strip().lower()) + r"\b" for kw in keywords if kw and kw.strip()]
        return cls._matches_any_pattern(notes_corpus, patterns)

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
    ) -> List[Dict[str, Any]]:
        """Evaluates patient data against all 15 clinical condition rules with strict 30-day Tier B gating.

        Returns a list of matched conditions with calculated confidence scores,
        risk tiers, and specific clinical criteria met.
        """
        results: List[Dict[str, Any]] = []
        effective_today = today if today is not None else date.today()
        canonical_stage = normalize_straw_stage(straw_stage)
        daily_records = daily_records or []
        bleeding_records = bleeding_records or []

        # -------------------------------------------------------------------
        # Determine authoritative valid observation day count (30-day gate)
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
            valid_days = eligibility["valid_observation_days"]
            if total_recorded_days is not None:
                effective_observation_days = min(valid_days, max(0, int(total_recorded_days)))
            else:
                effective_observation_days = valid_days
        else:
            # Legacy synthetic unit-test mode without date keys on daily_records
            effective_observation_days = max(0, int(total_recorded_days)) if total_recorded_days is not None else 0

        # -------------------------------------------------------------------
        # Deduplicate bleeding records by record_date (keep latest, exclude future dates)
        # Only use undated bleeding records if NO dated bleeding records exist.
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

        if has_any_dated_bleeding:
            deduped_bleeding = [dated_bleeding_by_date[d] for d in sorted(dated_bleeding_by_date.keys())]
        else:
            deduped_bleeding = list(undated_bleeding)

        # Precompute bleeding metrics on deduplicated records
        max_bleeding_consecutive_days = cls._compute_max_bleeding_consecutive_days(deduped_bleeding)
        has_heavy_bleeding = any(r.get("status") == "heavy" for r in deduped_bleeding)
        heavy_bleeding_days = sum(1 for r in deduped_bleeding if r.get("status") == "heavy")
        has_spotting = any(r.get("status") == "spotting" for r in deduped_bleeding)
        has_clots = any(r.get("has_clots") is True for r in deduped_bleeding)

        # Basal body temperature metrics (null-safe)
        temperatures: List[float] = []
        for r in deduped_bleeding:
            temp = cls._safe_float(r.get("basal_body_temp"))
            if temp is not None:
                temperatures.append(temp)
        has_elevated_temperature = any(t >= 37.2 for t in temperatures)

        # Pelvic pain: deduplicated peak intensity and count of moderate-to-severe days
        pelvic_pain_values: List[float] = []
        for r in deduped_bleeding:
            pain = cls._safe_float(r.get("pelvic_pain_intensity"))
            pelvic_pain_values.append(pain if pain is not None and pain >= 0.0 else 0.0)
        max_pelvic_pain = int(max(pelvic_pain_values, default=0.0))
        pelvic_pain_days_ge_2 = sum(1 for value in pelvic_pain_values if value >= 2.0)

        # -------------------------------------------------------------------
        # Deduplicate symptom intensity trajectories by (code, date) keeping latest
        # Null-safe: skip None / invalid intensities and non-symptom metadata codes
        # -------------------------------------------------------------------
        dated_scores_by_code: Dict[str, Dict[date, float]] = {}
        undated_scores_by_code: Dict[str, List[float]] = {}
        dated_notes_map: Dict[tuple, str] = {}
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
                    dated_notes_map[(parsed_date, canon_code or f"__row_{idx}")] = lower_note
                else:
                    undated_notes.append(lower_note)

            if is_non_symptom_code(raw_code):
                continue

            valid_intensity = parse_valid_intensity(record.get("intensity"))
            if valid_intensity is None:
                continue

            if parsed_date is not None:
                dated_scores_by_code.setdefault(canon_code, {})[parsed_date] = valid_intensity
            else:
                undated_scores_by_code.setdefault(canon_code, []).append(valid_intensity)

        if has_dated_daily_records:
            symptom_scores_by_code: Dict[str, List[float]] = {
                code: [day_map[d] for d in sorted(day_map.keys())]
                for code, day_map in dated_scores_by_code.items()
            }
            notes_corpus: List[str] = [
                dated_notes_map[k] for k in sorted(dated_notes_map.keys(), key=lambda item: (item[0], item[1]))
            ]
            # Vasomotor: count unique calendar days where max(VM_HF, VM_NS) >= 3
            vm_hf_by_date = dated_scores_by_code.get("VM_HF", {})
            vm_ns_by_date = dated_scores_by_code.get("VM_NS", {})
            all_vm_dates = set(vm_hf_by_date.keys()) | set(vm_ns_by_date.keys())
            vasomotor_ge_3_days = sum(
                1
                for d in all_vm_dates
                if max(vm_hf_by_date.get(d, -1.0), vm_ns_by_date.get(d, -1.0)) >= 3.0
            )
        else:
            symptom_scores_by_code = undated_scores_by_code
            notes_corpus = undated_notes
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

        fatigue_series = symptom_scores_by_code.get("PH_FT", [])
        fatigue_ge_3_days = sum(1 for score in fatigue_series if score >= 3.0)

        mood_series = symptom_scores_by_code.get("PS_MD", [])

        # -------------------------------------------------------------------
        # Case-insensitive lab marker extraction (null/NaN safe)
        # -------------------------------------------------------------------
        normalized_labs: Dict[str, float] = {}
        for lab_key, lab_val in (verified_labs or {}).items():
            if not isinstance(lab_key, str):
                continue
            num_val = cls._safe_float(lab_val)
            if num_val is not None:
                normalized_labs[lab_key.strip().lower()] = num_val

        def lab(*names: str) -> Optional[float]:
            """Returns the first verified value among case-insensitive accepted spellings."""
            for name in names:
                value = normalized_labs.get(name.strip().lower())
                if value is not None:
                    return value
            return None

        lh = lab("LH", "Luteinizing Hormone", "S.LH", "Serum LH")
        fsh = lab("FSH", "Follicle Stimulating Hormone", "S.FSH", "Serum FSH")
        tsh = lab("TSH", "Thyroid Stimulating Hormone", "S.TSH", "Thyrotropin", "Ultrasensitive TSH")
        free_t4 = lab("Free T4", "FT4", "Free Thyroxine", "Free_T4")
        hemoglobin = lab("Hemoglobin", "Hb", "Haemoglobin", "Total Hb")
        ferritin = lab("Ferritin", "Serum Ferritin", "S.Ferritin")
        estradiol = lab("Estradiol", "E2", "S.Estradiol", "Serum Estradiol")
        testosterone = lab("Testosterone", "Total Testosterone", "S.Testosterone")
        fasting_glucose = lab("Fasting Glucose", "Glucose", "Fasting Blood Sugar", "FBG", "FBS")
        hba1c = lab("HbA1c", "A1C", "Glycated Hemoglobin", "Glycosylated Hemoglobin")
        total_cholesterol = lab("Total Cholesterol", "Cholesterol Total", "Cholesterol", "Serum Cholesterol")
        ldl = lab("LDL", "LDL Cholesterol", "LDL-C")
        hdl = lab("HDL", "HDL Cholesterol", "HDL-C")
        triglycerides = lab("Triglycerides", "Triglyceride", "Serum Triglycerides", "TG")
        vit_d3 = lab("Vitamin D3", "Vit D", "Vit D3", "25-OH Vitamin D", "Vitamin D Total")
        dexa_t_score = lab("DEXA T-score", "DEXA T Score", "T-score")
        ca125 = lab("CA-125", "CA125")
        ahi = lab("AHI", "Apnea-Hypopnea Index")

        def contains_any_keyword(keywords: List[str]) -> bool:
            return cls._matches_any_keyword(notes_corpus, keywords)

        def contains_any_pattern(patterns: List[str]) -> bool:
            return cls._matches_any_pattern(notes_corpus, patterns)

        def series_mean(code: str) -> Optional[float]:
            values = symptom_scores_by_code.get(code, [])
            return sum(values) / len(values) if values else None

        def assessed_day_count(code: str) -> int:
            return len(symptom_scores_by_code.get(code, []))

        def days_at_least(code: str, threshold: float) -> int:
            return sum(1 for v in symptom_scores_by_code.get(code, []) if v >= threshold)

        def _is_recent_bleeding(rec: Dict[str, Any], window_days: int = 90) -> bool:
            parsed = cls._parse_record_date(rec.get("record_date"))
            if parsed is None:
                return True
            delta = (effective_today - parsed).days
            return 0 <= delta <= window_days

        # ===================================================================
        # TIER A: ACUTE SAFETY RED FLAGS (Evaluated Immediately from Day 1)
        # ===================================================================
        pmb_triggered = False
        if is_postmenopausal_stage(canonical_stage) and deduped_bleeding:
            recent_active_bleeding = any(
                r.get("status") in BLEEDING_STATUSES and _is_recent_bleeding(r, 90)
                for r in deduped_bleeding
            )
            if recent_active_bleeding:
                pmb_triggered = True
                results.append(
                    cls._format_result(
                        "ENDOMETRIAL_HYPERPLASIA",
                        95.0,
                        ["URGENT RED FLAG: Active vaginal bleeding or spotting in postmenopausal patient"],
                    )
                )

        # ===================================================================
        # TIER B: CHRONIC COMORBIDITY SCREENINGS
        # MANDATORY 30-DAY GATE: Strictly require >= 30 unique valid observation days.
        # Verified labs NEVER bypass the 30-day diagnostic observation gate.
        # ===================================================================
        if effective_observation_days < REQUIRED_DIAGNOSTIC_OBSERVATION_DAYS:
            results.sort(key=lambda x: x["confidence_score"], reverse=True)
            return results

        # -------------------------------------------------------------------
        # Rule 3b (Tier B): Endometrial Hyperplasia — Prolonged Late-Transition Bleeding
        # -------------------------------------------------------------------
        if not pmb_triggered and canonical_stage == "late_transition" and max_bleeding_consecutive_days >= 10:
            results.append(
                cls._format_result(
                    "ENDOMETRIAL_HYPERPLASIA",
                    75.0,
                    [
                        f"Prolonged heavy perimenopausal bleeding for {max_bleeding_consecutive_days} "
                        f"consecutive days (unopposed estrogen hyperplasia risk)"
                    ],
                )
            )

        # -------------------------------------------------------------------
        # Rule 1: PCOD / PCOS (Polycystic Ovarian Syndrome)
        # -------------------------------------------------------------------
        pcod_score = 0.0
        pcod_criteria: List[str] = []

        if max_bleeding_consecutive_days >= 7:
            pcod_score += 35.0
            pcod_criteria.append(f"Prolonged continuous bleeding for {max_bleeding_consecutive_days} consecutive days")

        if lh is not None and fsh is not None and fsh > 0:
            ratio = lh / fsh
            if ratio >= 2.0:
                pcod_score += 35.0
                pcod_criteria.append(f"Elevated LH:FSH ratio of {ratio:.2f}:1 (hallmark of anovulatory PCOS)")

        if has_elevated_temperature:
            pcod_score += 15.0
            pcod_criteria.append("Elevated basal body temperature / prolonged hyperthermic phase")

        androgenic_keywords = ["hirsutism", "facial hair", "acne", "hair loss", "hair thinning", "weight gain"]
        if contains_any_keyword(androgenic_keywords):
            pcod_score += 15.0
            pcod_criteria.append("Patient reported androgenic signs (acne, hair thinning, or facial hair)")

        # Check serum testosterone independently (not elif)
        if testosterone is not None and testosterone > 50.0:
            pcod_score += 15.0
            pcod_criteria.append(f"Elevated serum testosterone ({testosterone} ng/dL)")

        if pcod_score >= 40.0:
            results.append(cls._format_result("PCOD_PCOS", pcod_score, pcod_criteria))

        # -------------------------------------------------------------------
        # Rule 2: Hypothyroidism (Primary or Hashimoto's)
        # -------------------------------------------------------------------
        thyroid_score = 0.0
        thyroid_criteria: List[str] = []

        if tsh is not None and tsh > 4.5:
            thyroid_score += 50.0
            thyroid_criteria.append(f"Elevated TSH of {tsh:.2f} uIU/mL (above normal reference 0.4 - 4.5)")

        if free_t4 is not None and free_t4 < 0.8:
            thyroid_score += 25.0
            thyroid_criteria.append(f"Low Free T4 of {free_t4:.2f} ng/dL (below normal reference 0.8 - 1.8)")

        if fatigue_ge_3_days >= 7:
            thyroid_score += 25.0
            thyroid_criteria.append(f"Persistent severe fatigue on {fatigue_ge_3_days} tracked days")

        cold_sensitivity_days = days_at_least("ROT_THY_CHL", 2.0)
        hypo_keywords = [
            "cold intolerance",
            "feeling cold",
            "constantly chilled",
            "constipation",
            "constipated",
            "sluggish",
            "puffy face",
        ]
        if cold_sensitivity_days >= 2 or contains_any_keyword(hypo_keywords):
            thyroid_score += 25.0
            if cold_sensitivity_days >= 2:
                thyroid_criteria.append(
                    f"Reported characteristic hypothyroid symptoms (cold sensitivity on {cold_sensitivity_days} tracked days)"
                )
            else:
                thyroid_criteria.append("Reported characteristic hypothyroid symptoms (cold intolerance, constipation)")

        if thyroid_score >= 40.0:
            results.append(cls._format_result("THYROID_HYPO", thyroid_score, thyroid_criteria))

        # -------------------------------------------------------------------
        # Rule 4: Uterine Leiomyomas (Fibroids) - PALM-L
        # -------------------------------------------------------------------
        fibroid_score = 0.0
        fibroid_criteria: List[str] = []

        if max_bleeding_consecutive_days >= 7 and has_heavy_bleeding:
            fibroid_score += 40.0
            fibroid_criteria.append("Menorrhagia: Heavy flow lasting >=7 consecutive days")

        if has_clots:
            fibroid_score += 15.0
            fibroid_criteria.append("Frequent passage of blood clots during menstruation")

        fibroid_keywords = ["pelvic pressure", "bloating", "fullness", "frequent urination", "bladder pressure"]
        if contains_any_keyword(fibroid_keywords) or max_pelvic_pain >= 3:
            fibroid_score += 25.0
            fibroid_criteria.append("Pelvic heaviness, fullness, or urinary frequency")

        if hemoglobin is not None and hemoglobin < 12.0:
            fibroid_score += 20.0
            fibroid_criteria.append(f"Secondary anemia from heavy blood loss (Hemoglobin: {hemoglobin} g/dL)")

        if fibroid_score >= 40.0:
            results.append(cls._format_result("UTERINE_FIBROIDS", fibroid_score, fibroid_criteria))

        # -------------------------------------------------------------------
        # Rule 5: Functional Ovarian Cyst (Follicular / Corpus Luteum)
        # Require pelvic pain >= 2 on >= 2 days OR pelvic pain >= 2 + spotting/bloating
        # (never trigger on 1 isolated moderate pain day alone).
        # -------------------------------------------------------------------
        cyst_score = 0.0
        cyst_criteria: List[str] = []

        if pelvic_pain_days_ge_2 >= 2:
            cyst_score += 40.0
            cyst_criteria.append(
                f"Reported recurrent localized pelvic pain (severity up to {max_pelvic_pain}/4) "
                f"on {pelvic_pain_days_ge_2} tracked days"
            )
        elif max_pelvic_pain >= 2:
            cyst_score += 20.0
            cyst_criteria.append(f"Reported localized unilateral pelvic pain (severity: {max_pelvic_pain}/4)")

        if max_pelvic_pain >= 2:
            if has_spotting:
                cyst_score += 30.0
                cyst_criteria.append("Irregular intermenstrual spotting characteristic of anovulatory follicular cyst")

            cyst_keywords = ["sharp pain", "side pain", "ovary pain", "bloated abdomen", "bloating", "bloated"]
            if contains_any_keyword(cyst_keywords) or days_at_least("ROT_GAS_BLT", 2.0) >= 2:
                cyst_score += 20.0
                cyst_criteria.append("Noted unilateral pelvic discomfort, sharp lower abdominal pain, or bloating")

        if cyst_score >= 40.0:
            results.append(cls._format_result("FUNCTIONAL_OVARIAN_CYST", cyst_score, cyst_criteria))

        # -------------------------------------------------------------------
        # Rule 6: Iron Deficiency Anemia
        # -------------------------------------------------------------------
        anemia_score = 0.0
        anemia_criteria: List[str] = []

        if hemoglobin is not None and hemoglobin < 12.0:
            anemia_score += 45.0
            anemia_criteria.append(f"Low Hemoglobin of {hemoglobin} g/dL (normal >= 12.0)")

        if ferritin is not None and ferritin < 30.0:
            anemia_score += 35.0
            anemia_criteria.append(f"Depleted serum ferritin of {ferritin} ng/mL (depleted iron stores)")

        if fatigue_ge_3_days >= 7 and has_heavy_bleeding:
            anemia_score += 20.0
            anemia_criteria.append("Severe persistent fatigue paired with recurrent heavy menstrual bleeding")

        if anemia_score >= 40.0:
            results.append(cls._format_result("IRON_DEFICIENCY_ANEMIA", anemia_score, anemia_criteria))

        # -------------------------------------------------------------------
        # Rule 7: Premature Ovarian Insufficiency (POI)
        # Criteria: Age < 40 is an eligibility gate.
        # Requires: Documented amenorrhea >= 90 days OR confirmed postmenopausal FSH (>=25 mIU/mL).
        # -------------------------------------------------------------------
        if patient_age < 40:
            poi_score = 0.0
            poi_criteria: List[str] = []

            if amenorrhea_days >= 90 or canonical_stage in ("early_postmenopause", "late_postmenopause", "late_transition"):
                poi_score += 40.0
                poi_criteria.append(f"Prolonged amenorrhea ({amenorrhea_days or '>=90'} days) under age 40")

            if fsh is not None and fsh >= 25.0:
                poi_score += 45.0
                poi_criteria.append(f"Confirmed postmenopausal FSH ({fsh:.1f} mIU/mL >= 25.0)")

            if vasomotor_ge_3_days >= 7:
                poi_score += 15.0
                poi_criteria.append(f"Persistent severe vasomotor episodes on {vasomotor_ge_3_days} tracked days")

            if estradiol is not None and estradiol < 25.0:
                poi_score += 10.0
                poi_criteria.append(f"Hypoestrogenic state (Estradiol {estradiol} pg/mL < 25)")

            if poi_score >= 50.0:
                results.append(cls._format_result("POI_EARLY_MENOPAUSE", poi_score, poi_criteria))

        # -------------------------------------------------------------------
        # Rule 8: Osteopenia / Osteoporosis
        # -------------------------------------------------------------------
        osteo_score = 0.0
        osteo_criteria: List[str] = []

        if dexa_t_score is not None:
            if dexa_t_score <= -2.5:
                osteo_score += 80.0
                osteo_criteria.append(f"DEXA scan T-score of {dexa_t_score} indicates clinical Osteoporosis (<= -2.5)")
            elif dexa_t_score <= -1.0:
                osteo_score += 60.0
                osteo_criteria.append(f"DEXA scan T-score of {dexa_t_score} indicates Osteopenia (-1.0 to -2.5)")

        if vit_d3 is not None and vit_d3 < 20.0:
            osteo_score += 20.0
            osteo_criteria.append(f"Deficient Vitamin D3 ({vit_d3} ng/mL), accelerating bone mineral density loss")

        if osteo_score >= 40.0:
            results.append(cls._format_result("OSTEOPENIA_OSTEOPOROSIS", osteo_score, osteo_criteria))

        # -------------------------------------------------------------------
        # Rule 9: Genitourinary Syndrome of Menopause (GSM)
        # Uses structured rotating codes (ROT_URO_DRY, ROT_URO_URG, ROT_URO_PAIN) plus
        # domain-deduplicated word-boundary patterns with negation guards (never double-counts
        # "dryness"+"vaginal dryness", never matches "routine" for "uti" or "burning up").
        # -------------------------------------------------------------------
        gsm_score = 0.0
        gsm_criteria: List[str] = []
        gsm_domains: List[str] = []

        if days_at_least("ROT_URO_DRY", 2.0) >= 2 or contains_any_pattern([
            r"\b(?:vaginal|vulvar|intimate)\s+dryness\b",
        ]):
            gsm_domains.append("vaginal dryness")

        if days_at_least("ROT_URO_PAIN", 2.0) >= 2 or contains_any_pattern([
            r"\bpainful\s+(?:sex|intercourse|intimacy)\b",
            r"\bdyspareunia\b",
            r"\bpain\s+(?:with|during)\s+(?:sex|intercourse|intimacy)\b",
            r"\b(?:vaginal|vulvar|urinary)\s+burning\b",
            r"\bburning\s+(?:when\s+urinat\w*|on\s+urination|while\s+peeing|during\s+urination|in\s+(?:the\s+)?vagina)\b",
            r"\bdysuria\b",
        ]):
            gsm_domains.append("urogenital discomfort / dyspareunia")

        if days_at_least("ROT_URO_URG", 2.0) >= 2 or contains_any_pattern([
            r"\burinary\s+urgency\b",
            r"\burinary\s+tract\s+infection\b",
            r"\bbladder\s+infection\b",
            r"\butis?\b",
        ]):
            gsm_domains.append("urinary urgency / UTI symptoms")

        if len(gsm_domains) >= 2:
            gsm_score += 65.0
            gsm_criteria.append(f"Reported cardinal GSM symptoms: {', '.join(gsm_domains)}")
        elif len(gsm_domains) == 1:
            gsm_score += 40.0
            gsm_criteria.append(f"Reported urogenital symptom: {gsm_domains[0]}")

        if gsm_score >= 40.0:
            results.append(cls._format_result("GSM_ATROPHIC_VAGINITIS", gsm_score, gsm_criteria))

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
            cvd_score = 0.0
            cvd_criteria: List[str] = []

            if ldl is not None and ldl >= 130.0:
                cvd_score += 40.0
                cvd_criteria.append(f"Elevated LDL cholesterol of {ldl} mg/dL (atherogenic threshold >= 130)")
            if total_cholesterol is not None and total_cholesterol >= 200.0:
                cvd_score += 30.0
                cvd_criteria.append(f"Total cholesterol of {total_cholesterol} mg/dL (borderline-high threshold >= 200)")
            if triglycerides is not None and triglycerides >= 150.0:
                cvd_score += 25.0
                cvd_criteria.append(f"Elevated triglycerides of {triglycerides} mg/dL (>= 150)")
            if hdl is not None and hdl < 50.0:
                cvd_score += 25.0
                cvd_criteria.append(f"Low cardioprotective HDL of {hdl} mg/dL (< 50)")

            palpitation_days = days_at_least("ROT_CAR_PAL", 2.0)
            if palpitation_days >= 3:
                cvd_score += 20.0
                cvd_criteria.append(f"Recurrent heart palpitations reported on {palpitation_days} tracked days")
            if contains_any_keyword([
                "high blood pressure",
                "elevated blood pressure",
                "blood pressure is high",
                "exertional dyspnea",
                "shortness of breath on exertion",
            ]):
                cvd_score += 15.0
                cvd_criteria.append("Reported exertional dyspnea or elevated blood pressure")
            if is_postmenopausal_stage(canonical_stage):
                cvd_score += 15.0
                cvd_criteria.append("Postmenopausal estrogen withdrawal (established cardiovascular risk window)")

            if cvd_score >= 40.0:
                results.append(cls._format_result("CVD_DYSLIPIDEMIA", cvd_score, cvd_criteria))

        # -------------------------------------------------------------------
        # Rule 11: Metabolic Syndrome / Type 2 Diabetes Dysglycemia
        # -------------------------------------------------------------------
        has_dysglycemia_marker = (
            (hba1c is not None and hba1c >= 5.7)
            or (fasting_glucose is not None and fasting_glucose >= 100.0)
            or (triglycerides is not None and triglycerides >= 150.0)
        )

        if has_dysglycemia_marker:
            metabolic_score = 0.0
            metabolic_criteria: List[str] = []

            if hba1c is not None and hba1c >= 5.7:
                band = "diabetic" if hba1c >= 6.5 else "prediabetic"
                metabolic_score += 45.0
                metabolic_criteria.append(f"HbA1c of {hba1c}% in the {band} range (threshold >= 5.7%)")
            if fasting_glucose is not None and fasting_glucose >= 100.0:
                metabolic_score += 40.0
                metabolic_criteria.append(f"Impaired fasting glucose of {fasting_glucose} mg/dL (threshold >= 100)")
            if triglycerides is not None and triglycerides >= 150.0:
                metabolic_score += 15.0
                metabolic_criteria.append(f"Hypertriglyceridemia of {triglycerides} mg/dL (metabolic syndrome criterion >= 150)")

            if fatigue_ge_3_days >= 5:
                metabolic_score += 15.0
                metabolic_criteria.append(f"Chronic lethargy with severe fatigue on {fatigue_ge_3_days} tracked days")
            appetite_symptom_days = days_at_least("ROT_MET_APP", 3.0)
            if appetite_symptom_days >= 2 or contains_any_keyword([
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
            ]):
                metabolic_score += 15.0
                metabolic_criteria.append("Reported visceral weight gain, sugar cravings, or polyuria")

            if metabolic_score >= 40.0:
                results.append(cls._format_result("METABOLIC_SYNDROME_T2D", metabolic_score, metabolic_criteria))

        # -------------------------------------------------------------------
        # Rule 12: Adenomyosis (PALM-A)
        # -------------------------------------------------------------------
        if is_reproductive_or_transition_stage(canonical_stage) and max_pelvic_pain >= 2:
            adenomyosis_score = 30.0
            adenomyosis_criteria = [
                f"Moderate-to-severe pelvic pain / dysmenorrhea (up to {max_pelvic_pain}/4) "
                f"on {pelvic_pain_days_ge_2} logged cycle day(s)"
            ]

            if max_bleeding_consecutive_days >= 7 or heavy_bleeding_days >= 3:
                adenomyosis_score += 35.0
                adenomyosis_criteria.append(
                    f"Heavy or prolonged uterine bleeding ({heavy_bleeding_days} heavy day(s), "
                    f"longest run: {max_bleeding_consecutive_days} day(s))"
                )
            if has_clots:
                adenomyosis_score += 20.0
                adenomyosis_criteria.append("Passage of blood clots during menstruation")

            if adenomyosis_score >= 40.0:
                results.append(cls._format_result("ADENOMYOSIS", adenomyosis_score, adenomyosis_criteria))

        # -------------------------------------------------------------------
        # Rule 13: Endometriosis / Ovarian Endometrioma
        # -------------------------------------------------------------------
        endometriosis_score = 0.0
        endometriosis_criteria: List[str] = []

        if pelvic_pain_days_ge_2 >= 2:
            endometriosis_score += 35.0
            endometriosis_criteria.append(
                f"Recurrent pelvic pain on {pelvic_pain_days_ge_2} logged cycle days "
                f"(up to {max_pelvic_pain}/4), consistent with cyclical dysmenorrhea"
            )
        elif max_pelvic_pain >= 2:
            endometriosis_score += 20.0
            endometriosis_criteria.append(f"Reported pelvic pain (up to {max_pelvic_pain}/4)")

        if endometriosis_score > 0.0:
            if days_at_least("ROT_URO_PAIN", 3.0) >= 2 or contains_any_keyword([
                "dyspareunia",
                "painful sex",
                "pain during sex",
                "pain with intercourse",
                "pain during intercourse",
                "painful intimacy",
                "pain during intimacy",
                "dyschezia",
                "painful bowel movements",
            ]):
                endometriosis_score += 20.0
                endometriosis_criteria.append("Dyspareunia or discomfort during intimacy")
            if days_at_least("ROT_GAS_BLT", 3.0) >= 3 or contains_any_keyword(["bloating", "bloated"]):
                endometriosis_score += 15.0
                endometriosis_criteria.append("Cyclical abdominal bloating or pelvic fullness")
            if has_spotting:
                endometriosis_score += 15.0
                endometriosis_criteria.append("Intermenstrual spotting")
            if ca125 is not None and ca125 > 35.0:
                endometriosis_score += 20.0
                endometriosis_criteria.append(f"Mildly elevated CA-125 of {ca125} U/mL (> 35)")

            if endometriosis_score >= 40.0:
                results.append(cls._format_result("ENDOMETRIOSIS_ENDOMETRIOMA", endometriosis_score, endometriosis_criteria))

        # -------------------------------------------------------------------
        # Rule 14: Perimenopausal Affective Disorder / Depression
        # Each corroborating symptom divides by its OWN assessed day count (never >100%).
        # -------------------------------------------------------------------
        mood_mean = series_mean("PS_MD")
        mood_assessed_days = assessed_day_count("PS_MD")
        if mood_mean is not None and mood_mean >= 2.5 and mood_assessed_days >= 5:
            depression_score = 35.0
            depression_criteria = [
                f"Persistently low mood: mean mood intensity of {mood_mean:.1f}/4 "
                f"across {mood_assessed_days} assessed days"
            ]

            sleep_assessed = assessed_day_count("SL_SQ")
            if sleep_assessed > 0:
                sleep_disrupted_share = days_at_least("SL_SQ", 2.0) / sleep_assessed
                if sleep_disrupted_share >= 0.40:
                    depression_score += 20.0
                    depression_criteria.append(
                        f"Sleep disruption on {sleep_disrupted_share:.0%} of assessed days (>= 40%)"
                    )

            fatigue_assessed = assessed_day_count("PH_FT")
            if fatigue_assessed > 0:
                fatigue_share = days_at_least("PH_FT", 2.0) / fatigue_assessed
                if fatigue_share >= 0.40:
                    depression_score += 15.0
                    depression_criteria.append(
                        f"Fatigue or low energy on {fatigue_share:.0%} of assessed days (>= 40%)"
                    )

            if days_at_least("ROT_PS_IRR", 3.0) >= 2:
                depression_score += 10.0
                depression_criteria.append("Severe irritability reported on multiple tracked days")
            if contains_any_keyword([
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
            ]):
                depression_score += 15.0
                depression_criteria.append("Self-reported depressive symptoms (low mood, hopelessness, or tearfulness)")

            if depression_score >= 40.0:
                results.append(cls._format_result("PERIMENOPAUSAL_DEPRESSION", depression_score, depression_criteria))

        # -------------------------------------------------------------------
        # Rule 15: Obstructive Sleep Apnea (OSA)
        # -------------------------------------------------------------------
        sleep_mean = series_mean("SL_SQ")
        night_sweats_mean = series_mean("VM_NS")
        sleep_assessed_days = assessed_day_count("SL_SQ")
        sleep_study_confirms_osa = ahi is not None and ahi >= 5.0
        unrefreshing_sleep_without_night_sweats = (
            sleep_mean is not None
            and sleep_mean >= 2.5
            and sleep_assessed_days >= 5
            and night_sweats_mean is not None
            and night_sweats_mean < 1.5
        )

        if sleep_study_confirms_osa or unrefreshing_sleep_without_night_sweats:
            osa_score = 0.0
            osa_criteria: List[str] = []

            if unrefreshing_sleep_without_night_sweats:
                osa_score += 35.0
                osa_criteria.append(
                    f"Persistently disrupted sleep: mean intensity of {sleep_mean:.1f}/4 "
                    f"across {sleep_assessed_days} assessed night(s)"
                )
                osa_score += 15.0
                osa_criteria.append(
                    f"Sleep disruption not explained by night sweats (mean {night_sweats_mean:.1f}/4, below 1.5)"
                )
            fatigue_mean = series_mean("PH_FT")
            if fatigue_mean is not None and fatigue_mean >= 2.5:
                osa_score += 30.0
                osa_criteria.append(f"High daytime fatigue: mean intensity of {fatigue_mean:.1f}/4")
            if contains_any_pattern([
                r"\bsnor(?:e|es|ed|ing)\b",
                r"\bgasping\b",
                r"\bchoking\b",
                r"\bstopped\s+breathing\b",
                r"\bpause\s+in\s+breathing\b",
                r"\bmorning\s+headaches?\b",
                r"\bwitnessed\s+apnea\b",
            ]):
                osa_score += 20.0
                osa_criteria.append("Reported snoring, gasping, choking, or morning headaches")
            if sleep_study_confirms_osa:
                osa_score += 50.0
                osa_criteria.append(f"Sleep study apnea-hypopnea index of {ahi}/h (>= 5)")

            if osa_score >= 40.0:
                results.append(cls._format_result("OBSTRUCTIVE_SLEEP_APNEA", osa_score, osa_criteria))

        # Sort results descending by confidence score
        results.sort(key=lambda x: x["confidence_score"], reverse=True)
        return results

    @staticmethod
    def _parse_record_date(raw_date: Any) -> Optional[date]:
        """Parses a bleeding record date given as a date, datetime, or ISO string."""
        return parse_record_date(raw_date)

    @classmethod
    def _compute_max_bleeding_consecutive_days(cls, bleeding_records: List[Dict[str, Any]]) -> int:
        """Calculates the maximum consecutive bleeding days combining calendar streaks and duration_days.

        Returns max(consecutive_calendar_days, max_duration_days).
        When any dated bleeding records exist, deduplicates by record_date (keeping latest) and
        ignores undated records; only counts undated records if NO dated records exist.
        """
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

        # Undated fallback (only when NO dated records exist)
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
    def _format_result(cls, condition_code: str, score: float, criteria: List[str]) -> Dict[str, Any]:
        """Formats the differential result with catalog metadata."""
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
            "matching_criteria_met": criteria,
            "recommended_workup": workup,
        }
