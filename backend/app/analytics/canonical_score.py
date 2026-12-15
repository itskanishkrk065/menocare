"""Single Canonical Symptom Score + Gap-Aware Continuity State Machine (Engine v3.0.0).

Deterministic building blocks shared by every portal, report, and rule:

1. ONE CANONICAL SYMPTOM SCORE (0-24) that is INVARIANT to the 7/30/60/90-day history
   window toggles. It is a calendar-time exponentially weighted mean (half-life 10 days) over
   the 6-core daily burden inside a FIXED trailing 30-calendar-day anchor. The 7/30/60/90
   toggles only change the *history* chart - never this score.

2. CONTINUITY STATE MACHINE that distinguishes a brief pause (100 consistent days, then 4
   missed days) from intermittent or dormant tracking. When logging becomes inconsistent the
   engine says so honestly ("we can't build a score right now") instead of inventing one.

3. DATA-QUALITY GUARDS: backfill ("parking-lot") detection, straight-lining detection, and a
   flare-only reporting-bias detector, all exposed as quiet provenance flags.

Nothing here is learned or random: identical inputs always produce identical outputs.
"""

from datetime import date, datetime, timedelta, timezone
import math
import statistics
from typing import Any, Dict, Iterable, List, Optional

from backend.app.analytics.overview_summary import (
    CODE_ALIASES,
    CORE_CANONICAL_CODES,
    NON_SYMPTOM_CORE_CODES,
)
from backend.app.analytics.eligibility import (
    evaluate_observation_eligibility,
    is_backfilled_completion,
    parse_record_date,
    parse_valid_intensity,
)

ENGINE_VERSION = "3.0.0"

# --- Canonical score parameters -------------------------------------------------
CANONICAL_ANCHOR_DAYS = 30            # fixed trailing calendar window (never the history toggle)
CANONICAL_HALF_LIFE_DAYS = 10.0       # EWMA half-life in calendar days
CANONICAL_MIN_EARLY_DAYS = 1          # new users building baseline (<30 lifetime) can see early score
CANONICAL_MIN_ESTABLISHED_DAYS_30D = 10  # established users (>=30 lifetime) need >=10/30d to build score
CANONICAL_ESTABLISHED_MAX_GAP_DAYS = 7   # established users with >7d gap are inconsistent/stale
CANONICAL_MAX_STALE_DAYS = 14         # latest complete day must be within this many days
CANONICAL_BASELINE_MIN_DAYS = 3       # prior 30-day baseline needs this many complete days
CANONICAL_MCID_POINTS = 1.5           # minimum clinically important difference on the 0-24 scale
BURDEN_SCALE_MAX = 24

RELIABILITY_HIGH_MIN_DAYS = 15
RELIABILITY_MODERATE_MIN_DAYS = 9

# --- Continuity state machine parameters -----------------------------------------
ACTIVE_MAX_GAP_DAYS = 3
ACTIVE_MIN_VALID_DAYS_30D = 18        # >= 60% of a 30-day window
BRIEF_PAUSE_MAX_GAP_DAYS = 7
BRIEF_PAUSE_MIN_VALID_DAYS_30D = 18
STALE_GAP_DAYS = 14
STALE_MIN_VALID_DAYS_30D = 10
INTERMITTENT_MIN_VALID_DAYS_30D = 10

# --- Tier B (chronic screening) gate parameters ----------------------------------
BASELINE_MATURITY_DAYS = 30           # lifetime complete observation days
DENSITY_MIN_VALID_DAYS_60D = 21
DENSITY_MIN_VALID_DAYS_30D = 10
RE_ANCHOR_FRESH_DAYS = 5
POST_RETURN_MIN_CHECKINS = 2

# --- Data-quality parameters -------------------------------------------------------
STRAIGHT_LINING_MIN_DAYS = 10
BIAS_ISOLATED_MIN_DAYS = 3
BIAS_CONSECUTIVE_MIN_DAYS = 3
BIAS_MEAN_DIFF_POINTS = 3.0           # on the 0-24 burden scale
BIAS_FLARE_ONLY_MIN_DAYS = 4
BIAS_FLARE_ONLY_MIN_BURDEN = 12.0
BIAS_DISCOUNT_FACTOR = 0.75

