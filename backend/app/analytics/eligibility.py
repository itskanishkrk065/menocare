"""Single Source of Truth for 30-Day Clinical Diagnostic Observation Eligibility & STRAW+10 Normalization.

Pure-Python, deterministic module governing:
1. Canonical STRAW+10 reproductive aging stage normalization across frontend, mobile, and legacy values.
2. Strict 30-day unique complete observation day eligibility gating for diagnosis-oriented chronic
   differential screening.
   - Counts ONLY unique calendar dates <= today (never future dates, never account age, never
     total raw submissions, never duplicate same-day submissions).
   - Excludes non-symptom metadata codes (CORE_BL_STAT, ADAPT_*, MRS_*, MRS_01..MRS_11) and
     invalid/missing intensities (None, bool, NaN/inf, non-numeric, or outside 0..4).
   - A calendar day counts as a valid/complete observation day ONLY when all 6 canonical core
     symptom codes (VM_HF, VM_NS, SL_SQ, PS_MD, PS_AX, PH_FT) have valid numeric intensities 0..4.
   - Days with 1..5 valid core codes (or rotating-only symptom codes) are tracked separately as
     incomplete observation days — NEVER treated as symptom-free and NEVER counted toward the
     30-day eligibility threshold.
"""

from datetime import date, datetime, timedelta, timezone
import math
from typing import Any, Dict, List, Optional

from backend.app.analytics.overview_summary import (
    CODE_ALIASES,
    CORE_CANONICAL_CODES,
    NON_SYMPTOM_CORE_CODES,
)

REQUIRED_DIAGNOSTIC_OBSERVATION_DAYS: int = 30

CANONICAL_STRAW_STAGES = frozenset({
    "reproductive_late",
    "early_transition",
    "late_transition",
    "early_postmenopause",
    "late_postmenopause",
    "induced_or_surgical",
})

STRAW_STAGE_ALIASES: Dict[str, str] = {
    "postmenopause": "early_postmenopause",
    "postmenopausal": "early_postmenopause",
    "postmenopause_early": "early_postmenopause",
    "postmenopause_late": "late_postmenopause",
    "reproductive": "reproductive_late",
    "late_reproductive": "reproductive_late",
    "premenopause": "reproductive_late",
    "early_perimenopause": "early_transition",
    "late_perimenopause": "late_transition",
    "perimenopause": "early_transition",
    "surgical_menopause": "induced_or_surgical",
    "surgical": "induced_or_surgical",
    "induced_menopause": "induced_or_surgical",
}

POSTMENOPAUSAL_STAGES = frozenset({
    "early_postmenopause",
    "late_postmenopause",
})

REPRODUCTIVE_OR_TRANSITION_STAGES = frozenset({
    "reproductive_late",
    "early_transition",
    "late_transition",
})

CORE_SYMPTOM_SET = frozenset(CORE_CANONICAL_CODES)


def normalize_straw_stage(stage: Optional[str]) -> str:
    """Canonicalizes frontend, mobile, and legacy STRAW+10 stage identifiers.

    Mappings:
      - "postmenopause" -> "early_postmenopause"
      - "reproductive" -> "reproductive_late"
      - "postmenopause_early" -> "early_postmenopause"
      - "postmenopause_late" -> "late_postmenopause"
      - "surgical_menopause" -> "induced_or_surgical"
    Preserves all canonical stages:
      reproductive_late, early_transition, late_transition,
      early_postmenopause, late_postmenopause, induced_or_surgical.
    """
    if not stage or not isinstance(stage, str):
        return ""
    cleaned = stage.strip().lower().replace("-", "_").replace(" ", "_")
    if not cleaned:
        return ""
    if cleaned in CANONICAL_STRAW_STAGES:
        return cleaned
    return STRAW_STAGE_ALIASES.get(cleaned, cleaned)


def is_postmenopausal_stage(stage: Optional[str]) -> bool:
    """True for early_postmenopause, late_postmenopause, postmenopause, postmenopause_early, postmenopause_late."""
    return normalize_straw_stage(stage) in POSTMENOPAUSAL_STAGES


def is_reproductive_or_transition_stage(stage: Optional[str]) -> bool:
    """True for reproductive, reproductive_late, early_transition, late_transition (and perimenopause aliases)."""
    return normalize_straw_stage(stage) in REPRODUCTIVE_OR_TRANSITION_STAGES


def is_non_symptom_code(raw_code: Optional[str]) -> bool:
    """Returns True for non-symptom metadata, adaptive text follow-up, or MRS baseline codes."""
    if not raw_code or not isinstance(raw_code, str):
        return True
    code = raw_code.strip()
    if not code:
        return True
    upper = code.upper()
    if code in NON_SYMPTOM_CORE_CODES or upper in NON_SYMPTOM_CORE_CODES:
        return True
    if upper.startswith("ADAPT_") or upper.startswith("MRS_"):
        return True
    return False


