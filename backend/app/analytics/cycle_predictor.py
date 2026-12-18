"""Deterministic Menopause-Aware Cycle & Next Period Prediction Engine.

Estimates the patient's next menstrual period start date, uncertainty window, and STRAW+10
regularity classification from logged BleedingRecord history, while strictly respecting
physiological and clinical exclusions:

1. Hard exclusions (NEVER predict a period when physiologically inappropriate):
   - Postmenopause (`early_postmenopause`, `late_postmenopause`, or >=365 days amenorrhea)
   - Surgical / induced menopause (`induced_or_surgical`, hysterectomy / no uterus,
     bilateral oophorectomy, or endometrial ablation)
   - Hormonal suppression that masks natural menstrual cycling (LNG-IUS / Mirena IUD,
     progestin-only pill/implant/Depo, or continuous combined HRT)
2. Honest insufficient-data policy:
   - Requires >= 2 distinct menstrual bleeding episodes (at least 1 valid inter-cycle interval
     between 18 and 90 days) to estimate a personal cycle. Never fabricates a generic 28-day
     prediction when insufficient period history exists.
3. Menopause-aware weighted estimation:
   - Merges consecutive bleeding days (`light`, `normal`, `heavy`, gap <= 2 days) into distinct
     menstrual episodes (isolated `spotting` never starts a fake menstrual cycle).
   - Filters out intermenstrual fragments (< 14 days from prior start) and flags prolonged skips
     (>= 60 days -> STRAW+10 late-transition `-1` marker).
   - Computes exponentially recency-weighted cycle length over the most recent up to 6 cycles
     (decay factor 0.75 per older cycle) so shifting perimenopausal cycles adapt smoothly.
   - Computes an honest uncertainty window (`±2` days for regular cycles up to `±10` days for
     highly variable perimenopausal cycles) and surfaces overdue status + pregnancy-check
     reminder when age < 50 with intact uterus and >= 45 days since last period.
"""

from datetime import date, timedelta
import math
import statistics
from typing import Any, Dict, List, Optional, Sequence

from backend.app.analytics.eligibility import (
    is_postmenopausal_stage,
    normalize_straw_stage,
    parse_record_date,
)

# True menstrual flow statuses (isolated spotting does not initiate a new menstrual period)
MENSTRUAL_FLOW_STATUSES = frozenset({"light", "normal", "heavy"})
ANY_BLEEDING_STATUSES = frozenset({"spotting", "light", "normal", "heavy"})

# Cycle bounds
MIN_VALID_CYCLE_DAYS = 18
MAX_STANDARD_CYCLE_DAYS = 90
EPISODE_MERGE_GAP_DAYS = 2
LATE_TRANSITION_SKIP_DAYS = 60
PREGNANCY_CHECK_DELAY_DAYS = 45
POSTMENOPAUSE_AMENORRHEA_DAYS = 365

# Medication keywords indicating pharmacologic suppression / scheduled withdrawal bleeding
HORMONAL_SUPPRESSION_TOKENS = (
    "mirena",
    "kyleena",
    "liletta",
    "skyla",
    "lng-ius",
    "lng ius",
    "hormonal iud",
    "levonorgestrel iud",
    "nexplanon",
    "depo-provera",
    "depo provera",
    "medroxyprogesterone injection",
    "mini-pill",
    "minipill",
    "progestin-only",
    "desogestrel",
    "norethindrone 0.35",
    "continuous combined",
)

HORMONAL_WITHDRAWAL_TOKENS = (
    "combined oral contraceptive",
    "birth control pill",
    "ethinyl estradiol",
    "drospirenone",
    "sequential hrt",
    "cyclical hrt",
)


def _extract_surgical_flags(surgical_history: Optional[Dict[str, Any]]) -> Dict[str, bool]:
    surg = surgical_history if isinstance(surgical_history, dict) else {}
    raw_text = " ".join(
        f"{k} {v}" for k, v in surg.items() if v
    ).lower()

    has_uterus_explicit = surg.get("has_uterus")
    hysterectomy = (
        has_uterus_explicit is False
        or bool(surg.get("hysterectomy"))
        or "hysterectomy" in raw_text
    )
    bilateral_oophorectomy = (
        bool(surg.get("bilateral_oophorectomy"))
        or bool(surg.get("oophorectomy"))
        or "bilateral oophorectomy" in raw_text
        or "oophorectomy" in raw_text
    )
    ablation = (
        bool(surg.get("endometrial_ablation"))
        or "ablation" in raw_text
    )
    return {
        "hysterectomy": hysterectomy,
        "bilateral_oophorectomy": bilateral_oophorectomy,
        "endometrial_ablation": ablation,
        "has_uterus": not hysterectomy,
    }