CONTINUITY_STATES = ("active", "brief_pause", "intermittent", "stale")

_STATE_LABELS = {
    "active": "Tracking actively",
    "brief_pause": "Brief pause in tracking",
    "intermittent": "Tracking inconsistently",
    "stale": "No recent tracking",
}


def _is_non_symptom_code(raw_code: Optional[str]) -> bool:
    if not raw_code or not isinstance(raw_code, str):
        return True
    code = raw_code.strip()
    upper = code.upper()
    return (
        code in NON_SYMPTOM_CORE_CODES
        or upper in NON_SYMPTOM_CORE_CODES
        or upper.startswith("ADAPT_")
        or upper.startswith("MRS_")
    )


def _parse_completed_at(raw: Any) -> Optional[datetime]:
    """Returns a datetime for `completed_at` (datetime or ISO string), else None."""
    if raw is None:
        return None
    if isinstance(raw, datetime):
        return raw
    if isinstance(raw, str):
        text = raw.strip()
        if not text:
            return None
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"
        try:
            return datetime.fromisoformat(text)
        except ValueError:
            return None
    return None


def build_complete_day_details(
    daily_records: Iterable[Dict[str, Any]],
    today: Optional[date] = None,
) -> Dict[date, Dict[str, Any]]:
    """Builds {calendar_date: {"burden": 0-24, "is_backfilled": bool, "scores": {code: 0-4}}}
    for COMPLETE 6-core days only.

    - Same-day duplicate submissions: the latest non-empty submission wins (per assessment_id
      when present, otherwise the last row wins); stale partial rows are never merged.
    - Future-dated, non-symptom, and invalid-intensity rows are ignored.
    - A day is "backfilled" when it was submitted >72h after its assessment date (legacy
      imports completed before the guard's effective date are grandfathered).
    """
    effective_today = today if today is not None else date.today()

    by_date_flat: Dict[date, Dict[str, float]] = {}
    flat_completed: Dict[date, Any] = {}
    by_date_subs: Dict[date, Dict[str, Dict[str, float]]] = {}
    sub_completed: Dict[date, Dict[str, Any]] = {}
    sub_order: Dict[date, List[str]] = {}
    dates_with_ids: set = set()

    for rec in daily_records or []:
        if not isinstance(rec, dict):
            continue
        d = parse_record_date(rec.get("date") or rec.get("assessment_date"))
        if d is None or d > effective_today:
            continue
        raw_code = rec.get("question_code")
        if _is_non_symptom_code(raw_code):
            continue
        code = CODE_ALIASES.get(str(raw_code).strip(), str(raw_code).strip())
        val = parse_valid_intensity(rec.get("intensity"))
        if val is None:
            continue

        aid = rec.get("assessment_id")
        if aid is not None:
            dates_with_ids.add(d)
            key = str(aid)
            by_date_subs.setdefault(d, {}).setdefault(key, {})
            if key not in sub_order.setdefault(d, []):
                sub_order[d].append(key)
            by_date_subs[d][key][code] = val
            if rec.get("completed_at") is not None:
                sub_completed.setdefault(d, {})[key] = rec.get("completed_at")
        else:
            by_date_flat.setdefault(d, {})[code] = val
            if rec.get("completed_at") is not None:
                flat_completed[d] = rec.get("completed_at")

    core = set(CORE_CANONICAL_CODES)
    details: Dict[date, Dict[str, Any]] = {}
    all_dates = set(by_date_flat) | set(by_date_subs)
    for d in all_dates:
        if d in dates_with_ids and sub_order.get(d):
            latest_key = sub_order[d][-1]
            scores = by_date_subs[d][latest_key]
            completed_raw = sub_completed.get(d, {}).get(latest_key)
        else:
            scores = by_date_flat.get(d, {})
            completed_raw = flat_completed.get(d)
        if scores and core.issubset(scores.keys()):
            details[d] = {
                "burden": int(round(sum(scores[c] for c in CORE_CANONICAL_CODES))),
                "scores": {c: scores[c] for c in CORE_CANONICAL_CODES},
                "is_backfilled": is_backfilled_completion(d, _parse_completed_at(completed_raw)),
            }
    return details


