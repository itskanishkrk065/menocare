"""Estimates a patient's STRAW+10 stage from her own data, and checks it against what she reported.

The rest of the engine took menopause stage as an input. This derives it from what is on file
(bleeding history, surgical history, medication, FSH results) by the STRAW+10 criteria:

    late reproductive (-3)      regular cycles, no persistent change
    early transition (-2)       a persistent difference of 7 days or more between consecutive cycles
    late transition (-1)        an interval of amenorrhoea of 60 days or more
    postmenopause (+1a, +1b)    12 months of amenorrhoea; +2 after about 5 years

It says plainly when it cannot: cycles are not interpretable after hysterectomy or ablation,
or under hormonal contraception, a hormonal IUD or cyclical HRT. In those cases FSH may still
inform, but the stage is marked as not estimable from cycles.

Deterministic: the same records and date give the same estimate.
"""

from __future__ import annotations

from datetime import date
from typing import Any, Dict, List, Optional, Sequence

from backend.app.analytics.cycle_predictor import (
    LATE_TRANSITION_SKIP_DAYS,
    POSTMENOPAUSE_AMENORRHEA_DAYS,
    _detect_hormonal_masking,
    _extract_surgical_flags,
    extract_menstrual_episodes,
)
from backend.app.analytics.eligibility import normalize_straw_stage, parse_record_date

STRAW_PERSISTENT_DIFFERENCE_DAYS = 7   # early transition: >= 7-day difference between consecutive cycles
STRAW_PERSISTENT_MIN_OCCURRENCES = 2   # ... seen at least twice in the last ten cycles
LATE_POSTMENOPAUSE_YEARS = 5
POI_MIN_AMENORRHEA_DAYS = 120          # ESHRE 2024: four months or more
POI_FSH_THRESHOLD = 25.0               # ESHRE 2024: FSH > 25 IU/L on two occasions, four weeks apart
POI_MIN_FSH_GAP_DAYS = 28

_STAGE_GROUPS = {
    "reproductive_late": "reproductive",
    "early_transition": "transition",
    "late_transition": "transition",
    "early_postmenopause": "postmenopause",
    "late_postmenopause": "postmenopause",
    "induced_or_surgical": "surgical",
}
_STAGE_LABELS = {
    "reproductive_late": "Late reproductive",
    "early_transition": "Early menopausal transition",
    "late_transition": "Late menopausal transition",
    "early_postmenopause": "Early postmenopause",
    "late_postmenopause": "Late postmenopause",
    "induced_or_surgical": "Induced or surgical menopause",
}


def _fsh_results(lab_observations: Optional[Sequence[Dict[str, Any]]], today: date) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    for obs in lab_observations or []:
        if not isinstance(obs, dict):
            continue
        name = str(obs.get("analyte_name") or obs.get("name") or "").strip().lower()
        if name not in ("fsh", "follicle stimulating hormone", "s.fsh", "serum fsh"):
            continue
        value = obs.get("numeric_value") if "numeric_value" in obs else obs.get("value")
        drawn = parse_record_date(obs.get("report_date")) or parse_record_date(obs.get("created_at"))
        try:
            value = float(value)
        except (TypeError, ValueError):
            continue
        if drawn is None or drawn > today:
            continue
        rows.append({"value": value, "date": drawn})
    return sorted(rows, key=lambda r: r["date"])