def _detect_hormonal_masking(active_medications: Optional[Sequence[Any]]) -> Optional[str]:
    """Detects medications that suppress or override natural menstrual bleeding."""
    if not active_medications:
        return None
    med_names: List[str] = []
    for m in active_medications:
        if isinstance(m, str):
            med_names.append(m.lower())
        elif isinstance(m, dict):
            med_names.append(f"{m.get('name', '')} {m.get('dosage', '')} {m.get('frequency', '')}".lower())
        else:
            name = getattr(m, "name", "") or ""
            dosage = getattr(m, "dosage", "") or ""
            freq = getattr(m, "frequency", "") or ""
            med_names.append(f"{name} {dosage} {freq}".lower())

    corpus = " | ".join(med_names)
    for tok in HORMONAL_SUPPRESSION_TOKENS:
        if tok in corpus:
            return "hormonal_suppression"
    for tok in HORMONAL_WITHDRAWAL_TOKENS:
        if tok in corpus:
            return "scheduled_withdrawal"
    return None


def extract_menstrual_episodes(
    bleeding_records: List[Dict[str, Any]],
    today: date,
) -> List[Dict[str, Any]]:
    """Groups deduplicated BleedingRecord entries (<= today) into distinct menstrual episodes.

    Only `light`, `normal`, and `heavy` days initiate/sustain a menstrual episode;
    isolated `spotting` days are excluded from starting a cycle (though spotting adjacent
    within <=1 day of a menstrual flow does not split an episode).
    """
    by_date: Dict[date, Dict[str, Any]] = {}
    for rec in bleeding_records or []:
        if not isinstance(rec, dict):
            continue
        parsed = parse_record_date(rec.get("record_date") or rec.get("date"))
        if parsed is None or parsed > today:
            continue
        by_date[parsed] = rec

    flow_days = sorted(
        d for d, rec in by_date.items()
        if str(rec.get("status") or "").strip().lower() in MENSTRUAL_FLOW_STATUSES
    )
    if not flow_days:
        return []

    episodes: List[Dict[str, Any]] = []
    ep_start = flow_days[0]
    ep_end = flow_days[0]
    ep_days = [flow_days[0]]

    for d in flow_days[1:]:
        if (d - ep_end).days <= EPISODE_MERGE_GAP_DAYS:
            ep_end = d
            ep_days.append(d)
        else:
            episodes.append(_finalize_episode(ep_start, ep_end, ep_days, by_date))
            ep_start = d
            ep_end = d
            ep_days = [d]

    episodes.append(_finalize_episode(ep_start, ep_end, ep_days, by_date))
    return episodes


def _finalize_episode(
    ep_start: date,
    ep_end: date,
    ep_days: List[date],
    by_date: Dict[date, Dict[str, Any]],
) -> Dict[str, Any]:
    flow_rank = {"light": 1, "normal": 2, "heavy": 3}
    peak_flow = "light"
    has_clots = False
    max_declared_dur = 0

    for d in ep_days:
        rec = by_date[d]
        st = str(rec.get("status") or "light").strip().lower()
        if flow_rank.get(st, 0) > flow_rank.get(peak_flow, 0):
            peak_flow = st
        if rec.get("has_clots") is True:
            has_clots = True
        raw_dur = rec.get("duration_days")
        if isinstance(raw_dur, (int, float)) and not isinstance(raw_dur, bool):
            max_declared_dur = max(max_declared_dur, int(raw_dur))

    calendar_span = (ep_end - ep_start).days + 1
    duration_days = max(calendar_span, min(14, max_declared_dur)) if max_declared_dur > 0 else calendar_span
    return {
        "start_date": ep_start,
        "end_date": max(ep_end, ep_start + timedelta(days=duration_days - 1)),
        "duration_days": duration_days,
        "peak_flow": peak_flow,
        "has_clots": has_clots,
    }