def parse_record_date(raw_date: Any) -> Optional[date]:
    """Parses a date, datetime, or ISO YYYY-MM-DD string safely; returns None if invalid."""
    if isinstance(raw_date, datetime):
        return raw_date.date()
    if isinstance(raw_date, date):
        return raw_date
    if isinstance(raw_date, str):
        text = raw_date.strip()
        if len(text) >= 10:
            try:
                return date.fromisoformat(text[:10])
            except ValueError:
                return None
    return None


def parse_valid_intensity(raw_intensity: Any) -> Optional[float]:
    """Validates an ordinal 0..4 symptom intensity; returns float in [0.0, 4.0] or None."""
    if raw_intensity is None or isinstance(raw_intensity, bool):
        return None
    if isinstance(raw_intensity, (int, float)):
        val = float(raw_intensity)
    elif isinstance(raw_intensity, str):
        stripped = raw_intensity.strip()
        if not stripped:
            return None
        try:
            val = float(stripped)
        except ValueError:
            return None
    else:
        return None

    if math.isnan(val) or math.isinf(val):
        return None
    if val < 0.0 or val > 4.0:
        return None
    return val


# --- Backfill ("parking-lot") guard -------------------------------------------------
# A check-in submitted more than 72h after its assessment date is a recalled/backfilled day.
# At most MAX_BACKFILLED_DAYS_TOWARD_GATE of them count toward the 30-day gate, so 30 days of
# history cannot be entered in one afternoon to unlock chronic screening on Day 1.
BACKFILL_MAX_LAG_HOURS = 72
MAX_BACKFILLED_DAYS_TOWARD_GATE = 3
# Legacy imports (including the seeded demo cohort, whose completed_at reflects seed-run time)
# completed before the guard took effect are grandfathered as prospective observations.
BACKFILL_GUARD_EFFECTIVE_AT = datetime(2026, 12, 14, tzinfo=timezone.utc)


def _parse_completed_datetime(raw: Any) -> Optional[datetime]:
    if isinstance(raw, datetime):
        return raw if raw.tzinfo is not None else raw.replace(tzinfo=timezone.utc)
    if isinstance(raw, str) and raw.strip():
        text = raw.strip()
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"
        try:
            parsed = datetime.fromisoformat(text)
        except ValueError:
            return None
        return parsed if parsed.tzinfo is not None else parsed.replace(tzinfo=timezone.utc)
    return None


def is_backfilled_completion(assessment_date: Optional[date], completed_at: Any) -> bool:
    """True when a check-in was submitted >72h after its assessment date (and post-guard)."""
    if assessment_date is None:
        return False
    completed = _parse_completed_datetime(completed_at)
    if completed is None or completed < BACKFILL_GUARD_EFFECTIVE_AT:
        return False
    submitted_for = datetime.combine(
        assessment_date, datetime.min.time(), tzinfo=completed.tzinfo
    )
    return (completed - submitted_for) > timedelta(hours=BACKFILL_MAX_LAG_HOURS)


