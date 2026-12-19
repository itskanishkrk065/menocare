"""Stored unified clinical states: one snapshot per patient.

The triage queue used to read raw alert rows only. With snapshots it reads one row per
patient, produced by the unified engine when the patient's data changes (check-in, lab
verification, adaptive session) and refreshed at most once a day if the queue finds it stale.

Modes (setting ``UNIFIED_TRIAGE_MODE``):

* ``off``     nothing is stored or read; triage is exactly as before.
* ``shadow``  snapshots are written and the unified triage view is computed alongside the
              legacy one; the legacy view still decides. This is the default.
* ``on``      the unified view decides, and recommended alert resolutions are written.

A snapshot never blocks the request that triggered it. After a commit it runs in its own
session (``refresh_snapshot_isolated``); inside a transaction it runs in a savepoint
(``refresh_snapshot_safe``). A failure is logged and swallowed either way.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import date, datetime, timezone
from typing import Any, Dict, Optional, Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.analytics.adaptive_inquiry import plan_questions
from backend.app.analytics.differential import DifferentialScreeningEngine
from backend.app.analytics.patient_bundle import PatientObservationBundle, load_patient_bundle
from backend.app.core.database import ensure_pool_fresh
from backend.app.analytics.unified_engine import EngineOptions, UnifiedClinicalEngine
from backend.app.services import engine_switches
from backend.app.analytics.eligibility import POSTMENOPAUSAL_STAGES, normalize_straw_stage
from backend.app.core.database import async_session_maker
from backend.app.models import AnomalyAlert, ClinicalStateSnapshot, PatientProfile
from backend.app.services.feedback_service import load_feedback_summary

logger = logging.getLogger(__name__)

MODES = ("off", "shadow", "on")


def triage_mode() -> str:
    """off, shadow or on, from the app-wide switches (and always off when the engine itself is off)."""
    return engine_switches.triage_mode()


def open_alerts_statement(patient_id: str):
    """Alerts still open for a clinician: not acknowledged by the doctor and not resolved."""
    return select(AnomalyAlert).where(
        AnomalyAlert.patient_id == patient_id,
        AnomalyAlert.is_acknowledged_by_doctor == False,  # noqa: E712
        AnomalyAlert.resolved_at.is_(None),
    )


async def refresh_snapshot(
    db: AsyncSession,
    *,
    patient_id: str,
    as_of: date,
    source: str,
    bundle: Optional[PatientObservationBundle] = None,
    apply_reconciliation: Optional[bool] = None,
) -> Optional[ClinicalStateSnapshot]:
    """Evaluates the patient now and replaces the stored snapshot (flushes, does not commit).

    In ``on`` mode the recommended resolutions are written to the alerts they concern. Only
    chronic disease-pattern alerts are ever candidates; the engine never recommends a Tier A
    or statistical alert for closure.
    """
    if bundle is None:
        patient = await db.get(PatientProfile, patient_id)
        if patient is None:
            return None
        bundle = await load_patient_bundle(db, patient, as_of, clock_source=source)

    open_alerts = (await db.execute(open_alerts_statement(patient_id))).scalars().all()
    switches = engine_switches.current()
    feedback = await load_feedback_summary(db, patient_ids=[patient_id]) if switches["feedback_summary"] else {}
    state = UnifiedClinicalEngine.evaluate_patient(
        bundle, open_alerts=open_alerts, feedback=feedback, options=EngineOptions(**engine_switches.option_values())
    )

    write_resolutions = (
        triage_mode() == "on" and bool(switches["reconciliation"])
        if apply_reconciliation is None else apply_reconciliation
    )
    if write_resolutions:
        by_id = {alert.id: alert for alert in open_alerts}
        now = datetime.now(timezone.utc)
        for recommendation in state.alert_reconciliation.get("recommended_resolutions", []):
            if recommendation.get("basis") != "lab_rule_out":
                continue
            alert = by_id.get(recommendation.get("alert_id"))
            if alert is not None and alert.resolved_at is None:
                alert.resolved_at = now
                alert.resolution_reason = str(recommendation.get("reason") or "Ruled out by a fresh lab.")

    snapshot = (
        await db.execute(select(ClinicalStateSnapshot).where(ClinicalStateSnapshot.patient_id == patient_id))
    ).scalar_one_or_none()
    if snapshot is None:
        snapshot = ClinicalStateSnapshot(patient_id=patient_id)
        db.add(snapshot)
    snapshot.as_of = as_of
    snapshot.schema_version = state.schema_version
    snapshot.engine_version = state.engine_version
    snapshot.source = source
    snapshot.clock_source = bundle.clock_source
    snapshot.payload = state.to_dict()
    snapshot.triage_evidence = dict(state.triage_evidence)
    snapshot.created_at = datetime.now(timezone.utc)
    await db.flush()
    return snapshot


async def refresh_snapshot_safe(
    db: AsyncSession,
    *,
    patient_id: str,
    as_of: date,
    source: str,
    bundle: Optional[PatientObservationBundle] = None,
) -> Optional[ClinicalStateSnapshot]:
    """Refreshes the snapshot inside the caller's transaction, inside a savepoint.

    For callers that are mid-transaction (the triage queue, the adaptive session). On SQLite
    a second session cannot write while the first holds a read transaction, and on any
    database a failure must roll back only the snapshot, never the caller's own work.
    """
    if triage_mode() == "off":
        return None
    try:
        async with db.begin_nested():
            return await refresh_snapshot(db, patient_id=patient_id, as_of=as_of, source=source, bundle=bundle)
    except Exception as exc:  # noqa: BLE001 - a stale snapshot must never fail the caller's work
        logger.warning("Clinical state snapshot refresh failed for patient %s: %s", patient_id, exc)
        return None


async def refresh_snapshot_isolated(
    *,
    patient_id: str,
    as_of: date,
    source: str,
    bundle: Optional[PatientObservationBundle] = None,
) -> Optional[ClinicalStateSnapshot]:
    """Refreshes the snapshot in its own session so a failure cannot touch the caller's work."""
    await ensure_pool_fresh()
    if triage_mode() == "off":
        return None
    try:
        async with async_session_maker() as session:
            snapshot = await refresh_snapshot(session, patient_id=patient_id, as_of=as_of, source=source, bundle=bundle)
            await session.commit()
            return snapshot
    except Exception as exc:  # noqa: BLE001 - a stale snapshot must never fail a check-in
        logger.warning("Clinical state snapshot refresh failed for patient %s: %s", patient_id, exc)
        return None


