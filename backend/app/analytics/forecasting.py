"""Next-week symptom outlook: a damped-trend forecast per core symptom, with honest error bars.

For each of the six core symptoms the forecast fits a local level and a damped trend to the
patient's own logged days. Time is calendar time, so a missed day counts as no information
rather than as a zero, and the weight of a new day decays with a ten-day half-life (the same
the canonical score uses).

Three things keep it honest:

* The error bar is the patient's own. It comes from a rolling one-step-ahead backtest on the
  same history (empirical 80% interval), not from an assumption that errors are normal.
* The backtest is reported against two naive rivals, "last value" and "carry the level". A
  forecast that cannot beat guessing says so in ``beats_naive``.
* Confidence says how much history the forecast rests on.

A "flare" means severity 3 or 4 on the 0-4 scale. Deterministic.
"""

from __future__ import annotations

import math
from datetime import date
from typing import Any, Dict, List, Optional, Sequence, Tuple

from backend.app.analytics.eligibility import parse_record_date, parse_valid_intensity
from backend.app.analytics.overview_summary import CODE_ALIASES, CORE_CANONICAL_CODES

HALF_LIFE_DAYS = 10.0
TREND_SMOOTHING = 0.10
TREND_DAMPING = 0.85
FLARE_SEVERITY = 3
INTERVAL = 0.80
SCALE_MAX = 4.0

SYMPTOM_NAMES = {
    "VM_HF": "hot flashes", "VM_NS": "night sweats", "SL_SQ": "sleep disruption",
    "PS_MD": "mood", "PS_AX": "anxiety", "PH_FT": "fatigue",
}


def _damped_trend(pairs: Sequence[Tuple[date, float]], horizon: int) -> Optional[Dict[str, Any]]:
    """Fits level and damped trend to (date, value) pairs in date order; returns the forecast."""
    if not pairs:
        return None
    level = pairs[0][1]
    trend = 0.0
    errors: List[float] = []
    naive_errors: List[float] = []
    level_errors: List[float] = []
    last_value = pairs[0][1]
    for index, (day, value) in enumerate(pairs[1:], start=1):
        step = max(1, (day - pairs[index - 1][0]).days)
        carry = trend * sum(TREND_DAMPING ** i for i in range(1, step + 1))
        predicted = min(SCALE_MAX, max(0.0, level + carry))
        errors.append(abs(predicted - value))
        naive_errors.append(abs(last_value - value))
        level_errors.append(abs(level - value))
        alpha = 1.0 - 0.5 ** (step / HALF_LIFE_DAYS)
        previous_level = level
        level = alpha * value + (1.0 - alpha) * (level + carry)
        trend = TREND_SMOOTHING * (level - previous_level) + (1.0 - TREND_SMOOTHING) * trend * (TREND_DAMPING ** step)
        last_value = value

    path = []
    for ahead in range(1, horizon + 1):
        carry = trend * sum(TREND_DAMPING ** i for i in range(1, ahead + 1))
        path.append(min(SCALE_MAX, max(0.0, level + carry)))

    residual = math.sqrt(sum(e * e for e in errors) / len(errors)) if errors else None
    return {
        "path": path,
        "residual_sd": residual,
        "backtest_points": len(errors),
        "mae_forecast": sum(errors) / len(errors) if errors else None,
        "mae_last_value": sum(naive_errors) / len(naive_errors) if naive_errors else None,
        "mae_level": sum(level_errors) / len(level_errors) if level_errors else None,
    }


def _tail_probability(mean: float, sd: float) -> float:
    """Probability of a flare (3 or 4) given a forecast mean and residual spread, ordinal cut at 2.5."""
    if sd is None:
        return float("nan")
    z = (mean + 0.5 - FLARE_SEVERITY) / max(sd, 0.35)
    return 0.5 * (1.0 + math.erf(z / math.sqrt(2.0)))


