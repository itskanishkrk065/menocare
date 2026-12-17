"""Deterministic Patient Overview Analytics & Summary Engine (metric_version=2.0.0).

Implements formal, non-LLM, reproducible calculations for:
1. Canonical question-code normalization across legacy (VM_HF..PH_FT), adaptive core
   (CORE_VM_HF..CORE_PH_FAT), and all 18 rotating symptoms (ROT_*), while explicitly
   surfacing any unknown question codes rather than silently discarding them.
2. Complete-day eligibility (all 6 ordinal 0-4 core symptoms explicitly recorded;
   CORE_BL_STAT is categorical bleeding status and excluded from the 0-24 burden sum).
3. Non-double-counting symptom ranking via avg_intensity_across_assessed_days, with
   separate reporting_frequency and avg_severity_when_reported.
4. Validated trend classification requiring minimum observation counts (>=3 in both
   periods) AND meaningful effect sizes (|delta_avg_intensity| >= 0.35 or
   |delta_freq_pct| >= 15.0%), distinguishing newly_reported vs previously_unassessed
   vs insufficient_data.
5. Mutually exclusive 4-group category burden distribution (Vasomotor, Sleep,
   Mood & Mind, Physical & Other).
6. Medication adherence distinguishing taken, confirmed_missed, and unrecorded.
7. Non-causal daily-life co-occurrence observations (gated on >=5 paired days).
8. Deterministic state-driven next actions.
"""

from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional, Set, Tuple

from backend.app.analytics.engine import DeterministicAnalyticsEngine

METRIC_VERSION = "2.0.0"

# Canonical 6 ordinal core symptoms (0-4 Likert) used for 0-24 daily symptom burden
CORE_CANONICAL_CODES: List[str] = [
    "VM_HF",
    "VM_NS",
    "SL_SQ",
    "PS_MD",
    "PS_AX",
    "PH_FT",
]

# Map legacy, adaptive core, and rotating codes to canonical symptom definitions
SYMPTOM_CATALOG: Dict[str, Dict[str, str]] = {
    # 6 Core Symptoms
    "VM_HF": {"name": "Hot Flashes", "group": "Vasomotor", "domain": "vasomotor"},
    "VM_NS": {"name": "Night Sweats", "group": "Vasomotor", "domain": "vasomotor"},
    "SL_SQ": {"name": "Sleep Disruption", "group": "Sleep", "domain": "sleep"},
    "PS_MD": {"name": "Mood Changes", "group": "Mood & Mind", "domain": "psychological"},
    "PS_AX": {"name": "Anxiety & Tension", "group": "Mood & Mind", "domain": "psychological"},
    "PH_FT": {"name": "Fatigue & Low Energy", "group": "Physical & Other", "domain": "somatic"},
    # All 18 Rotating Symptoms
    "ROT_COG_FOG": {"name": "Brain Fog", "group": "Mood & Mind", "domain": "neurocognitive"},
    "ROT_COG_MEM": {"name": "Memory Lapses", "group": "Mood & Mind", "domain": "neurocognitive"},
    "ROT_PS_IRR": {"name": "Irritability", "group": "Mood & Mind", "domain": "psychological"},
    "ROT_PS_CONF": {"name": "Emotional Overwhelm", "group": "Mood & Mind", "domain": "psychological"},
    "ROT_SL_EMA": {"name": "Early Awakening", "group": "Sleep", "domain": "sleep"},
    "ROT_VAS_DIZ": {"name": "Dizziness & Lightheadedness", "group": "Vasomotor", "domain": "vasomotor"},
    "ROT_MSK_JNT": {"name": "Joint Discomfort", "group": "Physical & Other", "domain": "musculoskeletal"},
    "ROT_MSK_BCK": {"name": "Back & Pelvic Ache", "group": "Physical & Other", "domain": "musculoskeletal"},
    "ROT_URO_DRY": {"name": "Vaginal Dryness", "group": "Physical & Other", "domain": "urogenital"},
    "ROT_URO_URG": {"name": "Urinary Urgency", "group": "Physical & Other", "domain": "urogenital"},
    "ROT_URO_PAIN": {"name": "Pelvic or Urogenital Discomfort", "group": "Physical & Other", "domain": "urogenital"},
    "ROT_CAR_PAL": {"name": "Heart Palpitations", "group": "Physical & Other", "domain": "cardiac"},
    "ROT_SKN_DRY": {"name": "Skin Changes", "group": "Physical & Other", "domain": "dermatological"},
    "ROT_GAS_BLT": {"name": "Abdominal Bloating", "group": "Physical & Other", "domain": "gastrointestinal"},
    "ROT_SEX_LIB": {"name": "Libido & Intimacy Changes", "group": "Physical & Other", "domain": "sexual_health"},
    "ROT_NEU_HA": {"name": "Headaches & Migraines", "group": "Physical & Other", "domain": "neurological"},
    "ROT_THY_CHL": {"name": "Cold Sensitivity", "group": "Physical & Other", "domain": "metabolic"},
    "ROT_MET_APP": {"name": "Appetite & Cravings", "group": "Physical & Other", "domain": "metabolic"},
}

