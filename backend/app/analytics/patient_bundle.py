"""One input, one clock: the observation bundle every clinical engine consumes.

Each calling path used to load patient data with its own copy of the loader and its own
idea of "today" (the server's calendar date on check-in, lab upload and the adaptive
questionnaire; the client's timezone date on the overview endpoints). This module is the
single place that assembles a patient's longitudinal data and pins it to an explicit
patient-local ``as_of`` date, so every engine sees the same inputs and the same clock.

Pure logic lives in ``build_patient_bundle``; database access lives in ``load_patient_bundle``.
Nothing here is learned or random: identical inputs produce an identical bundle.
"""

from __future__ import annotations

from __future__ import annotations

import asyncio
import time
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.database import gather_sessions
from backend.app.models import (
    Assessment,
    BleedingRecord,
    LabAnalyte,
    LabReport,
    PatientMedication,
    PatientProfile,
    Response,
)


def resolve_as_of(client_date: Optional[date] = None, tz: Optional[str] = None) -> Tuple[date, str]:
    """Returns the patient-local evaluation date and a label saying where it came from.

    Precedence: an explicit client date, else today's date in the client's IANA timezone,
    else today's UTC date. An unknown timezone falls back to UTC instead of failing.
    """
    if client_date is not None:
        return client_date, "client_date"
    if tz:
        try:
            return datetime.now(ZoneInfo(tz)).date(), f"tz:{tz}"
        except Exception:
            pass
    return datetime.now(timezone.utc).date(), "utc"


@dataclass
class PatientObservationBundle:
    """Everything the clinical engines need about one patient, frozen at one date.

    ``as_of`` is the patient-local date every window is measured against. Callers must
    supply it; nothing in the engines may fall back to the server clock once a bundle exists.
    """

    patient_id: str
    as_of: date
    patient_age: int
    straw_stage: str
    daily_records: List[Dict[str, Any]] = field(default_factory=list)
    bleeding_records: List[Dict[str, Any]] = field(default_factory=list)
    verified_labs: Dict[str, float] = field(default_factory=dict)
    lab_observations: List[Dict[str, Any]] = field(default_factory=list)
    active_medications: List[Any] = field(default_factory=list)
    surgical_history: Dict[str, Any] = field(default_factory=dict)
    amenorrhea_days: int = 0
    lifetime_complete_days: Optional[int] = None
    clock_source: str = "explicit"

    def __post_init__(self) -> None:
        if not isinstance(self.as_of, date):
            raise TypeError(f"as_of must be a date, got {type(self.as_of).__name__}")


def build_patient_bundle(
    *,
    patient_id: str,
    as_of: date,
    patient_age: int,
    straw_stage: str = "",
    daily_records: Optional[List[Dict[str, Any]]] = None,
    bleeding_records: Optional[List[Dict[str, Any]]] = None,
    verified_labs: Optional[Dict[str, float]] = None,
    lab_observations: Optional[List[Dict[str, Any]]] = None,
    active_medications: Optional[List[Any]] = None,
    surgical_history: Optional[Dict[str, Any]] = None,
    amenorrhea_days: int = 0,
    lifetime_complete_days: Optional[int] = None,
    clock_source: str = "explicit",
) -> PatientObservationBundle:
    """Validates and copies raw engine inputs into one bundle (pure; no database access)."""
    records = [dict(r) for r in (daily_records or []) if isinstance(r, dict)]
    bleeding = [dict(r) for r in (bleeding_records or []) if isinstance(r, dict)]
    observations = [dict(o) for o in (lab_observations or []) if isinstance(o, dict)]
    return PatientObservationBundle(
        patient_id=str(patient_id),
        as_of=as_of,
        patient_age=int(patient_age),
        straw_stage=straw_stage or "",
        daily_records=records,
        bleeding_records=bleeding,
        verified_labs=dict(verified_labs or {}),
        lab_observations=observations,
        active_medications=list(active_medications or []),
        surgical_history=dict(surgical_history or {}),
        amenorrhea_days=max(0, int(amenorrhea_days or 0)),
        lifetime_complete_days=(
            max(0, int(lifetime_complete_days)) if lifetime_complete_days is not None else None
        ),
        clock_source=clock_source,
    )


# ---------------------------------------------------------------------------------------------
# Fetched once, shared by every endpoint that needs the same patient at the same moment
# ---------------------------------------------------------------------------------------------

RECORDS_TTL_SECONDS = 10.0
_records_cache: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_records_inflight: Dict[str, "asyncio.Task[Dict[str, Any]]"] = {}


def invalidate_patient_records(patient_id: str) -> None:
    """Call after anything writes a patient's check-ins, bleeding, labs or medications."""
    _records_cache.pop(str(patient_id), None)


async def _read_responses(session: AsyncSession, patient_id: str):
    return (
        await session.execute(
            select(
                Response.question_code, Response.intensity, Response.notes,
                Assessment.assessment_date, Assessment.id, Assessment.completed_at,
            )
            .join(Assessment, Response.assessment_id == Assessment.id)
            .where(Assessment.patient_id == patient_id)
            .order_by(Assessment.assessment_date.asc(), Assessment.completed_at.asc())
        )
    ).all()