def estimate_stage(
    *,
    bleeding_records: Sequence[Dict[str, Any]],
    patient_age: int,
    surgical_history: Optional[Dict[str, Any]] = None,
    active_medications: Optional[Sequence[Any]] = None,
    lab_observations: Optional[Sequence[Dict[str, Any]]] = None,
    reported_stage: Optional[str] = None,
    amenorrhea_days: int = 0,
    today: Optional[date] = None,
) -> Dict[str, Any]:
    """Returns the data-derived stage, how confident it is, why, and whether it matches the report."""
    today = today or date.today()
    surgical = _extract_surgical_flags(surgical_history)
    mask = _detect_hormonal_masking(active_medications)
    reported = normalize_straw_stage(reported_stage)

    episodes = extract_menstrual_episodes(list(bleeding_records or []), today)
    days_since_last = (today - episodes[-1]["start_date"]).days if episodes else None
    amenorrhoea = max(int(amenorrhea_days or 0), days_since_last or 0)
    intervals = [
        (episodes[i]["start_date"] - episodes[i - 1]["start_date"]).days
        for i in range(1, len(episodes))
    ]
    recent = intervals[-10:]
    differences = [abs(b - a) for a, b in zip(recent, recent[1:])]

    fsh = _fsh_results(lab_observations, today)
    fsh_elevated = [r for r in fsh if r["value"] > POI_FSH_THRESHOLD]
    fsh_two_occasions = any(
        (b["date"] - a["date"]).days >= POI_MIN_FSH_GAP_DAYS for a in fsh_elevated for b in fsh_elevated if b["date"] > a["date"]
    )

    stage: Optional[str] = None
    confidence = "none"
    basis: List[str] = []
    notes: List[str] = []
    applicability = "cycles"

    if surgical["bilateral_oophorectomy"] or reported == "induced_or_surgical":
        stage, confidence, applicability = "induced_or_surgical", "high", "surgical"
        basis.append("Both ovaries removed (or recorded as surgical menopause).")
    elif surgical["hysterectomy"] or surgical["endometrial_ablation"]:
        applicability = "surgical"
        notes.append("Cycles cannot date the transition after hysterectomy or endometrial ablation.")
    elif mask == "hormonal_suppression":
        applicability = "hormonal_mask"
        notes.append("A hormonal IUD, progestin-only method or Depo suppresses periods, so amenorrhoea is not evidence of stage.")
    elif mask == "scheduled_withdrawal":
        applicability = "hormonal_mask"
        notes.append("Combined oral contraception or cyclical HRT schedules the bleeding, so cycle lengths are not the patient's own.")
    elif amenorrhoea >= POSTMENOPAUSE_AMENORRHEA_DAYS:
        years = amenorrhoea / 365.0
        stage = "late_postmenopause" if years >= LATE_POSTMENOPAUSE_YEARS else "early_postmenopause"
        confidence = "high" if days_since_last is not None or amenorrhea_days >= POSTMENOPAUSE_AMENORRHEA_DAYS else "moderate"
        basis.append(f"{amenorrhoea} days since the last period (12 months or more).")
    elif amenorrhoea >= LATE_TRANSITION_SKIP_DAYS:
        stage, confidence = "late_transition", "high"
        basis.append(f"{amenorrhoea} days since the last period (60 days or more).")
    elif any(interval >= LATE_TRANSITION_SKIP_DAYS for interval in recent):
        stage, confidence = "late_transition", "moderate"
        basis.append("At least one cycle interval of 60 days or more in the recent history.")
    elif sum(1 for d in differences if d >= STRAW_PERSISTENT_DIFFERENCE_DAYS) >= STRAW_PERSISTENT_MIN_OCCURRENCES:
        stage, confidence = "early_transition", "moderate"
        basis.append(
            f"Cycle length differs by {STRAW_PERSISTENT_DIFFERENCE_DAYS} days or more between consecutive cycles "
            f"({sum(1 for d in differences if d >= STRAW_PERSISTENT_DIFFERENCE_DAYS)} times in the last {len(recent)} cycles)."
        )
    elif sum(1 for d in differences if d >= STRAW_PERSISTENT_DIFFERENCE_DAYS) == 1:
        stage, confidence = "early_transition", "low"
        basis.append("One difference of 7 days or more between consecutive cycles (STRAW+10 asks for it to persist).")
    elif len(recent) >= 3:
        stage, confidence = "reproductive_late", "moderate"
        basis.append(f"{len(recent)} cycle intervals with no persistent change in length.")

    if stage is None and applicability == "cycles":
        notes.append("Not enough period history to derive a stage: at least two periods are needed.")

    # FSH can support a cycle-based stage, and is the only hormonal evidence when cycles are masked.
    fsh_summary: Dict[str, Any] = {
        "values": [{"value": r["value"], "date": r["date"].isoformat()} for r in fsh],
        "elevated_on_two_occasions": fsh_two_occasions,
    }
    if fsh_two_occasions and stage in ("reproductive_late", "early_transition"):
        notes.append("FSH above 25 IU/L on two occasions supports the transition stages.")
        if stage == "reproductive_late":
            stage, confidence = "early_transition", "low"
            basis.append("FSH above 25 IU/L on two occasions, with regular cycles.")
    if fsh_two_occasions and stage is None and applicability in ("surgical", "hormonal_mask"):
        notes.append("FSH above 25 IU/L on two occasions indicates ovarian insufficiency or menopause, but the stage itself is not estimable.")

    poi_suspected = (
        patient_age < 40 and amenorrhoea >= POI_MIN_AMENORRHEA_DAYS and fsh_two_occasions
        and applicability == "cycles"
    )

    reported_group = _STAGE_GROUPS.get(reported)
    data_group = _STAGE_GROUPS.get(stage or "")
    if not reported or stage is None or reported_group == "surgical" or data_group == "surgical":
        agreement = "not_estimable"
    elif reported_group == data_group:
        agreement = "agree"
    else:
        order = ["reproductive", "transition", "postmenopause"]
        gap = abs(order.index(reported_group) - order.index(data_group))
        agreement = "adjacent" if gap == 1 else "disagree"
    if agreement in ("adjacent", "disagree"):
        notes.append(
            f"The data look like {_STAGE_LABELS[stage]}, while the profile says {_STAGE_LABELS.get(reported, reported)}."
        )

    return {
        "data_stage": stage,
        "stage_label": _STAGE_LABELS[stage] if stage else None,
        "confidence": confidence,
        "applicability": applicability,
        "basis": basis,
        "notes": notes,
        "reported_stage": reported or None,
        "agreement": agreement,
        # Only say whether periods have stopped when the records can tell: a year or more without
        # one (stopped), or a period logged within the last year (ongoing). Otherwise unknown.
        "periods_stopped": (
            True if applicability == "cycles" and amenorrhoea >= POSTMENOPAUSE_AMENORRHEA_DAYS
            else False if applicability == "cycles" and days_since_last is not None
            else None
        ),
        "poi_suspected": poi_suspected,
        "fsh": fsh_summary,
        "evidence": {
            "episodes_detected": len(episodes),
            "cycle_intervals": recent,
            "largest_consecutive_difference_days": max(differences) if differences else 0,
            "amenorrhea_days": amenorrhoea,
            "skips_of_60_days_or_more": sum(1 for interval in recent if interval >= LATE_TRANSITION_SKIP_DAYS),
        },
    }