CODE_ALIASES: Dict[str, str] = {
    "CORE_VM_HF": "VM_HF",
    "CORE_VM_NS": "VM_NS",
    "CORE_SL_DIS": "SL_SQ",
    "CORE_PS_MOOD": "PS_MD",
    "CORE_PS_ANX": "PS_AX",
    "CORE_PH_FAT": "PH_FT",
    # Historical/legacy aliases seen in seed data and older clients
    "SO_FT": "PH_FT",
    "MD_AN": "PS_AX",
    "MD_MS": "PS_MD",
    "SL_IN": "SL_SQ",
    "SL_NW": "ROT_SL_EMA",
    "SO_JA": "ROT_MSK_JNT",
    "CG_BF": "ROT_COG_FOG",
    "UG_VD": "ROT_URO_DRY",
}

NON_SYMPTOM_CORE_CODES: Set[str] = {
    "CORE_BL_STAT",
    "ADAPT_VM_TRIG",
    "ADAPT_SL_LAT",
    "ADAPT_BL_FLOW",
    "ADAPT_CAR_CHEST",
    "ADAPT_URO_TREAT",
}

DISTRIBUTION_GROUPS: List[str] = [
    "Vasomotor",
    "Sleep",
    "Mood & Mind",
    "Physical & Other",
]


def normalize_question_code(raw_code: str) -> Tuple[Optional[str], bool]:
    """Maps a stored question_code to its canonical symptom code.

    Returns:
        (canonical_code, is_known_code)
        If raw_code is a non-symptom metadata/adaptive text code or MRS baseline code,
        returns (None, True).
        If raw_code is completely unknown, returns (None, False) so callers can surface it.
    """
    if not raw_code or not isinstance(raw_code, str):
        return None, False
    if raw_code in SYMPTOM_CATALOG:
        return raw_code, True
    if raw_code in CODE_ALIASES:
        return CODE_ALIASES[raw_code], True
    upper = raw_code.upper()
    if raw_code in NON_SYMPTOM_CORE_CODES or upper.startswith("ADAPT_") or upper.startswith("MRS_"):
        return None, True
    return None, False


def _severity_label(score: float) -> str:
    if score >= 3.25:
        return "Severe"
    if score >= 2.25:
        return "Moderate–Severe"
    if score >= 1.25:
        return "Moderate"
    if score > 0.0:
        return "Mild"
    return "None"


def _burden_tier(score_0_24: float) -> str:
    if score_0_24 < 4.0:
        return "Minimal"
    if score_0_24 < 9.0:
        return "Mild"
    if score_0_24 < 15.0:
        return "Moderate"
    return "High"


def _compute_window_symptom_stats(
    day_records: Dict[date, Dict[str, int]],
    code: str,
) -> Dict[str, Any]:
    """Computes exact, non-double-counted symptom metrics over assessed days only."""
    assessed_vals: List[int] = []
    for d in sorted(day_records.keys()):
        if code in day_records[d]:
            assessed_vals.append(day_records[d][code])

    assessed_days = len(assessed_vals)
    if assessed_days == 0:
        return {
            "assessed_days": 0,
            "reported_days": 0,
            "reporting_frequency_pct": 0.0,
            "avg_severity_when_reported": 0.0,
            "avg_intensity_across_assessed": 0.0,
            "total_intensity_points": 0,
            "values": [],
        }

    positive_vals = [v for v in assessed_vals if v > 0]
    reported_days = len(positive_vals)
    total_points = sum(assessed_vals)

    return {
        "assessed_days": assessed_days,
        "reported_days": reported_days,
        "reporting_frequency_pct": round((reported_days / assessed_days) * 100.0, 1),
        "avg_severity_when_reported": round(sum(positive_vals) / reported_days, 2) if reported_days > 0 else 0.0,
        "avg_intensity_across_assessed": round(total_points / assessed_days, 2),
        "raw_avg_intensity_across_assessed": total_points / assessed_days,
        "total_intensity_points": total_points,
        "values": assessed_vals,
    }