def build_complete_day_burdens(
    daily_records: Iterable[Dict[str, Any]],
    today: Optional[date] = None,
) -> Dict[date, int]:
    """{calendar_date: 0-24 burden} for complete 6-core days only."""
    return {d: v["burden"] for d, v in build_complete_day_details(daily_records, today).items()}


def _ewma(days: Dict[date, float], anchor_day: date) -> Optional[float]:
    if not days:
        return None
    num = 0.0
    den = 0.0
    for d, burden in days.items():
        w = 2.0 ** (-((anchor_day - d).days) / CANONICAL_HALF_LIFE_DAYS)
        num += w * burden
        den += w
    return (num / den) if den > 0 else None


def _burden_tier(score: float) -> str:
    if score >= 15.0:
        return "High"
    if score >= 9.0:
        return "Moderate"
    if score >= 4.0:
        return "Mild"
    return "Minimal"


def _reliability_tier(complete_days_30d: int) -> str:
    if complete_days_30d >= RELIABILITY_HIGH_MIN_DAYS:
        return "high"
    if complete_days_30d >= RELIABILITY_MODERATE_MIN_DAYS:
        return "moderate"
    return "low"


def compute_canonical_symptom_score(
    daily_records: Iterable[Dict[str, Any]],
    today: Optional[date] = None,
    *,
    lifetime_complete_days: Optional[int] = None,
) -> Dict[str, Any]:
    """Computes the single canonical symptom score, invariant to history-window toggles."""
    effective_today = today if today is not None else date.today()
    series = build_complete_day_burdens(daily_records, today=effective_today)

    anchor_start = effective_today - timedelta(days=CANONICAL_ANCHOR_DAYS - 1)
    baseline_start = anchor_start - timedelta(days=CANONICAL_ANCHOR_DAYS)
    baseline_end = anchor_start - timedelta(days=1)
    recent_14d_start = effective_today - timedelta(days=13)

    anchor_days = {d: v for d, v in series.items() if anchor_start <= d <= effective_today}
    baseline_days = {d: v for d, v in series.items() if baseline_start <= d <= baseline_end}
    recent_14d_days = {d: v for d, v in anchor_days.items() if d >= recent_14d_start}

    complete_days_30d = len(anchor_days)
    complete_days_14d = len(recent_14d_days)
    effective_lifetime = max(len(series), int(lifetime_complete_days or 0))
    latest_complete = max(anchor_days.keys()) if anchor_days else (max(series.keys()) if series else None)
    days_since_last_complete = (
        (effective_today - latest_complete).days if latest_complete else None
    )

    # Honest insufficiency / inconsistency policy:
    # - Established loggers (>=30 lifetime complete days) who become inconsistent
    #   (<10/30d, gap >7d, or <4/14d with gap >4d) are told honestly that we cannot build
    #   a reliable current score right now (no cheating / stretching old history).
    # - A 100-day consistent logger who misses 4 days has gap=4 (<=7), valid_30d=26 (>=10),
    #   and valid_14d=10 (>=4), so her score stays intact seamlessly.
    # - Early/new users (<30 lifetime complete days) see their building score as long as
    #   they have >=1 complete day in the last 14 days.
    recent_7d_days = {d: v for d, v in anchor_days.items() if (effective_today - d).days < 7}
    reanchored = (
        len(recent_7d_days) >= RE_ANCHOR_FRESH_DAYS
        and days_since_last_complete is not None
        and days_since_last_complete <= 2
    )

    is_established = effective_lifetime >= BASELINE_MATURITY_DAYS
    established_inconsistent = (
        is_established
        and not reanchored
        and (
            complete_days_30d < CANONICAL_MIN_ESTABLISHED_DAYS_30D
            or days_since_last_complete is None
            or days_since_last_complete > CANONICAL_ESTABLISHED_MAX_GAP_DAYS
            or (complete_days_14d < 4 and days_since_last_complete > 4)
        )
    )
    has_enough = (
        is_established
        and not established_inconsistent
        and complete_days_30d >= CANONICAL_MIN_EARLY_DAYS
        and days_since_last_complete is not None
        and days_since_last_complete <= CANONICAL_MAX_STALE_DAYS
    )

    if not has_enough:
        # Preserve the last genuinely-known score only for established users (>=30d).
        last_known = None
        if series and is_established:
            lk_day = max(series.keys())
            window = {d: v for d, v in series.items() if lk_day - timedelta(days=29) <= d <= lk_day}
            if len(window) >= 3:
                lk_val = _ewma(window, lk_day)
                if lk_val is not None:
                    lk_score = round(lk_val, 1)
                    last_known = {
                        "score": lk_score,
                        "tier": _burden_tier(lk_score),
                        "as_of_date": lk_day.isoformat(),
                        "complete_days": len(window),
                        "days_ago": (effective_today - lk_day).days,
                    }

        had_history = bool(series)
        direction_label = "Not enough data"
        if not had_history:
            status_code = "no_data"
            headline = "Not enough data yet."
            message = (
                f"Log complete daily check-ins to build your {BASELINE_MATURITY_DAYS}-day baseline. "
                "Your symptom score will appear once 30 days of baseline data are collected."
            )
            reason = "No complete check-in days recorded yet."
        elif not is_established:
            status_code = "building_baseline"
            headline = "Not enough data — building your 30-day baseline."
            message = (
                f"Collecting your 30-day baseline ({effective_lifetime} of {BASELINE_MATURITY_DAYS} days logged). "
                "Your symptom score will unlock once 30 days of baseline data are collected."
            )
            reason = (
                f"Building 30-day baseline ({effective_lifetime} of {BASELINE_MATURITY_DAYS} complete days recorded)."
            )
        elif established_inconsistent:
            status_code = "inconsistent_recent_data"
            direction_label = "Inconsistent data"
            headline = "Inconsistent data — we cannot build your symptom score now."
            message = (
                "Your recent check-ins have been inconsistent, so we cannot reliably calculate a current "
                "symptom score right now. Log regular daily check-ins to rebuild your score."
            )
            reason = (
                f"Inconsistent recent logging ({complete_days_30d} complete days in last 30 days; "
                f"last check-in {days_since_last_complete} day(s) ago)."
            )
        else:
            status_code = "stale_data"
            headline = "We cannot build a current symptom score right now."
            message = (
                f"Your last complete check-in was {days_since_last_complete} days ago, so we don't have "
                "enough current data to calculate a live score. Log a check-in to rebuild it."
            )
            reason = f"Last complete check-in was {days_since_last_complete} days ago."

        return {
            "engine_version": ENGINE_VERSION,
            "score": None,
            "scale_max": BURDEN_SCALE_MAX,
            "status": status_code,
            "headline": headline,
            "message": message,
            "tier": None,
            "direction": "insufficient_data",
            "direction_label": direction_label,
            "direction_reason": reason,
            "delta_vs_prior_30d": None,
            "prior_30d_score": None,
            "reliability": "insufficient",
            "complete_days_30d": complete_days_30d,
            "baseline_days_collected": effective_lifetime,
            "baseline_days_required": BASELINE_MATURITY_DAYS,
            "days_since_last_complete": days_since_last_complete,
            "last_known_score": last_known,
        }

    score_val = _ewma(anchor_days, effective_today)
    score = round(score_val, 1) if score_val is not None else None

    baseline_val = _ewma(baseline_days, baseline_end)
    baseline_score = (
        round(baseline_val, 1)
        if baseline_val is not None and len(baseline_days) >= CANONICAL_BASELINE_MIN_DAYS
        else None
    )

    direction = "insufficient_data"
    direction_label = "Not enough data"
    direction_reason = (
        "Not enough complete check-ins in the previous 30 days for a comparison "
        f"({len(baseline_days)} of {CANONICAL_BASELINE_MIN_DAYS} days)."
    )
    delta = None
    if baseline_score is not None and complete_days_30d >= CANONICAL_BASELINE_MIN_DAYS:
        delta = round(score - baseline_score, 1)
        if delta <= -CANONICAL_MCID_POINTS:
            direction = "improving"
            direction_label = "Improving"
            direction_reason = f"Down {abs(delta):.1f} points compared with the previous 30 days."
        elif delta >= CANONICAL_MCID_POINTS:
            direction = "worsening"
            direction_label = "Rising"
            direction_reason = f"Up {delta:.1f} points compared with the previous 30 days."
        else:
            direction = "stable"
            direction_label = "Steady"
            direction_reason = (
                f"Within {CANONICAL_MCID_POINTS:g} points of the previous 30 days "
                f"({delta:+.1f})."
            )

    tier = _burden_tier(score)
    reliability = "building" if not is_established and complete_days_30d < RELIABILITY_MODERATE_MIN_DAYS else _reliability_tier(complete_days_30d)

    return {
        "engine_version": ENGINE_VERSION,
        "score": score,
        "scale_max": BURDEN_SCALE_MAX,
        "status": "ok",
        "headline": f"Your symptom score is {score}/24 ({tier}).",
        "message": (
            f"Based on {complete_days_30d} complete check-in day(s) in the trailing 30-day clinical window."
        ),
        "tier": tier,
        "direction": direction,
        "direction_label": direction_label,
        "direction_reason": direction_reason,
        "delta_vs_prior_30d": delta,
        "prior_30d_score": baseline_score,
        "reliability": reliability,
        "complete_days_30d": complete_days_30d,
        "baseline_days_collected": effective_lifetime,
        "baseline_days_required": BASELINE_MATURITY_DAYS,
        "days_since_last_complete": days_since_last_complete,
        "last_known_score": None,
    }