async def question_plan(
    db: AsyncSession,
    *,
    patient_id: str,
    as_of: date,
    candidate_codes: Sequence[str],
    names: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    """Ranks candidate questions by expected information gain (read-only; never raises)."""
    patient = await db.get(PatientProfile, patient_id)
    if patient is None:
        return {"questions": [], "recommended_order": [], "priority": {}, "stop_reason": "no_patient"}
    bundle = await load_patient_bundle(db, patient, as_of, clock_source="question_plan")
    _, ctx = DifferentialScreeningEngine.evaluate_patient_differential_with_context(
        patient_age=bundle.patient_age, straw_stage=bundle.straw_stage, daily_records=bundle.daily_records,
        bleeding_records=bundle.bleeding_records, verified_labs=bundle.verified_labs, total_recorded_days=None,
        amenorrhea_days=bundle.amenorrhea_days, today=as_of, lab_observations=bundle.lab_observations,
        surgical_history=bundle.surgical_history, active_medications=bundle.active_medications,
        force_tier_b=True,   # the ranking asks "what could this answer teach?", gate aside
    )
    return plan_questions(
        list(candidate_codes), ctx["rule_evaluations"], records=bundle.daily_records, today=as_of,
        suppressed_rules=ctx["suppressed_rules"], patient_age=bundle.patient_age, names=names,
        tier_a_codes=[ev["condition_code"] for ev in ctx["rule_evaluations"] if ev["is_tier_a"]],
        periods_stopped=normalize_straw_stage(bundle.straw_stage) in POSTMENOPAUSAL_STAGES,
    )


async def information_gain_priority(
    db: AsyncSession, patient_id: str, as_of: date, candidate_codes: Sequence[str], names: Optional[Dict[str, str]] = None
) -> Dict[str, float]:
    """The ranking as a code -> priority map, when the setting is on; otherwise empty (original order)."""
    switches = engine_switches.current()
    if not switches["engine"] or not switches["question_ranking"]:
        return {}
    try:
        return dict(await question_plan(db, patient_id=patient_id, as_of=as_of, candidate_codes=candidate_codes, names=names)["priority"])
    except Exception as exc:  # noqa: BLE001 - a ranking failure must never block a questionnaire
        logger.warning("Information-gain ranking failed for patient %s: %s", patient_id, exc)
        return {}


_background: set = set()


def schedule_snapshot_refresh(*, patient_id: str, as_of: date, source: str) -> None:
    """Refreshes the snapshot after the response has been sent.

    A check-in or a lab upload used to wait for the engine before answering. The engine is not
    needed for the response, so the refresh runs on its own; a failure is logged and swallowed.
    The task is kept in a set so it is not garbage-collected half-way.
    """
    task = asyncio.get_running_loop().create_task(
        refresh_snapshot_isolated(patient_id=patient_id, as_of=as_of, source=source)
    )
    _background.add(task)
    task.add_done_callback(_background.discard)


async def wait_for_background_refreshes() -> None:
    """Waits for every scheduled refresh to finish (tests, or a caller that needs the snapshot now)."""
    if _background:
        await asyncio.gather(*list(_background), return_exceptions=True)


async def load_triage_evidence(
    db: AsyncSession,
    patient_ids: Sequence[str],
    as_of: date,
) -> Dict[str, Dict[str, Any]]:
    """Triage evidence from every snapshot that is current for ``as_of``, in one query."""
    if not patient_ids or triage_mode() == "off":
        return {}
    rows = (
        await db.execute(
            select(ClinicalStateSnapshot).where(
                ClinicalStateSnapshot.patient_id.in_(list(patient_ids)),
                ClinicalStateSnapshot.as_of == as_of,
            )
        )
    ).scalars().all()
    return {row.patient_id: dict(row.triage_evidence or {}) for row in rows}