def _classify_symptom_trend(
    curr_stats: Dict[str, Any],
    prev_stats: Dict[str, Any],
    curr_start: date,
    curr_end: date,
    prev_start: date,
    prev_end: date,
) -> Dict[str, Any]:
    """Applies validated trend classification rules (min obs + effect size)."""
    curr_n = curr_stats["assessed_days"]
    prev_n = prev_stats["assessed_days"]
    curr_rep = curr_stats["reported_days"]
    prev_rep = prev_stats["reported_days"]

    raw_curr = curr_stats.get("raw_avg_intensity_across_assessed", curr_stats["avg_intensity_across_assessed"])
    raw_prev = prev_stats.get("raw_avg_intensity_across_assessed", prev_stats["avg_intensity_across_assessed"])
    raw_delta_avg = raw_curr - raw_prev
    delta_avg = round(raw_delta_avg, 2)
    delta_freq = round(
        curr_stats["reporting_frequency_pct"] - prev_stats["reporting_frequency_pct"], 1
    )

    mk = (
        DeterministicAnalyticsEngine.mann_kendall_trend_test(curr_stats["values"])
        if curr_n >= 4
        else {"trend": "insufficient_data", "p_value": 1.0}
    )

    # 1. Insufficient current data
    if curr_n < 3:
        direction = "insufficient_data"
        reason = f"Only {curr_n} assessed day(s) in the current period (minimum 3 required)."
    # 2. Previously unassessed (e.g., rotating symptom not asked in prior window)
    elif prev_n == 0:
        if curr_rep >= 1:
            direction = "previously_unassessed"
            reason = f"Not assessed during {prev_start} to {prev_end}; recorded on {curr_rep} of {curr_n} assessed days in current period."
        else:
            direction = "insufficient_data"
            reason = f"Not assessed during {prev_start} to {prev_end}; absent in {curr_n} assessed days."
    # 3. Insufficient prior data
    elif prev_n < 3:
        direction = "insufficient_data"
        reason = f"Only {prev_n} assessed day(s) in the prior period (minimum 3 required)."
    # 4. Newly reported (genuinely assessed & absent in prior period, recurring now)
    elif prev_rep == 0 and curr_rep >= 2:
        direction = "newly_reported"
        reason = f"Absent across {prev_n} assessed days in prior period; reported on {curr_rep} of {curr_n} assessed days in current period."
    # 5. Meaningful worsening or improving (unified 0.3 threshold on unrounded values)
    elif raw_delta_avg >= 0.3 or delta_freq >= 15.0:
        direction = "worsening"
        reason = f"Average intensity shifted {delta_avg:+.2f} and frequency {delta_freq:+.1f} percentage points ({curr_n} vs {prev_n} assessed days)."
    elif raw_delta_avg <= -0.3 or delta_freq <= -15.0:
        direction = "improving"
        reason = f"Average intensity shifted {delta_avg:+.2f} and frequency {delta_freq:+.1f} percentage points ({curr_n} vs {prev_n} assessed days)."
    # 6. Stable
    else:
        direction = "stable"
        reason = f"Within stability thresholds (intensity {delta_avg:+.2f}, frequency {delta_freq:+.1f} pp across {curr_n} vs {prev_n} assessed days)."

    return {
        "direction": direction,
        "delta_avg_intensity": delta_avg,
        "delta_frequency_pct": delta_freq,
        "mann_kendall_p": mk.get("p_value", 1.0),
        "current_obs_count": curr_n,
        "previous_obs_count": prev_n,
        "current_period": f"{curr_start} to {curr_end}",
        "previous_period": f"{prev_start} to {prev_end}",
        "classification_reason": reason,
    }


def _compute_daily_burden_series(
    day_records: Dict[date, Dict[str, int]],
) -> Tuple[List[float], int, int]:
    """Computes 0-24 daily symptom burden strictly on complete days (all 6 core items present)."""
    complete_scores: List[float] = []
    incomplete_count = 0
    for d in sorted(day_records.keys()):
        rec = day_records[d]
        if all(c in rec for c in CORE_CANONICAL_CODES):
            complete_scores.append(float(sum(rec[c] for c in CORE_CANONICAL_CODES)))
        else:
            incomplete_count += 1
    return complete_scores, len(complete_scores), incomplete_count


def _expected_doses_for_medication(med: Any, curr_start: date, curr_end: date) -> int:
    """Computes expected doses for an active medication in [curr_start, curr_end], respecting frequency."""
    created = getattr(med, "created_at", None)
    if created is not None:
        m_start_raw = created.date() if hasattr(created, "date") else created
        m_start = max(curr_start, m_start_raw)
    else:
        m_start = curr_start
    if m_start > curr_end:
        return 0

    active_days = (curr_end - m_start).days + 1
    freq = str(getattr(med, "frequency", "daily") or "daily").strip().lower()
    if "biweekly" in freq or "bi-weekly" in freq or "every 2 weeks" in freq or "fortnight" in freq:
        return max(1, round(active_days / 14.0))
    if "weekly" in freq:
        if "twice" in freq or "2x" in freq:
            return max(1, round((active_days * 2.0) / 7.0))
        return max(1, round(active_days / 7.0))
    return active_days


def _is_upcoming_appointment(appt: Any, ref_date: date) -> bool:
    """True only when an appointment is active (not cancelled/completed) and on or after ref_date."""
    appt_status = str(getattr(appt, "status", "pending") or "pending").strip().lower()
    if appt_status in ("cancelled", "canceled", "completed"):
        return False
    req_date = getattr(appt, "requested_date", None)
    if req_date is None:
        return False
    if isinstance(req_date, datetime):
        req_date = req_date.date()
    elif isinstance(req_date, str):
        try:
            req_date = date.fromisoformat(req_date[:10])
        except ValueError:
            return False
    return req_date >= ref_date