def classify_continuity(
    daily_records: Iterable[Dict[str, Any]],
    today: Optional[date] = None,
    *,
    lifetime_complete_days: Optional[int] = None,
) -> Dict[str, Any]:
    """Classifies tracking continuity from complete-day evidence only (no partial-day credit).

    `lifetime_complete_days` lets callers that only loaded a bounded window (e.g. 60 days) pass
    the all-time complete-day count so baseline maturity is judged on the full history.
    """
    effective_today = today if today is not None else date.today()
    series = build_complete_day_burdens(daily_records, today=effective_today)

    last_day = max(series.keys()) if series else None
    gap = (effective_today - last_day).days if last_day else None
    win30_start = effective_today - timedelta(days=29)
    win60_start = effective_today - timedelta(days=59)
    valid_30d = sum(1 for d in series if d >= win30_start)
    valid_60d = sum(1 for d in series if d >= win60_start)
    lifetime = max(len(series), int(lifetime_complete_days or 0))

    if last_day is None:
        state = "stale"
    elif (
        gap <= ACTIVE_MAX_GAP_DAYS
        and valid_30d >= ACTIVE_MIN_VALID_DAYS_30D
    ):
        state = "active"
    elif gap <= BRIEF_PAUSE_MAX_GAP_DAYS and valid_30d >= BRIEF_PAUSE_MIN_VALID_DAYS_30D:
        state = "brief_pause"
    elif gap > STALE_GAP_DAYS or valid_30d < STALE_MIN_VALID_DAYS_30D:
        state = "stale"
    else:
        state = "intermittent"

    coverage_60d = (valid_60d / 60.0) * 100.0
    coverage_30d = (valid_30d / 30.0) * 100.0

    # Symptom-only evidence reliability factor R in [0.65, 1.0]. Objective labs and Tier A
    # acute red flags are NEVER discounted - only symptom-derived chronic rule weights.
    if coverage_60d >= 65.0:
        reliability = 1.0
    elif coverage_60d >= 35.0:
        reliability = 0.65 + 0.35 * ((coverage_60d - 35.0) / 30.0)
    else:
        reliability = 0.0

    # Tier B (chronic screening) requires baseline maturity + active-window density + continuity,
    # OR a fresh 5-day re-anchor (5 complete days within the last 7 days) for an established
    # patient returning from a long pause.
    mature_ok = lifetime >= BASELINE_MATURITY_DAYS
    density_ok = valid_60d >= DENSITY_MIN_VALID_DAYS_60D and valid_30d >= DENSITY_MIN_VALID_DAYS_30D
    reanchor_days = sum(1 for d in series if (effective_today - d).days < 7)
    reanchored = mature_ok and reanchor_days >= RE_ANCHOR_FRESH_DAYS and gap is not None and gap <= 2

    if mature_ok and density_ok and state in ("active", "brief_pause"):
        screening_gate = "open"
        gate_reason = None
    elif mature_ok and (density_ok or reanchored):
        screening_gate = "degraded"
        gate_reason = (
            "Re-anchored with 5 fresh check-ins — chronic screening has resumed at provisional confidence."
            if reanchored and not density_ok
            else "Check-ins have been inconsistent lately, so pattern findings are provisional until logging is more regular."
        )
        if reanchored and reliability < 0.70:
            reliability = 0.70
    elif not mature_ok:
        screening_gate = "locked"
        gate_reason = f"{lifetime} of {BASELINE_MATURITY_DAYS} complete observation days recorded so far."
    elif state == "stale" or not density_ok:
        screening_gate = "paused"
        gate_reason = (
            "Recent check-ins have been too inconsistent to screen reliably. "
            f"{max(0, RE_ANCHOR_FRESH_DAYS - reanchor_days)} more complete day(s) will re-enable screening."
        )
    else:
        screening_gate = "locked"
        gate_reason = "Not enough recent observation data."

    # Detect whether the patient is currently in a >=4-day pause or on her very first check-in
    # back from a >=4-day pause (freezes single-day acute spike noise until >=2 post-gap days).
    sorted_dates = sorted(series.keys())
    post_gap_checkins: Optional[int] = None
    freeze_acute_spikes = False
    if last_day is None or (gap is not None and gap >= 4):
        freeze_acute_spikes = True
    elif len(sorted_dates) >= 2:
        # Walk backward to find the most recent gap >= 4 days within the last 10 days
        count_since_gap = 1
        for i in range(len(sorted_dates) - 1, 0, -1):
            step_gap = (sorted_dates[i] - sorted_dates[i - 1]).days
            if step_gap >= 4:
                if (effective_today - sorted_dates[i]).days <= 10:
                    post_gap_checkins = count_since_gap
                    if count_since_gap < POST_RETURN_MIN_CHECKINS:
                        freeze_acute_spikes = True
                break
            count_since_gap += 1

    final_state = "reanchored" if (reanchored and state == "stale") else state
    return {
        "state": final_state,
        "state_label": "Re-anchoring tracking" if final_state == "reanchored" else _STATE_LABELS[state],
        "gap_days": gap,
        "valid_days_30d": valid_30d,
        "valid_days_60d": valid_60d,
        "lifetime_complete_days": lifetime,
        "coverage_30d_pct": round(min(100.0, coverage_30d), 1),
        "coverage_60d_pct": round(min(100.0, coverage_60d), 1),
        "last_complete_date": last_day.isoformat() if last_day else None,
        "reliability_factor": round(reliability, 3),
        "screening_gate": screening_gate,
        "gate_reason": gate_reason,
        "reanchor_required_days": RE_ANCHOR_FRESH_DAYS,
        "reanchor_completed_days": min(RE_ANCHOR_FRESH_DAYS, reanchor_days),
        "freeze_acute_spikes": freeze_acute_spikes,
        "post_gap_checkins": post_gap_checkins,
    }