async def _read_bleeding(session: AsyncSession, patient_id: str):
    return (
        await session.execute(
            select(BleedingRecord)
            .where(BleedingRecord.patient_id == patient_id)
            .order_by(BleedingRecord.record_date.asc(), BleedingRecord.created_at.asc())
        )
    ).scalars().all()


async def _read_labs(session: AsyncSession, patient_id: str):
    return (
        await session.execute(
            select(LabAnalyte, LabReport.report_date, LabReport.created_at)
            .join(LabReport, LabAnalyte.lab_report_id == LabReport.id)
            .where(LabReport.patient_id == patient_id, LabAnalyte.is_verified_by_user == True)  # noqa: E712
            .order_by(LabReport.report_date.asc().nulls_first(), LabReport.created_at.asc())
        )
    ).all()


async def _read_medications(session: AsyncSession, patient_id: str):
    return (
        await session.execute(
            select(PatientMedication).where(
                PatientMedication.patient_id == patient_id,
                PatientMedication.is_active == True,  # noqa: E712
            )
        )
    ).scalars().all()


async def _read_longitudinal_records(patient_id: str) -> Dict[str, Any]:
    """Four reads, one round trip: each query to a remote database costs about 200 ms, so they
    are run at the same time rather than one after the other. Only plain data is kept."""
    resp_rows, bleeding_rows, lab_rows, medication_rows = await gather_sessions(
        lambda session: _read_responses(session, patient_id),
        lambda session: _read_bleeding(session, patient_id),
        lambda session: _read_labs(session, patient_id),
        lambda session: _read_medications(session, patient_id),
    )
    return {
        "daily_records": [
            {
                "question_code": question_code,
                "intensity": intensity,
                "notes": notes,
                "date": str(assessment_date),
                "assessment_id": assessment_id,
                "completed_at": completed_at,
            }
            for question_code, intensity, notes, assessment_date, assessment_id, completed_at in resp_rows
        ],
        "bleeding_records": [
            {
                "status": b.status,
                "duration_days": b.duration_days,
                "has_clots": b.has_clots,
                "basal_body_temp": b.basal_body_temp,
                "pelvic_pain_intensity": b.pelvic_pain_intensity,
                "record_date": str(b.record_date),
            }
            for b in bleeding_rows
        ],
        "verified_labs": {analyte.analyte_name: analyte.numeric_value for analyte, _, _ in lab_rows},
        "lab_observations": [
            {
                "analyte_name": analyte.analyte_name,
                "numeric_value": analyte.numeric_value,
                "unit": analyte.unit,
                "report_date": report_date,
                "created_at": created_at,
            }
            for analyte, report_date, created_at in lab_rows
        ],
        "medications": [
            {
                "name": m.name, "dosage": m.dosage, "frequency": m.frequency, "category": m.category,
                "is_active": m.is_active, "created_at": m.created_at,
            }
            for m in medication_rows
        ],
    }


async def load_longitudinal_records(patient_id: str) -> Dict[str, Any]:
    """A patient's check-ins, bleeding, labs and active medications, fetched once and shared.

    The dashboard asks five endpoints at once and each needs these same records. The first
    request fetches them; the others wait on that fetch instead of repeating it. An entry
    lives a few seconds and is dropped the moment the patient's data is written
    (``invalidate_patient_records``).
    """
    key = str(patient_id)
    hit = _records_cache.get(key)
    if hit and hit[0] > time.monotonic():
        return hit[1]
    pending = _records_inflight.get(key)
    if pending is None:
        pending = asyncio.get_running_loop().create_task(_read_longitudinal_records(key))
        _records_inflight[key] = pending
        pending.add_done_callback(lambda _task, k=key: _records_inflight.pop(k, None))
    records = await asyncio.shield(pending)
    _records_cache[key] = (time.monotonic() + RECORDS_TTL_SECONDS, records)
    return records


async def load_patient_bundle(
    db: AsyncSession, patient: PatientProfile, as_of: date, *, clock_source: str = "explicit"
) -> PatientObservationBundle:
    """Assembles the bundle for one patient.

    ``db`` is accepted for callers that already hold a session; the reads themselves go through
    ``load_longitudinal_records`` so that parallel requests share one fetch.
    """
    records = await load_longitudinal_records(patient.id)
    surgical_history = patient.surgical_history if isinstance(patient.surgical_history, dict) else {}
    return build_patient_bundle(
        patient_id=patient.id,
        as_of=as_of,
        patient_age=as_of.year - patient.birth_year,
        straw_stage=patient.straw_stage or "",
        daily_records=records["daily_records"],
        bleeding_records=records["bleeding_records"],
        verified_labs=records["verified_labs"],
        lab_observations=records["lab_observations"],
        active_medications=list(records["medications"]) + list(patient.current_medications or []),
        surgical_history=surgical_history,
        amenorrhea_days=int(surgical_history.get("amenorrhea_days") or 0),
        clock_source=clock_source,
    )
