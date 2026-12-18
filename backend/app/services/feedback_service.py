"""Clinician feedback on flagged conditions, and what the model learns from it.

A triage-tier override says "this patient is more or less urgent than you thought". It cannot
say which condition the engine got wrong. This records the verdict that can: for one flagged
condition, did the clinician confirm it, rule it out, call it a false alarm, or find it not
applicable? What the model said at the time is stored next to the verdict, so the pair is a
labelled example the evidence model can be fitted and recalibrated on.

Nothing here changes a diagnosis by itself. The learning summary is reported in the unified
state; acting on it is a separate, deliberate decision.
"""

from __future__ import annotations

from collections import Counter
from typing import Any, Dict, List, Optional, Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.clinical.evidence_fit import example_from_evidence, recalibrate
from backend.app.clinical.fitted_model import wilson_interval
from backend.app.models import AlertFeedback

OUTCOMES = ("confirmed", "ruled_out", "not_applicable", "false_alarm")
INFORMATIVE = ("confirmed", "ruled_out", "false_alarm")


def evidence_for(payload: Optional[Dict[str, Any]], condition_code: str) -> Optional[Dict[str, Any]]:
    """What the model said about one condition, taken from a stored snapshot."""
    for row in (payload or {}).get("conditions") or []:
        if row.get("code") == condition_code:
            keys = (
                "status", "p", "band_low", "band_high", "prior_p", "symptom_logit", "objective_logit", "lab_logit",
                "symptom_points", "objective_points", "r", "legacy_confidence", "as_of",
            )
            return {key: row.get(key) for key in keys} | {"as_of": (payload or {}).get("as_of")}
    return None


async def record_feedback(
    db: AsyncSession,
    *,
    patient_id: str,
    doctor_id: str,
    condition_code: str,
    outcome: str,
    alert_id: Optional[str] = None,
    notes: Optional[str] = None,
    evidence: Optional[Dict[str, Any]] = None,
) -> AlertFeedback:
    """Records or updates one clinician's verdict. One verdict per clinician and alert."""
    if outcome not in OUTCOMES:
        raise ValueError(f"Unknown outcome '{outcome}'. Expected one of {OUTCOMES}.")
    row: Optional[AlertFeedback] = None
    if alert_id:
        row = (
            await db.execute(
                select(AlertFeedback).where(AlertFeedback.doctor_id == doctor_id, AlertFeedback.alert_id == alert_id)
            )
        ).scalars().first()
    if row is None:
        row = AlertFeedback(patient_id=patient_id, doctor_id=doctor_id, alert_id=alert_id)
        db.add(row)
    row.condition_code = condition_code
    row.outcome = outcome
    row.notes = (notes or "").strip() or None
    row.evidence = dict(evidence or {})
    await db.flush()
    return row


def learning_summary(rows: Sequence[AlertFeedback]) -> Dict[str, Any]:
    """Per condition: how often clinicians confirmed the flag, and how far off the model's numbers are."""
    by_condition: Dict[str, List[AlertFeedback]] = {}
    for row in rows:
        by_condition.setdefault(str(row.condition_code), []).append(row)

    conditions: Dict[str, Any] = {}
    for code, items in sorted(by_condition.items()):
        counts = Counter(str(item.outcome) for item in items)
        informative = [item for item in items if item.outcome in INFORMATIVE]
        confirmed = counts.get("confirmed", 0)
        low, high = wilson_interval(confirmed, len(informative))
        examples = [
            example
            for example in (
                example_from_evidence(code, dict(item.evidence or {}), str(item.outcome), 0.1) for item in informative
            )
            if example is not None
        ]
        block: Dict[str, Any] = {
            "reviews": len(items),
            "outcomes": {outcome: counts.get(outcome, 0) for outcome in OUTCOMES},
            "confirmed_rate": round(confirmed / len(informative), 3) if informative else None,
            "confirmed_rate_interval": [round(low, 3), round(high, 3)] if informative else None,
        }
        recal = recalibrate(examples)
        if recal:
            block["model_recalibration"] = recal
        conditions[code] = block

    total = Counter(str(row.outcome) for row in rows)
    return {
        "reviews": len(rows),
        "outcomes": {outcome: total.get(outcome, 0) for outcome in OUTCOMES},
        "by_condition": conditions,
        "note": "Reported, not applied. Enough reviews of both kinds are needed before a condition can be refitted.",
    }


async def load_feedback_summary(
    db: AsyncSession,
    *,
    patient_ids: Optional[Sequence[str]] = None,
    doctor_id: Optional[str] = None,
) -> Dict[str, Any]:
    query = select(AlertFeedback)
    if patient_ids is not None:
        if not patient_ids:
            return learning_summary([])
        query = query.where(AlertFeedback.patient_id.in_(list(patient_ids)))
    if doctor_id:
        query = query.where(AlertFeedback.doctor_id == doctor_id)
    rows = (await db.execute(query)).scalars().all()
    return learning_summary(rows)
