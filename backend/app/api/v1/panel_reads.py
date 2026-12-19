"""Reads shared by the endpoints that show a doctor their panel of patients.

The overview, the patient list, the inbox, the appointments and the triage queue all start from
the same thing: this doctor's active links and the patients behind them. Loading each patient,
and then each patient's user, used to take two statements after the links. Both are lookups by
id, so they are read here in one statement and kept in maps. Nothing in this module decides
anything: callers get the same rows they got before.
"""

from typing import Dict, List, Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from backend.app.models import AnomalyAlert, PatientDoctorAccess, PatientProfile


async def linked_patients_with_users(session: AsyncSession, doctor_id: str) -> Dict[str, PatientProfile]:
    """This doctor's active patients, each with its user, in one SELECT, by patient id.

    The user is joined into the statement (a left join on a unique column, so still one row per
    patient). The rows are looked up by id, so their order does not matter.
    """
    rows = (await session.execute(
        select(PatientProfile)
        .where(PatientProfile.id.in_(
            select(PatientDoctorAccess.patient_id).where(
                PatientDoctorAccess.doctor_id == doctor_id,
                PatientDoctorAccess.status == "active",
            )
        ))
        .options(joinedload(PatientProfile.user, innerjoin=False))
    )).scalars().all()
    return {patient.id: patient for patient in rows}


def patient_name_of(patients: Dict[str, PatientProfile], patient_id: str) -> str:
    """The patient's full name, or "Patient" when there is no profile or no user for it."""
    patient = patients.get(patient_id)
    if patient is None or patient.user is None:
        return "Patient"
    return patient.user.full_name


async def alerts_of(session: AsyncSession, patient_ids: Sequence[str]) -> Dict[str, List[AnomalyAlert]]:
    """The alerts of these patients, by patient id, in the order the database returns them.

    This is the statement the ``alerts`` relationship was loaded with (``selectinload``), so
    each patient's alerts come back in the same order as before.
    """
    if not patient_ids:
        return {}
    rows = (await session.execute(
        select(AnomalyAlert).where(AnomalyAlert.patient_id.in_(list(patient_ids)))
    )).scalars().all()
    by_patient: Dict[str, List[AnomalyAlert]] = {}
    for alert in rows:
        by_patient.setdefault(alert.patient_id, []).append(alert)
    return by_patient


async def active_links(session: AsyncSession, doctor_id: str) -> List[PatientDoctorAccess]:
    """The doctor's active links, in the order the database returns them (no order is asked for)."""
    return (await session.execute(
        select(PatientDoctorAccess).where(
            PatientDoctorAccess.doctor_id == doctor_id,
            PatientDoctorAccess.status == "active",
        )
    )).scalars().all()