def predict_next_period(
    *,
    bleeding_records: List[Dict[str, Any]],
    straw_stage: Optional[str] = None,
    patient_age: Optional[int] = None,
    surgical_history: Optional[Dict[str, Any]] = None,
    active_medications: Optional[Sequence[Any]] = None,
    amenorrhea_days: int = 0,
    today: Optional[date] = None,
) -> Dict[str, Any]:
    """Deterministically estimates the next menstrual period and cycle regularity."""
    effective_today = today if today is not None else date.today()
    canonical_stage = normalize_straw_stage(straw_stage)
    surg_flags = _extract_surgical_flags(surgical_history)
    hormonal_mask = _detect_hormonal_masking(active_medications)

    episodes = extract_menstrual_episodes(bleeding_records or [], effective_today)
    last_ep = episodes[-1] if episodes else None
    days_since_last = (effective_today - last_ep["start_date"]).days if last_ep else None
    effective_amenorrhea = max(
        int(amenorrhea_days or 0),
        days_since_last if days_since_last is not None else 0,
    )

    base_payload: Dict[str, Any] = {
        "status": "insufficient_cycle_data",
        "is_applicable": True,
        "predicted_next_start": None,
        "predicted_window_start": None,
        "predicted_window_end": None,
        "days_until_predicted_start": None,
        "days_overdue": 0,
        "estimated_cycle_length_days": None,
        "cycle_variability_days": None,
        "estimated_period_duration_days": None,
        "last_period_start": last_ep["start_date"].isoformat() if last_ep else None,
        "last_period_end": last_ep["end_date"].isoformat() if last_ep else None,
        "days_since_last_period": days_since_last,
        "episodes_detected": len(episodes),
        "observed_cycle_lengths": [],
        "regularity": "unknown",
        "confidence": "none",
        "clinical_notes": [],
        "message": "",
    }

    # 1. Hard surgical / anatomical exclusions
    if (
        canonical_stage == "induced_or_surgical"
        or surg_flags["hysterectomy"]
        or surg_flags["bilateral_oophorectomy"]
        or surg_flags["endometrial_ablation"]
    ):
        base_payload.update({
            "status": "not_applicable_surgical",
            "is_applicable": False,
            "regularity": "not_applicable",
            "message": "Period prediction is not applicable based on your surgical history.",
        })
        return base_payload

    # 2. Hard postmenopausal exclusion
    if is_postmenopausal_stage(canonical_stage) or effective_amenorrhea >= POSTMENOPAUSE_AMENORRHEA_DAYS:
        base_payload.update({
            "status": "not_applicable_postmenopause",
            "is_applicable": False,
            "regularity": "postmenopausal",
            "message": "Postmenopausal stage — menstrual periods are no longer expected. Any new vaginal bleeding should be reviewed promptly with your clinician.",
        })
        return base_payload

    # 3. Hormonal suppression / withdrawal masking
    if hormonal_mask == "hormonal_suppression":
        base_payload.update({
            "status": "masked_by_hormonal_therapy",
            "is_applicable": False,
            "regularity": "hormonally_suppressed",
            "message": "Your current hormonal therapy or IUD can suppress natural periods, so cycle prediction is paused.",
        })
        return base_payload

    # 4. Compute valid inter-cycle intervals (filtering <14d fragments)
    raw_intervals: List[int] = []
    skipped_long_cycles: List[int] = []
    for i in range(1, len(episodes)):
        gap = (episodes[i]["start_date"] - episodes[i - 1]["start_date"]).days
        if gap < 14:
            # Intermenstrual bleed / fragment rather than a distinct new cycle
            continue
        if gap >= LATE_TRANSITION_SKIP_DAYS:
            skipped_long_cycles.append(gap)
        if MIN_VALID_CYCLE_DAYS <= gap <= 120:
            raw_intervals.append(gap)

    base_payload["observed_cycle_lengths"] = raw_intervals[-6:]

    if not raw_intervals or last_ep is None:
        notes: List[str] = []
        if (
            patient_age is not None
            and patient_age < 50
            and days_since_last is not None
            and days_since_last >= PREGNANCY_CHECK_DELAY_DAYS
        ):
            notes.append(
                f"It has been {days_since_last} days since your last logged period — consider a pregnancy test if sexually active, or discuss delayed cycles with your clinician."
            )
        base_payload.update({
            "status": "insufficient_cycle_data",
            "clinical_notes": notes,
            "message": (
                "Log at least 2 menstrual periods so we can calculate your personal cycle length and estimate your next period."
                if len(episodes) < 2
                else "Not enough valid cycle intervals yet to estimate your next period."
            ),
        })
        return base_payload

    # 5. Exponentially weighted recent cycle length (last up to 6 cycles, decay = 0.75)
    recent_cycles = raw_intervals[-6:]
    m = len(recent_cycles)
    weights = [0.75 ** (m - 1 - idx) for idx in range(m)]
    weighted_mean = sum(c * w for c, w in zip(recent_cycles, weights)) / sum(weights)
    med_cycle = statistics.median(recent_cycles)
    # Blend weighted mean (70%) and median (30%) for outlier resistance + recency adaptation
    est_cycle = round((0.70 * weighted_mean) + (0.30 * med_cycle), 1)
    est_cycle_int = max(21, min(90, int(round(est_cycle))))

    # Variability metric (sample std dev or range/2 for n=2)
    if len(recent_cycles) >= 3:
        variability = round(statistics.stdev(recent_cycles), 1)
        cycle_range = max(recent_cycles) - min(recent_cycles)
    elif len(recent_cycles) == 2:
        cycle_range = abs(recent_cycles[1] - recent_cycles[0])
        variability = round(cycle_range / 2.0, 1)
    else:
        cycle_range = 0
        variability = 3.0  # Honest default uncertainty with only 1 observed interval

    # Estimated period duration
    recent_durations = [ep["duration_days"] for ep in episodes[-6:]]
    est_duration = int(round(statistics.median(recent_durations))) if recent_durations else 5

    # Predicted start & uncertainty window
    predicted_start = last_ep["start_date"] + timedelta(days=est_cycle_int)
    half_window = max(2, min(10, int(math.ceil(max(2.0, variability * 1.15)))))
    window_start = predicted_start - timedelta(days=half_window)
    window_end = predicted_start + timedelta(days=half_window)
    days_until = (predicted_start - effective_today).days

    # Regularity classification (aligned with STRAW+10 -2 and -1 criteria)
    has_late_skip = bool(skipped_long_cycles) or (
        days_since_last is not None and days_since_last >= LATE_TRANSITION_SKIP_DAYS
    )
    if has_late_skip:
        regularity = "late_transition_irregular"
    elif cycle_range >= 7 or variability >= 5.0:
        regularity = "perimenopausal_variable"
    elif variability >= 3.5:
        regularity = "mildly_variable"
    else:
        regularity = "regular"

    # Honest confidence level
    if len(recent_cycles) >= 4 and regularity == "regular" and days_until >= -7:
        confidence = "high"
    elif len(recent_cycles) >= 2 and regularity in ("regular", "mildly_variable") and days_until >= -10:
        confidence = "moderate"
    else:
        confidence = "low"

    clinical_notes: List[str] = []
    if hormonal_mask == "scheduled_withdrawal":
        clinical_notes.append(
            "Hormonal contraceptive or cyclical HRT detected — bleeding may reflect scheduled withdrawal rather than natural ovulation."
        )
    if regularity == "perimenopausal_variable":
        clinical_notes.append(
            f"Cycle length varied by {cycle_range} days across recent cycles (≥7 days is a classic STRAW+10 Early Transition pattern)."
        )
    elif regularity == "late_transition_irregular":
        clinical_notes.append(
            "A cycle interval of ≥60 days was observed, which aligns with STRAW+10 Late Menopausal Transition — exact dates are less predictable."
        )
    if (
        patient_age is not None
        and patient_age < 50
        and days_since_last is not None
        and days_since_last >= PREGNANCY_CHECK_DELAY_DAYS
    ):
        clinical_notes.append(
            f"It has been {days_since_last} days since your last period — consider ruling out pregnancy if applicable."
        )

    # Status & clear patient-facing message
    if days_since_last is not None and days_since_last >= 90:
        status = "prolonged_delay"
        days_overdue = max(0, -days_until)
        message = (
            f"No period logged for {days_since_last} days. Because of this extended interval, exact prediction is paused until your next bleed."
        )
    elif days_until < -half_window:
        status = "overdue"
        days_overdue = abs(days_until)
        message = (
            f"Estimated period was around {predicted_start.strftime('%b %d')} ({days_overdue} days ago). "
            f"Cycle shifts are common during perimenopause — log your period whenever it arrives."
        )
    elif days_until <= half_window:
        status = "expected_soon"
        days_overdue = max(0, -days_until)
        message = (
            f"Next period estimated between {window_start.strftime('%b %d')} and {window_end.strftime('%b %d')} "
            f"(center {predicted_start.strftime('%b %d')}, ~{est_cycle_int}-day cycle)."
        )
    else:
        status = "predicted"
        days_overdue = 0
        message = (
            f"Next period estimated around {predicted_start.strftime('%b %d')} "
            f"(window {window_start.strftime('%b %d')} – {window_end.strftime('%b %d')}, ~{est_cycle_int}-day cycle)."
        )

    base_payload.update({
        "status": status,
        "is_applicable": True,
        "predicted_next_start": predicted_start.isoformat() if status != "prolonged_delay" else None,
        "predicted_window_start": window_start.isoformat() if status != "prolonged_delay" else None,
        "predicted_window_end": window_end.isoformat() if status != "prolonged_delay" else None,
        "days_until_predicted_start": days_until if status != "prolonged_delay" else None,
        "days_overdue": days_overdue,
        "estimated_cycle_length_days": est_cycle,
        "cycle_variability_days": variability,
        "estimated_period_duration_days": est_duration,
        "regularity": regularity,
        "confidence": confidence,
        "clinical_notes": clinical_notes,
        "message": message,
    })
    return base_payload