def detect_reporting_bias(
    daily_records: Iterable[Dict[str, Any]],
    today: Optional[date] = None,
) -> Dict[str, Any]:
    """Flags "flare-only" logging (informative missingness) without ever inventing data.

    Compares the 0-24 burden of isolated check-in days (no other check-in within +/-3 days)
    against days inside runs of >=3 consecutive check-ins. When isolated days are clearly
    worse, chronic severity is likely over-estimated because calm days simply weren't logged.
    """
    effective_today = today if today is not None else date.today()
    series = build_complete_day_burdens(daily_records, today=effective_today)
    win_start = effective_today - timedelta(days=59)
    window = {d: v for d, v in series.items() if d >= win_start}
    dates = sorted(window.keys())
    date_set = set(dates)

    isolated: List[float] = []
    runs: List[float] = []
    for d in dates:
        run_len = 1
        cursor = d
        while cursor - timedelta(days=1) in date_set:
            cursor -= timedelta(days=1)
            run_len += 1
        cursor = d
        while cursor + timedelta(days=1) in date_set:
            cursor += timedelta(days=1)
            run_len += 1
        if run_len >= 3:
            runs.append(window[d])
            continue
        near = any(
            (d + timedelta(days=offset)) in date_set
            for offset in (-3, -2, -1, 1, 2, 3)
        )
        if not near:
            isolated.append(window[d])

    isolated_mean = round(statistics.fmean(isolated), 1) if isolated else None
    consecutive_mean = round(statistics.fmean(runs), 1) if runs else None
    suspected = False
    reason = None

    if (
        len(isolated) >= BIAS_ISOLATED_MIN_DAYS
        and len(runs) >= BIAS_CONSECUTIVE_MIN_DAYS
        and (isolated_mean - consecutive_mean) >= BIAS_MEAN_DIFF_POINTS
    ):
        suspected = True
        reason = (
            f"Isolated check-in days average {isolated_mean}/24 vs {consecutive_mean}/24 on "
            f"consecutive-day stretches, which suggests check-ins cluster around flare days."
        )
    elif (
        len(isolated) >= BIAS_FLARE_ONLY_MIN_DAYS
        and len(runs) < BIAS_CONSECUTIVE_MIN_DAYS
        and isolated_mean is not None
        and isolated_mean >= BIAS_FLARE_ONLY_MIN_BURDEN
    ):
        suspected = True
        reason = (
            f"All {len(isolated)} recent check-ins are isolated days averaging {isolated_mean}/24, "
            "which suggests only flare days are being logged."
        )

    return {
        "reporting_bias_suspected": suspected,
        "isolated_days": len(isolated),
        "consecutive_days": len(runs),
        "isolated_mean": isolated_mean,
        "consecutive_mean": consecutive_mean,
        "reason": reason,
        "discount_factor": BIAS_DISCOUNT_FACTOR if suspected else 1.0,
    }


