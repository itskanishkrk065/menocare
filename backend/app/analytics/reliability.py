"""Reliability of symptom-derived evidence: the R(t) weight of the unified engine.

R answers one question: how much should the patient's symptom logs be trusted right now?
It is built only from failures that are visible in the data itself:

* coverage        how much of the last 60 days was logged            (legacy reliability factor)
* flare-only      logging clusters on bad days, so calm days are missing (legacy 0.75 discount)
* backfill        days were entered long after the fact                 (new: each counts half)
* straight-lining ten or more identical non-zero answer patterns in a row (new: x0.85)

The factors multiply because the failures are independent ways the same log can mislead.
Objective lab evidence and Tier A red flags are never discounted. Before the 30-day
screening gate opens, symptom evidence carries no weight at all, exactly as in the legacy
differential engine, so ``r`` is 0 there while ``reliability_score`` still reports how
informative the log is.

Deterministic: identical records and the same ``today`` give the same R.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Dict, Iterable, Optional, Tuple

from backend.app.analytics.canonical_score import (
    build_complete_day_details,
    classify_continuity,
    detect_reporting_bias,
    detect_straight_lining,
)
from backend.app.analytics.eligibility import evaluate_observation_eligibility

R_FLOOR = 0.25                  # never discount symptom evidence below this once screening is open
BACKFILL_FACTOR_FLOOR = 0.5     # a window made entirely of recalled days is worth half
STRAIGHT_LINING_DISCOUNT = 0.85 # identical answers may be real and stable, so the discount is mild
TIER_B_GATES = ("open", "degraded")


@dataclass(frozen=True)
class Reliability:
    r: float                            # what actually multiplies symptom evidence
    reliability_score: float            # the same quality on the [R_FLOOR, 1] scale, gate aside
    legacy_multiplier: float            # coverage x flare-only: what the legacy engine applies
    coverage_factor: float
    flare_only_factor: float
    backfill_factor: float
    straight_lining_factor: float
    backfill_share: float
    gate: str
    gate_reason: Optional[str]
    continuity_gate: str                 # what classify_continuity reports on its own
    continuity_state: str
    reporting_bias_suspected: bool
    straight_lining_detected: bool
    gate_count_days: int
    gate_required_days: int
    disabled: Tuple[str, ...] = ()        # factors switched off (developer console only)

    def to_dict(self) -> Dict[str, Any]:
        out = {
            "r": round(self.r, 6),
            "reliability_score": round(self.reliability_score, 6),
            "legacy_multiplier": round(self.legacy_multiplier, 6),
            "factors": {
                "coverage": round(self.coverage_factor, 6),
                "flare_only": round(self.flare_only_factor, 6),
                "backfill": round(self.backfill_factor, 6),
                "straight_lining": round(self.straight_lining_factor, 6),
            },
            "backfill_share": round(self.backfill_share, 6),
            "gate": self.gate,
            "gate_reason": self.gate_reason,
            "legacy_continuity_gate": self.continuity_gate,
            "gate_count_days": self.gate_count_days,
            "gate_required_days": self.gate_required_days,
            "continuity_state": self.continuity_state,
            "reporting_bias_suspected": self.reporting_bias_suspected,
            "straight_lining_detected": self.straight_lining_detected,
        }
        if self.disabled:
            # Only the developer console sets this; the engine's own output is unchanged.
            out["disabled"] = list(self.disabled)
        return out


def compute_reliability(
    daily_records: Iterable[Dict[str, Any]],
    *,
    today: date,
    lifetime_complete_days: Optional[int] = None,
    disabled: Iterable[str] = (),
) -> Reliability:
    """Computes R from the log itself. ``lifetime_complete_days`` lets a caller that knows the
    all-time qualifying-day count pass it in; otherwise the loaded records are used.

    ``disabled`` switches individual factors off ("backfill", "straight_lining", "flare_only").
    It exists so the developer console can show what each factor does; the engine never sets it.
    """
    records = list(daily_records or [])
    eligibility = evaluate_observation_eligibility(records, today=today)
    lifetime = (
        lifetime_complete_days
        if lifetime_complete_days is not None
        else eligibility["gate_count_observation_days"]
    )
    continuity = classify_continuity(records, today, lifetime_complete_days=lifetime)
    bias = detect_reporting_bias(records, today=today)
    straight = detect_straight_lining(records, today=today)

    # Backfilled share of the last 60 complete-day window (same window as flare-only detection).
    window_start = today - timedelta(days=59)
    complete_60d = [info for d, info in build_complete_day_details(records, today).items() if d >= window_start]
    backfilled_60d = sum(1 for info in complete_60d if info["is_backfilled"])
    backfill_share = (backfilled_60d / len(complete_60d)) if complete_60d else 0.0
    backfill_factor = max(BACKFILL_FACTOR_FLOOR, 1.0 - backfill_share)

    off = tuple(name for name in disabled if name in ("backfill", "straight_lining", "flare_only"))
    coverage_factor = float(continuity["reliability_factor"])
    flare_only_factor = float(bias["discount_factor"])
    straight_lining_factor = (
        STRAIGHT_LINING_DISCOUNT if straight["low_response_variance"] else 1.0
    )
    if "backfill" in off:
        backfill_factor = 1.0
    if "flare_only" in off:
        flare_only_factor = 1.0
    if "straight_lining" in off:
        straight_lining_factor = 1.0

    product = coverage_factor * flare_only_factor * backfill_factor * straight_lining_factor
    score = round(min(1.0, max(R_FLOOR, product)), 6)
    continuity_gate = str(continuity["screening_gate"])
    gate = continuity_gate
    gate_reason = continuity["gate_reason"]
    gate_count = int(eligibility["gate_count_observation_days"])
    required = int(eligibility["required_observation_days"])
    if gate in TIER_B_GATES and gate_count < required:
        # classify_continuity judges maturity on the raw complete-day count, so a batch of
        # backfilled days can leave its gate reading "open". The differential and alert engines
        # still refuse to screen because they check the backfill-capped count; that capped count
        # is the real gate, so it is the one the unified engine uses.
        gate = "locked"
        gate_reason = eligibility["message"]
    return Reliability(
        r=score if gate in TIER_B_GATES else 0.0,
        reliability_score=score,
        # Rounded to three decimals exactly as the legacy engine rounds its applied multiplier.
        legacy_multiplier=round(coverage_factor * flare_only_factor, 3),
        coverage_factor=coverage_factor,
        flare_only_factor=flare_only_factor,
        backfill_factor=backfill_factor,
        straight_lining_factor=straight_lining_factor,
        backfill_share=backfill_share,
        gate=gate,
        gate_reason=gate_reason,
        continuity_gate=continuity_gate,
        continuity_state=str(continuity["state"]),
        reporting_bias_suspected=bool(bias["reporting_bias_suspected"]),
        straight_lining_detected=bool(straight["low_response_variance"]),
        gate_count_days=gate_count,
        gate_required_days=required,
        disabled=off,
    )