def evaluate_observation_eligibility(
    daily_records: List[Dict[str, Any]],
    today: Optional[date] = None,
    required_days: int = REQUIRED_DIAGNOSTIC_OBSERVATION_DAYS,
) -> Dict[str, Any]:
    """Evaluates whether a patient has met the mandatory 30-day complete observation threshold.

    Counts actual unique valid calendar observation days <= today:
      - Complete / valid observation day: ALL 6 core symptoms (VM_HF, VM_NS, SL_SQ, PS_MD,
        PS_AX, PH_FT) present with valid numeric intensities 0..4 on that date.
      - Incomplete day: 1..5 valid core symptoms (or rotating-only symptoms) present on that
        date — never imputed as 0 and never counted toward required_days.
      - Duplicate submissions on the same calendar date keep the latest entry and count at most once.
      - Future-dated records (> today), non-symptom codes (CORE_BL_STAT, ADAPT_*, MRS_*), and
        missing/invalid intensities are excluded.
    """
    effective_today = today if today is not None else date.today()
    req_days = max(0, int(required_days))

    # Group valid canonical symptom intensities by calendar date (YYYY-MM-DD).
    # If records on a date carry distinct assessment_id values, keep the latest non-empty
    # submission for that date so stale earlier partial rows are never merged; otherwise
    # overwrite per (date, code) with the latest entry.
    by_date_flat: Dict[str, Dict[str, float]] = {}
    by_date_submissions: Dict[str, Dict[str, Dict[str, float]]] = {}
    by_date_submission_order: Dict[str, List[str]] = {}
    dates_with_assessment_id: set[str] = set()
    flat_completed_at: Dict[str, Any] = {}
    submission_completed_at: Dict[str, Dict[str, Any]] = {}

    for record in daily_records or []:
        if not isinstance(record, dict):
            continue
        parsed_date = parse_record_date(record.get("date") or record.get("assessment_date"))
        if parsed_date is None or parsed_date > effective_today:
            continue

        raw_code = record.get("question_code")
        if is_non_symptom_code(raw_code):
            continue

        cleaned_code = str(raw_code).strip()
        canon_code = CODE_ALIASES.get(cleaned_code, cleaned_code)
        intensity = parse_valid_intensity(record.get("intensity"))
        if intensity is None:
            continue

        date_key = parsed_date.isoformat()
        assessment_id = record.get("assessment_id")
        if assessment_id is not None:
            dates_with_assessment_id.add(date_key)
            aid_key = str(assessment_id)
            if aid_key not in by_date_submissions.setdefault(date_key, {}):
                by_date_submissions[date_key][aid_key] = {}
                by_date_submission_order.setdefault(date_key, []).append(aid_key)
            by_date_submissions[date_key][aid_key][canon_code] = intensity
            if record.get("completed_at") is not None:
                submission_completed_at.setdefault(date_key, {})[aid_key] = record.get("completed_at")
        else:
            by_date_flat.setdefault(date_key, {})[canon_code] = intensity
            if record.get("completed_at") is not None:
                flat_completed_at[date_key] = record.get("completed_at")

    by_date: Dict[str, Dict[str, float]] = {}
    by_date_completed_at: Dict[str, Any] = {}
    all_seen_dates = set(by_date_flat.keys()) | set(by_date_submissions.keys())
    for date_key in all_seen_dates:
        if date_key in dates_with_assessment_id and date_key in by_date_submission_order:
            # Take the latest non-empty submission on this date
            latest_aid = by_date_submission_order[date_key][-1]
            day_scores = by_date_submissions[date_key][latest_aid]
            if day_scores:
                by_date[date_key] = day_scores
                by_date_completed_at[date_key] = submission_completed_at.get(date_key, {}).get(latest_aid)
        elif date_key in by_date_flat and by_date_flat[date_key]:
            by_date[date_key] = by_date_flat[date_key]
            by_date_completed_at[date_key] = flat_completed_at.get(date_key)

    sorted_valid_dates: List[str] = []
    sorted_incomplete_dates: List[str] = []

    for date_key in sorted(by_date.keys()):
        day_codes = by_date[date_key]
        if CORE_SYMPTOM_SET.issubset(day_codes.keys()):
            sorted_valid_dates.append(date_key)
        else:
            sorted_incomplete_dates.append(date_key)

    valid_days = len(sorted_valid_dates)
    incomplete_days = len(sorted_incomplete_dates)
    total_logged_days = valid_days + incomplete_days

    # Backfill guard: recalled days (submitted >72h late) count toward the gate only up to a cap.
    backfilled_dates = [
        d for d in sorted_valid_dates
        if is_backfilled_completion(parse_record_date(d), by_date_completed_at.get(d))
    ]
    backfilled_days = len(backfilled_dates)
    prospective_days = valid_days - backfilled_days
    gate_count = prospective_days + min(backfilled_days, MAX_BACKFILLED_DAYS_TOWARD_GATE)

    days_remaining = max(0, req_days - gate_count)
    progress_pct = round(min(100.0, (gate_count / req_days) * 100.0), 1) if req_days > 0 else 100.0
    is_eligible = gate_count >= req_days

    if is_eligible:
        eligibility_status = "eligible"
        message = (
            f"Eligible for clinical pattern screening: {gate_count} qualifying observation day(s) "
            f"recorded (minimum {req_days} complete days met)."
        )
    elif valid_days == 0 and incomplete_days > 0:
        eligibility_status = "incomplete_data"
        message = (
            f"Clinical pattern screening requires {req_days} complete daily observation days "
            f"(all 6 core symptoms recorded). You have {incomplete_days} incomplete logged day(s) "
            f"and 0 complete days so far; {days_remaining} more complete days are needed."
        )
    elif backfilled_days > MAX_BACKFILLED_DAYS_TOWARD_GATE and not is_eligible:
        eligibility_status = "insufficient_data"
        message = (
            f"Clinical pattern screening requires {req_days} complete observation days logged as you go. "
            f"{gate_count} of {req_days} qualifying day(s) recorded ({days_remaining} remaining; "
            f"{backfilled_days} back-filled day(s) beyond the first {MAX_BACKFILLED_DAYS_TOWARD_GATE} excluded)."
        )
    else:
        eligibility_status = "insufficient_data"
        if incomplete_days > 0:
            message = (
                f"Clinical pattern screening requires {req_days} complete observation days. "
                f"{gate_count} of {req_days} complete days recorded ({days_remaining} remaining; "
                f"{incomplete_days} incomplete day(s) excluded)."
            )
        else:
            message = (
                f"Clinical pattern screening requires {req_days} complete observation days. "
                f"{gate_count} of {req_days} complete days recorded ({days_remaining} remaining)."
            )

    return {
        "required_observation_days": req_days,
        "valid_observation_days": valid_days,
        "prospective_valid_observation_days": prospective_days,
        "backfilled_valid_observation_days": backfilled_days,
        "gate_count_observation_days": gate_count,
        "backfilled_dates": backfilled_dates,
        "incomplete_observation_days": incomplete_days,
        "total_logged_days": total_logged_days,
        "days_remaining": days_remaining,
        "progress_pct": progress_pct,
        "is_eligible": is_eligible,
        "eligibility_status": eligibility_status,
        "valid_dates": sorted_valid_dates,
        "incomplete_dates": sorted_incomplete_dates,
        "message": message,
    }