def detect_straight_lining(
    daily_records: Iterable[Dict[str, Any]],
    today: Optional[date] = None,
) -> Dict[str, Any]:
    """Flags >=10 consecutive complete days with an identical, non-zero 6-symptom answer pattern."""
    effective_today = today if today is not None else date.today()
    details = build_complete_day_details(daily_records, today=effective_today)
    dates = sorted(d for d in details if d >= effective_today - timedelta(days=59))
    longest = 0
    current = 0
    previous_signature = None
    previous_date = None
    for d in dates:
        scores = details[d]["scores"]
        signature = tuple(scores[c] for c in CORE_CANONICAL_CODES)
        if sum(signature) == 0:
            current = 0
        elif signature == previous_signature and previous_date is not None \
                and (d - previous_date).days == 1:
            current += 1
        else:
            current = 1
        longest = max(longest, current)
        previous_signature = signature
        previous_date = d
    return {
        "low_response_variance": longest >= STRAIGHT_LINING_MIN_DAYS,
        "longest_identical_streak_days": longest,
    }


def evaluate_eligibility_snapshot(
    daily_records: Iterable[Dict[str, Any]],
    today: Optional[date] = None,
) -> Dict[str, Any]:
    """Single entry point for the 30-day eligibility + continuity gate used by every caller."""
    effective_today = today if today is not None else date.today()
    records = list(daily_records or [])
    eligibility = evaluate_observation_eligibility(records, today=effective_today)
    continuity = classify_continuity(
        records,
        effective_today,
        lifetime_complete_days=eligibility.get("valid_observation_days"),
    )
    eligibility["continuity"] = continuity
    eligibility["screening_gate"] = continuity["screening_gate"]
    eligibility["gate_reason"] = continuity["gate_reason"]
    eligibility["engine_version"] = ENGINE_VERSION
    return eligibility