def build_patient_overview_payload(
    *,
    local_today: date,
    days: int,
    timezone_label: str,
    assessments: List[Any],
    medications: List[Any],
    med_logs: List[Any],
    lab_reports: List[Any],
    alerts: List[Any],
    appointments: List[Any],
    all_time_eligibility: Optional[Dict[str, Any]] = None,
    bleeding_records: Optional[List[Dict[str, Any]]] = None,
    straw_stage: Optional[str] = None,
    patient_age: Optional[int] = None,
    surgical_history: Optional[Dict[str, Any]] = None,
    all_time_daily_records: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Builds the deterministic, unified Patient Overview payload (v2.0.0 / engine v3.0.0).

    Separates:
    - `canonical_symptom_score` & `overall_summary`: ONE fixed trailing 30-day calendar-time
      EWMA symptom score (half-life 10d) that NEVER changes when toggling 7d/30d/60d/90d history.
    - `period` / `history_window_summary` / `burden_series` / `time_series` / `symptom_ranking`:
      Strictly scoped to the selected `days` (7, 30, 60, or 90) history view.
    - `cycle_prediction`: Deterministic menopause-aware Next Predicted Period estimate.
    """
    from backend.app.analytics.canonical_score import (
        ENGINE_VERSION,
        classify_continuity,
        compute_canonical_symptom_score,
        detect_reporting_bias,
        detect_straight_lining,
    )
    from backend.app.analytics.cycle_predictor import predict_next_period

    curr_start = local_today - timedelta(days=days - 1)
    curr_end = local_today
    prev_end = curr_start - timedelta(days=1)
    prev_start = prev_end - timedelta(days=days - 1)

    curr_days_map: Dict[date, Dict[str, int]] = {}
    prev_days_map: Dict[date, Dict[str, int]] = {}
    unknown_codes: Set[str] = set()
    observed_codes: Set[str] = set(CORE_CANONICAL_CODES)

    # Also build canonical daily record rows from `assessments` (used if `all_time_daily_records` not provided)
    derived_daily_records: List[Dict[str, Any]] = []

    for idx_a, a in enumerate(assessments):
        adate = a.assessment_date
        aid = getattr(a, "id", None) or f"__assess_{idx_a}"
        comp_at = getattr(a, "completed_at", None)
        if adate <= local_today:
            for r in a.responses:
                canon_all, is_known_all = normalize_question_code(r.question_code)
                if is_known_all and canon_all is not None and r.intensity is not None:
                    derived_daily_records.append({
                        "date": str(adate),
                        "question_code": canon_all,
                        "intensity": max(0, min(4, int(r.intensity))),
                        "assessment_id": aid,
                        "completed_at": comp_at,
                    })

        if adate < prev_start or adate > curr_end:
            continue
        target_map = curr_days_map if adate >= curr_start else prev_days_map
        # Overwrite with canonical latest assessment for this calendar date (never merge stale partial rows)
        day_dict: Dict[str, int] = {}
        for r in a.responses:
            canon, is_known = normalize_question_code(r.question_code)
            if not is_known:
                unknown_codes.add(r.question_code)
                continue
            if canon is None:
                continue
            if r.intensity is None:
                continue
            val = max(0, min(4, int(r.intensity)))
            day_dict[canon] = val
            observed_codes.add(canon)
        # Never insert empty dict (e.g. MRS-only or metadata-only assessment) as an incomplete daily check-in
        if day_dict:
            target_map[adate] = day_dict

    canonical_source_records = (
        all_time_daily_records if all_time_daily_records is not None else derived_daily_records
    )
    lifetime_valid_hint = (
        all_time_eligibility.get("gate_count_observation_days")
        if isinstance(all_time_eligibility, dict) and all_time_eligibility.get("gate_count_observation_days") is not None
        else (
            all_time_eligibility.get("valid_observation_days")
            if isinstance(all_time_eligibility, dict)
            else None
        )
    )

    canonical_score = compute_canonical_symptom_score(
        canonical_source_records,
        today=local_today,
        lifetime_complete_days=lifetime_valid_hint,
    )
    continuity = classify_continuity(
        canonical_source_records,
        today=local_today,
        lifetime_complete_days=lifetime_valid_hint,
    )
    bias_info = detect_reporting_bias(canonical_source_records, today=local_today)
    straight_line_info = detect_straight_lining(canonical_source_records, today=local_today)

    # 1. History-window complete-day burden series (strictly scoped to selected `days`)
    curr_burdens, curr_complete_days, curr_incomplete_days = _compute_daily_burden_series(curr_days_map)
    prev_burdens, prev_complete_days, prev_incomplete_days = _compute_daily_burden_series(prev_days_map)

    burden_series: List[Dict[str, Any]] = []
    raw_burden_for_sma: List[Dict[str, Any]] = []
    latest_recorded_date: Optional[date] = max(curr_days_map.keys()) if curr_days_map else None
    latest_complete_date: Optional[date] = None

    for offset in range(days):
        d = curr_start + timedelta(days=offset)
        rec = curr_days_map.get(d)
        if rec is not None and all(c in rec for c in CORE_CANONICAL_CODES):
            b_val = float(sum(rec[c] for c in CORE_CANONICAL_CODES))
            day_status = "complete"
            latest_complete_date = d
            raw_burden_for_sma.append({"date": str(d), "intensity": b_val})
        elif rec is not None:
            b_val = None
            day_status = "incomplete"
        else:
            b_val = None
            day_status = "missing"
        burden_series.append({"date": str(d), "burden": b_val, "sma_7": None, "status": day_status})

    if raw_burden_for_sma:
        b_smoothed = DeterministicAnalyticsEngine.compute_moving_averages(raw_burden_for_sma)
        b_sma_map = {pt["date"]: pt["sma_7"] for pt in b_smoothed}
        for pt in burden_series:
            if pt["date"] in b_sma_map:
                pt["sma_7"] = b_sma_map[pt["date"]]

    curr_logged_days = len(curr_days_map)
    prev_logged_days = len(prev_days_map)
    adherence_pct = round((curr_logged_days / days) * 100.0, 1)

    window_avg_burden: Optional[float] = (
        round(sum(curr_burdens) / curr_complete_days, 1) if curr_complete_days > 0 else None
    )
    window_prev_avg_burden: Optional[float] = (
        round(sum(prev_burdens) / prev_complete_days, 1) if prev_complete_days > 0 else None
    )

    # Single Canonical Symptom Score drives overall_summary — invariant across 7d / 30d / 60d / 90d!
    avg_burden = canonical_score["score"]
    prev_avg_burden = canonical_score["prior_30d_score"]
    burden_delta = canonical_score["delta_vs_prior_30d"]
    overall_direction = canonical_score["direction"]

    if canonical_score["status"] != "ok":
        headline = canonical_score["headline"]
        detail = canonical_score["message"]
    elif overall_direction == "improving":
        headline = "Your overall symptom score has improved compared with the prior 30 days."
        detail = (
            f"Current symptom score is {avg_burden}/24 ({canonical_score['tier']}), "
            f"down {abs(burden_delta or 0.0)} points across {canonical_score['complete_days_30d']} complete check-in day(s)."
        )
    elif overall_direction == "worsening":
        headline = "Your overall symptom score has risen compared with the prior 30 days."
        detail = (
            f"Current symptom score is {avg_burden}/24 ({canonical_score['tier']}), "
            f"up {abs(burden_delta or 0.0)} points across {canonical_score['complete_days_30d']} complete check-in day(s)."
        )
    elif overall_direction == "stable":
        headline = "Your overall symptom score has remained steady."
        detail = (
            f"Current symptom score is {avg_burden}/24 ({canonical_score['tier']}) "
            f"across {canonical_score['complete_days_30d']} complete check-in day(s)."
        )
    else:
        headline = f"Your current symptom score is {avg_burden}/24 ({canonical_score['tier']})."
        detail = (
            f"Calculated from {canonical_score['complete_days_30d']} complete check-in day(s) in the trailing 30-day window. "
            "Log at least 3 complete days in both 30-day windows to unlock a baseline comparison."
        )

    # Next Predicted Period (always computed deterministically when bleeding/profile context is available)
    surg = surgical_history if isinstance(surgical_history, dict) else {}
    amenorrhea_days = int(surg.get("amenorrhea_days") or 0)
    cycle_prediction = predict_next_period(
        bleeding_records=bleeding_records or [],
        straw_stage=straw_stage,
        patient_age=patient_age,
        surgical_history=surgical_history,
        active_medications=medications,
        amenorrhea_days=amenorrhea_days,
        today=local_today,
    )

    # 2. Per-symptom stats, ranking (no double counting), and trend classification
    symptom_ranking: List[Dict[str, Any]] = []
    trend_buckets: Dict[str, List[Dict[str, Any]]] = {
        "improving": [],
        "worsening": [],
        "stable": [],
        "newly_reported": [],
        "previously_unassessed": [],
        "insufficient_data": [],
    }
    time_series: Dict[str, List[Dict[str, Any]]] = {}

    for code in sorted(observed_codes):
        meta = SYMPTOM_CATALOG[code]
        curr_s = _compute_window_symptom_stats(curr_days_map, code)
        prev_s = _compute_window_symptom_stats(prev_days_map, code)

        # Skip rotating symptoms that were never assessed in current period
        if code not in CORE_CANONICAL_CODES and curr_s["assessed_days"] == 0:
            continue

        trend_info = _classify_symptom_trend(
            curr_s, prev_s, curr_start, curr_end, prev_start, prev_end
        )

        # Build time series preserving missing-data gaps (intensity=None when unlogged/unassessed)
        series_points: List[Dict[str, Any]] = []
        raw_series_for_sma: List[Dict[str, Any]] = []
        for offset in range(days):
            d = curr_start + timedelta(days=offset)
            val = curr_days_map.get(d, {}).get(code, None)
            if val is not None:
                raw_series_for_sma.append({"date": str(d), "intensity": val})
            series_points.append({"date": str(d), "intensity": val, "sma_7": None})

        if raw_series_for_sma:
            smoothed = DeterministicAnalyticsEngine.compute_moving_averages(raw_series_for_sma)
            sma_map = {pt["date"]: pt["sma_7"] for pt in smoothed}
            for pt in series_points:
                if pt["date"] in sma_map:
                    pt["sma_7"] = sma_map[pt["date"]]
        time_series[code] = series_points

        row = {
            "code": code,
            "name": meta["name"],
            "group": meta["group"],
            "domain": meta["domain"],
            "assessed_days": curr_s["assessed_days"],
            "reported_days": curr_s["reported_days"],
            "reporting_frequency_pct": curr_s["reporting_frequency_pct"],
            "avg_severity_when_reported": curr_s["avg_severity_when_reported"],
            "avg_intensity_across_assessed": curr_s["avg_intensity_across_assessed"],
            "severity_label": _severity_label(curr_s["avg_severity_when_reported"]) if curr_s["reported_days"] > 0 else "None",
            "prev_avg_intensity_across_assessed": prev_s["avg_intensity_across_assessed"] if prev_s["assessed_days"] > 0 else None,
            "prev_reporting_frequency_pct": prev_s["reporting_frequency_pct"] if prev_s["assessed_days"] > 0 else None,
            "direction": trend_info["direction"],
            "delta_avg_intensity": trend_info["delta_avg_intensity"],
            "delta_frequency_pct": trend_info["delta_frequency_pct"],
            "current_obs_count": trend_info["current_obs_count"],
            "previous_obs_count": trend_info["previous_obs_count"],
            "current_period": trend_info["current_period"],
            "previous_period": trend_info["previous_period"],
            "classification_reason": trend_info["classification_reason"],
            "total_intensity_points": curr_s["total_intensity_points"],
        }
        symptom_ranking.append(row)

        bucket_key = trend_info["direction"]
        if bucket_key in trend_buckets:
            trend_buckets[bucket_key].append({
                "code": code,
                "name": meta["name"],
                "direction": bucket_key,
                "delta_avg_intensity": trend_info["delta_avg_intensity"],
                "delta_frequency_pct": trend_info["delta_frequency_pct"],
                "current_obs_count": trend_info["current_obs_count"],
                "previous_obs_count": trend_info["previous_obs_count"],
                "current_period": trend_info["current_period"],
                "previous_period": trend_info["previous_period"],
                "summary_text": _format_trend_sentence(meta["name"], row, days),
            })

    # Rank by avg_intensity_across_assessed (no double-counting frequency)
    symptom_ranking.sort(
        key=lambda x: (x["avg_intensity_across_assessed"], x["reporting_frequency_pct"]),
        reverse=True,
    )

    # 3. Headline Indicators
    assessed_positive = [s for s in symptom_ranking if s["reported_days"] > 0]
    most_frequent = None
    if assessed_positive:
        top_freq = max(
            assessed_positive,
            key=lambda x: (x["reporting_frequency_pct"], x["avg_severity_when_reported"]),
        )
        most_frequent = {
            "code": top_freq["code"],
            "name": top_freq["name"],
            "reported_days": top_freq["reported_days"],
            "assessed_days": top_freq["assessed_days"],
            "frequency_pct": top_freq["reporting_frequency_pct"],
        }

    sleep_row = next((s for s in symptom_ranking if s["code"] == "SL_SQ"), None)
    sleep_indicator = {
        "assessed_days": sleep_row["assessed_days"] if sleep_row else 0,
        "reported_days": sleep_row["reported_days"] if sleep_row else 0,
        "frequency_pct": sleep_row["reporting_frequency_pct"] if sleep_row else 0.0,
        "avg_severity_when_reported": sleep_row["avg_severity_when_reported"] if sleep_row else 0.0,
        "avg_intensity_across_assessed": sleep_row["avg_intensity_across_assessed"] if sleep_row else 0.0,
        "severity_label": sleep_row["severity_label"] if sleep_row else "Not recorded",
    }

    # 4. Distribution across 4 mutually exclusive groups
    group_totals: Dict[str, int] = {g: 0 for g in DISTRIBUTION_GROUPS}
    for s in symptom_ranking:
        grp = s["group"]
        if grp in group_totals:
            group_totals[grp] += s["total_intensity_points"]
    total_burden_points = sum(group_totals.values())
    distribution = [
        {
            "group": grp,
            "burden_points": pts,
            "total_burden_points": total_burden_points,
            "share_pct": round((pts / total_burden_points) * 100.0, 1) if total_burden_points > 0 else 0.0,
        }
        for grp, pts in group_totals.items()
    ]

    # 5. Daily-life patterns: Sleep, Mood, Energy, Medication Adherence, Co-occurrence
    mood_row = next((s for s in symptom_ranking if s["code"] == "PS_MD"), None)
    energy_row = next((s for s in symptom_ranking if s["code"] == "PH_FT"), None)

    active_meds = [m for m in medications if getattr(m, "is_active", True)]
    active_med_ids = {
        str(getattr(m, "id"))
        for m in active_meds
        if getattr(m, "id", None) is not None
    }
    taken_count = 0
    confirmed_missed_count = 0
    expected_doses = 0
    taken_today_count = 0

    for m in active_meds:
        expected_doses += _expected_doses_for_medication(m, curr_start, curr_end)

    # Deduplicate medication logs by (medication_id, log_date) so duplicate toggles never exceed 100%,
    # and ignore logs belonging to inactive medications.
    dedup_med_logs: Dict[Tuple[str, date], bool] = {}
    if active_meds:
        for idx, log in enumerate(med_logs):
            ldate = log.log_date
            if not (curr_start <= ldate <= curr_end):
                continue
            med_id = getattr(log, "medication_id", None)
            if med_id is not None and active_med_ids and str(med_id) not in active_med_ids:
                continue
            med_key = (str(med_id) if med_id is not None else f"__anon_{idx}", ldate)
            dedup_med_logs[med_key] = bool(log.taken)
    for (_, ldate), was_taken in dedup_med_logs.items():
        if was_taken:
            taken_count += 1
            if ldate == local_today:
                taken_today_count += 1
        else:
            confirmed_missed_count += 1
    unrecorded_count = max(0, expected_doses - taken_count - confirmed_missed_count)
    med_adherence_pct = (
        round(min(100.0, (taken_count / expected_doses) * 100.0), 1)
        if expected_doses > 0
        else None
    )

    # Non-causal co-occurrence check (Night Sweats + Sleep Disruption, gated on >=5 paired days)
    co_occurrences: List[Dict[str, Any]] = []
    paired_ns_sl = [
        (rec["VM_NS"], rec["SL_SQ"])
        for rec in curr_days_map.values()
        if "VM_NS" in rec and "SL_SQ" in rec
    ]
    if len(paired_ns_sl) >= 5:
        ns_positive_days = [sl for ns, sl in paired_ns_sl if ns > 0]
        ns_zero_days = [sl for ns, sl in paired_ns_sl if ns == 0]
        if len(ns_positive_days) >= 3 and len(ns_zero_days) >= 2:
            avg_sl_with_ns = round(sum(ns_positive_days) / len(ns_positive_days), 2)
            avg_sl_no_ns = round(sum(ns_zero_days) / len(ns_zero_days), 2)
            if avg_sl_with_ns - avg_sl_no_ns >= 0.5:
                co_occurrences.append({
                    "title": "Night Sweats & Sleep Co-Occurrence",
                    "observation": (
                        f"You reported higher sleep disruption (avg {avg_sl_with_ns}/4) on {len(ns_positive_days)} "
                        f"days when night sweats were also recorded, compared with {avg_sl_no_ns}/4 on {len(ns_zero_days)} "
                        f"days without night sweats."
                    ),
                    "paired_days": len(paired_ns_sl),
                    "disclaimer": "Observed pattern in your logs — not proof of medical causation.",
                })

    # 6. State-driven Next Actions
    checked_in_today = local_today in curr_days_map
    next_actions: List[Dict[str, Any]] = []
    if not checked_in_today:
        next_actions.append({
            "id": "complete_checkin",
            "title": "Complete Today's Check-In",
            "description": "You haven't logged today's symptoms yet. A <90s check-in keeps your trend accurate.",
            "action_label": "Start Check-In",
            "target": "checkin",
            "priority": "high",
        })
    if trend_buckets["worsening"]:
        top_w = trend_buckets["worsening"][0]
        next_actions.append({
            "id": "review_worsening",
            "title": f"Review {top_w['name']} Trend",
            "description": top_w["summary_text"],
            "action_label": "Inspect Trend",
            "target": f"trend:{top_w['code']}",
            "priority": "medium",
        })
    if active_meds and taken_today_count < len(active_meds):
        remaining = len(active_meds) - taken_today_count
        next_actions.append({
            "id": "log_medications",
            "title": "Record Today's Medications",
            "description": f"{remaining} of {len(active_meds)} active medication(s) remain unrecorded today.",
            "action_label": "Log Medications",
            "target": "medications",
            "priority": "medium",
        })
    pending_labs = [r for r in lab_reports if getattr(r, "status", "") == "pending_verification"]
    if pending_labs:
        next_actions.append({
            "id": "verify_labs",
            "title": "Review Pending Lab Results",
            "description": f"You have {len(pending_labs)} uploaded lab report(s) awaiting your verification.",
            "action_label": "Review Labs",
            "target": "labs",
            "priority": "medium",
        })
    upcoming_appointments = [a for a in appointments if _is_upcoming_appointment(a, local_today)]
    if upcoming_appointments:
        next_actions.append({
            "id": "prepare_visit",
            "title": "Prepare for Upcoming Visit",
            "description": "Review your clinician summary report ahead of your scheduled consultation.",
            "action_label": "Preview Report",
            "target": "report",
            "priority": "low",
        })
    unack_alerts = [a for a in alerts if not getattr(a, "is_acknowledged_by_patient", True)]
    if unack_alerts:
        next_actions.append({
            "id": "message_doctor",
            "title": "Message Your Care Team",
            "description": f"You have {len(unack_alerts)} active clinical notice(s) you may want to discuss with your doctor.",
            "action_label": "Message Doctor",
            "target": "chat",
            "priority": "high",
        })

    payload: Dict[str, Any] = {
        "metric_version": METRIC_VERSION,
        "engine_version": ENGINE_VERSION,
        "timezone": timezone_label,
        "period": {
            "days": days,
            "start_date": str(curr_start),
            "end_date": str(curr_end),
            "latest_recorded_date": str(latest_recorded_date) if latest_recorded_date else None,
            "latest_complete_date": str(latest_complete_date) if latest_complete_date else None,
            "prev_start_date": str(prev_start),
            "prev_end_date": str(prev_end),
            "logged_days": curr_logged_days,
            "complete_days": curr_complete_days,
            "incomplete_days": curr_incomplete_days,
            "prev_logged_days": prev_logged_days,
            "prev_complete_days": prev_complete_days,
            "adherence_pct": adherence_pct,
        },
        "canonical_symptom_score": canonical_score,
        "continuity": continuity,
        "cycle_prediction": cycle_prediction,
        "history_window_summary": {
            "window_days": days,
            "window_avg_burden": window_avg_burden,
            "prev_window_avg_burden": window_prev_avg_burden,
            "complete_days": curr_complete_days,
            "incomplete_days": curr_incomplete_days,
            "logged_days": curr_logged_days,
            "adherence_pct": adherence_pct,
        },
        "overall_summary": {
            "headline": headline,
            "detail": detail,
            "avg_daily_burden": avg_burden,
            "prev_avg_daily_burden": prev_avg_burden,
            "burden_delta": burden_delta,
            "scale_max": 24,
            "burden_tier": canonical_score["tier"],
            "direction": overall_direction,
            "status": canonical_score["status"],
            "reliability": canonical_score["reliability"],
            "complete_days_used": canonical_score["complete_days_30d"],
            "prev_complete_days_used": prev_complete_days,
            "scale_explanation": "Single canonical clinical symptom score (0–24, recency-weighted over your trailing 30-day complete check-in window). Changing 7d/30d/60d/90d only updates symptom history and charts.",
        },
        "key_indicators": {
            "most_frequent_symptom": most_frequent,
            "days_logged": {
                "logged_days": curr_logged_days,
                "complete_days": curr_complete_days,
                "incomplete_days": curr_incomplete_days,
                "total_days": days,
                "adherence_pct": adherence_pct,
            },
            "sleep_disruption": sleep_indicator,
        },
        "symptom_ranking": symptom_ranking,
        "trend_buckets": trend_buckets,
        "burden_series": burden_series,
        "time_series": time_series,
        "distribution": distribution,
        "daily_life": {
            "sleep": sleep_indicator,
            "mood": {
                "assessed_days": mood_row["assessed_days"] if mood_row else 0,
                "reporting_frequency_pct": mood_row["reporting_frequency_pct"] if mood_row else 0.0,
                "avg_severity_when_reported": mood_row["avg_severity_when_reported"] if mood_row else 0.0,
            },
            "energy": {
                "assessed_days": energy_row["assessed_days"] if energy_row else 0,
                "reporting_frequency_pct": energy_row["reporting_frequency_pct"] if energy_row else 0.0,
                "avg_severity_when_reported": energy_row["avg_severity_when_reported"] if energy_row else 0.0,
            },
            "medications": {
                "active_count": len(active_meds),
                "taken_doses": taken_count,
                "confirmed_missed_doses": confirmed_missed_count,
                "unrecorded_doses": unrecorded_count,
                "expected_doses": expected_doses,
                "adherence_pct": med_adherence_pct,
                "taken_today_count": taken_today_count,
            },
            "co_occurrences": co_occurrences,
        },
        "next_actions": next_actions,
        "data_quality": {
            "unknown_question_codes": sorted(unknown_codes),
            "has_checked_in_today": checked_in_today,
            "reporting_bias_suspected": bias_info["reporting_bias_suspected"],
            "reporting_bias_reason": bias_info["reason"],
            "low_response_variance": straight_line_info["low_response_variance"],
            "backfilled_days": (
                all_time_eligibility.get("backfilled_valid_observation_days", 0)
                if isinstance(all_time_eligibility, dict)
                else 0
            ),
        },
    }
    if all_time_eligibility is not None:
        payload["eligibility"] = all_time_eligibility
    return payload


def _format_trend_sentence(name: str, row: Dict[str, Any], days: int) -> str:
    d = row["direction"]
    obs_c = row["current_obs_count"]
    obs_p = row["previous_obs_count"]
    if d == "improving":
        return f"{name}: decreased compared with the previous {days}-day period ({row['delta_avg_intensity']:+.2f} avg intensity; {obs_c} vs {obs_p} days)."
    if d == "worsening":
        return f"{name}: increased compared with the previous {days}-day period ({row['delta_avg_intensity']:+.2f} avg intensity; {obs_c} vs {obs_p} days)."
    if d == "newly_reported":
        return f"{name}: newly reported on {row['reported_days']} of {obs_c} days after 0 reports in the prior {obs_p} assessed days."
    if d == "previously_unassessed":
        return f"{name}: not assessed in the prior {days}-day period; reported on {row['reported_days']} of {obs_c} assessed days now."
    if d == "stable":
        return f"{name}: relatively stable compared with the previous {days}-day period ({obs_c} vs {obs_p} days)."
    return f"{name}: insufficient data for comparison ({obs_c} current, {obs_p} prior assessed days)."