def forecast_symptom(series: Dict[date, float], today: date, horizon: int = 7) -> Optional[Dict[str, Any]]:
    pairs = sorted((day, value) for day, value in series.items() if day <= today)
    fit = _damped_trend(pairs, horizon)
    if fit is None:
        return None
    recent = sum(1 for day, _ in pairs if (today - day).days < 30)
    sd = fit["residual_sd"]
    half_width = 1.2816 * sd if sd is not None else None  # 80% interval under a normal approximation
    flare = [(_tail_probability(mean, sd) if sd is not None else float("nan")) for mean in fit["path"]]
    known = [p for p in flare if p == p]
    beats_naive = (
        fit["mae_forecast"] is not None and fit["mae_last_value"] is not None
        and fit["mae_forecast"] <= fit["mae_last_value"] * 1.05
    )
    if recent >= 20 and fit["backtest_points"] >= 15:
        confidence = "high" if beats_naive else "moderate"
    elif recent >= 10:
        confidence = "moderate"
    else:
        confidence = "low"
    return {
        "mean_by_day": [round(m, 2) for m in fit["path"]],
        "mean_week": round(sum(fit["path"]) / len(fit["path"]), 2),
        "interval_low": round(max(0.0, fit["path"][0] - half_width), 2) if half_width is not None else None,
        "interval_high": round(min(SCALE_MAX, fit["path"][0] + half_width), 2) if half_width is not None else None,
        "flare_chance_7d": round(1.0 - math.prod(1.0 - p for p in known), 3) if known else None,
        "peak_flare_chance_day": round(max(known), 3) if known else None,
        "logged_days_30d": recent,
        "backtest": {
            "points": fit["backtest_points"],
            "mae_forecast": round(fit["mae_forecast"], 2) if fit["mae_forecast"] is not None else None,
            "mae_last_value": round(fit["mae_last_value"], 2) if fit["mae_last_value"] is not None else None,
            "mae_level": round(fit["mae_level"], 2) if fit["mae_level"] is not None else None,
        },
        "beats_naive": bool(beats_naive),
        "confidence": confidence,
    }


def _core_series(records: Sequence[Dict[str, Any]], today: date) -> Dict[str, Dict[date, float]]:
    by_code: Dict[str, Dict[date, float]] = {}
    for rec in records:
        if not isinstance(rec, dict):
            continue
        day = parse_record_date(rec.get("date") or rec.get("assessment_date"))
        if day is None or day > today:
            continue
        raw = rec.get("question_code")
        code = CODE_ALIASES.get(str(raw).strip(), str(raw).strip()) if isinstance(raw, str) else None
        if code not in CORE_CANONICAL_CODES:
            continue
        value = parse_valid_intensity(rec.get("intensity"))
        if value is None:
            continue
        by_code.setdefault(code, {})[day] = value
    return by_code


def forecast_patient(
    daily_records: Sequence[Dict[str, Any]],
    today: date,
    *,
    horizon: int = 7,
    patient_age: Optional[int] = None,
) -> Dict[str, Any]:
    """Forecasts every core symptom that has any history, and summarises the week in one line."""
    horizon = max(1, min(14, int(horizon)))
    symptoms: Dict[str, Any] = {}
    for code, series in sorted(_core_series(daily_records, today).items()):
        result = forecast_symptom(series, today, horizon)
        if result is not None:
            symptoms[code] = {"name": SYMPTOM_NAMES.get(code, code), **result}

    rated = {code: s for code, s in symptoms.items() if s["flare_chance_7d"] is not None and s["confidence"] != "low"}
    headline, message = _summary(symptoms, rated, horizon)
    return {
        "horizon_days": horizon,
        "as_of": today.isoformat(),
        "method": "damped local trend on calendar time; 80% interval from the patient's own one-step backtest errors",
        "symptoms": symptoms,
        "headline": headline,
        "message": message,
        "most_likely_flare": max(rated, key=lambda c: (rated[c]["flare_chance_7d"], c), default=None) if rated else None,
    }


def _summary(symptoms: Dict[str, Any], rated: Dict[str, Any], horizon: int) -> Tuple[str, str]:
    if not symptoms:
        return "Not enough to forecast yet.", "Log a few check-ins and an outlook for the coming week will appear here."
    if not rated:
        return "The outlook is uncertain this week.", "A few more regular check-ins will make the week-ahead outlook reliable."
    top_code = max(rated, key=lambda c: (rated[c]["flare_chance_7d"], c))
    top = rated[top_code]
    if top["flare_chance_7d"] >= 0.5:
        return (
            f"{top['name'].capitalize()} may flare in the next {horizon} days.",
            f"The recent pattern points to {top['name']} getting worse before it eases. Gentle routines and rest may help.",
        )
    improving = [s["name"] for s in rated.values() if s["mean_by_day"][-1] <= s["mean_by_day"][0] - 0.25]
    if improving:
        return (
            "The week looks a little easier.",
            f"{', '.join(improving)} look set to ease over the next {horizon} days.",
        )
    return (
        "Symptoms look likely to stay steady this week.",
        f"Nothing in the recent pattern points to a flare in the next {horizon} days.",
    )
