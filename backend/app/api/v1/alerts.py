"""Anomaly alert management and appointment booking endpoints."""

from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from backend.app.core.database import gather_sessions, get_db
from backend.app.models import (
    User, PatientProfile, DoctorProfile, AnomalyAlert, AppointmentRequest, PatientDoctorAccess
)
from backend.app.schemas import (
    AnomalyAlertResponse, AppointmentRequestCreate, AppointmentRequestResponse
)
from backend.app.api.deps import get_current_user, patient_profile_of, doctor_profile_of
from backend.app.api.v1.panel_reads import linked_patients_with_users, patient_name_of

router = APIRouter()


@router.get("/", response_model=List[AnomalyAlertResponse])
async def list_alerts(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieves anomaly and red-flag alerts for the current patient or doctor."""
    if current_user.role == "patient":
        # The profile was read together with the user, so the alerts below are the only other round trip.
        patient = await patient_profile_of(db, current_user)
        if not patient:
            return []

        res = await db.execute(
            select(AnomalyAlert)
            .where(AnomalyAlert.patient_id == patient.id)
            .order_by(AnomalyAlert.created_at.desc())
        )
        return res.scalars().all()

    elif current_user.role == "doctor":
        doctor = await doctor_profile_of(db, current_user)
        if not doctor:
            return []

        active_patient_ids = select(PatientDoctorAccess.patient_id).where(
            PatientDoctorAccess.doctor_id == doctor.id,
            PatientDoctorAccess.status == "active",
        )
        res = await db.execute(
            select(AnomalyAlert)
            .where(AnomalyAlert.patient_id.in_(active_patient_ids))
            .order_by(AnomalyAlert.created_at.desc())
        )
        return res.scalars().all()

    return []


@router.post("/{alert_id}/acknowledge")
async def acknowledge_alert(
    alert_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Marks an anomaly alert as acknowledged by the patient or doctor."""
    res = await db.execute(select(AnomalyAlert).where(AnomalyAlert.id == alert_id))
    alert = res.scalars().first()
    if not alert:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found.")

    if current_user.role == "patient":
        p_res = await db.execute(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
        patient = p_res.scalars().first()
        if not patient or alert.patient_id != patient.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not authorized to acknowledge this alert.",
            )
        alert.is_acknowledged_by_patient = True
    elif current_user.role == "doctor":
        d_res = await db.execute(select(DoctorProfile).where(DoctorProfile.user_id == current_user.id))
        doctor = d_res.scalars().first()
        if not doctor:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Doctor profile not found.",
            )
        link_res = await db.execute(
            select(PatientDoctorAccess).where(
                PatientDoctorAccess.doctor_id == doctor.id,
                PatientDoctorAccess.patient_id == alert.patient_id,
                PatientDoctorAccess.status == "active",
            )
        )
        if not link_res.scalars().first():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not authorized to acknowledge this patient's alert.",
            )
        alert.is_acknowledged_by_doctor = True
    else:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to acknowledge alerts.",
        )

    await db.commit()
    return {"success": True, "message": "Alert marked as acknowledged."}


@router.post("/appointments", response_model=AppointmentRequestResponse)
async def request_appointment(
    payload: AppointmentRequestCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Allows patient to request a clinical appointment based on an anomaly alert or check-in."""
    if current_user.role != "patient":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only patients can request appointments.")

    p_res = await db.execute(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
    patient = p_res.scalars().first()
    if not patient:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Patient profile not found.")

    if payload.alert_id:
        alert_res = await db.execute(
            select(AnomalyAlert).where(AnomalyAlert.id == payload.alert_id)
        )
        linked_alert = alert_res.scalars().first()
        if not linked_alert:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Referenced alert not found.",
            )
        if linked_alert.patient_id != patient.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Referenced alert does not belong to this patient.",
            )

    # Find linked doctor
    link_res = await db.execute(
        select(PatientDoctorAccess).where(
            PatientDoctorAccess.patient_id == patient.id,
            PatientDoctorAccess.status == "active",
        )
    )
    link = link_res.scalars().first()
    if not link:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You must be linked to a doctor via their practice code before booking an appointment.",
        )

    appt = AppointmentRequest(
        patient_id=patient.id,
        doctor_id=link.doctor_id,
        alert_id=payload.alert_id,
        requested_date=payload.requested_date,
        reason=payload.reason,
        status="pending",
    )
    db.add(appt)
    await db.commit()

    return AppointmentRequestResponse(
        id=appt.id,
        patient_id=patient.id,
        patient_name=current_user.full_name,
        doctor_id=link.doctor_id,
        requested_date=appt.requested_date,
        reason=appt.reason,
        status=appt.status,
        created_at=appt.created_at,
    )


@router.get("/appointments")
async def list_appointments(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Lists appointments for either the patient or the attending doctor."""
    if current_user.role == "patient":
        # The profile was read together with the user, so the appointments below are the only other round trip.
        patient = await patient_profile_of(db, current_user)
        if not patient:
            return []

        res = await db.execute(
            select(AppointmentRequest)
            .where(AppointmentRequest.patient_id == patient.id)
            .order_by(AppointmentRequest.created_at.desc())
        )
        appts = res.scalars().all()
        return [
            {
                "id": a.id,
                "doctor_id": a.doctor_id,
                "requested_date": a.requested_date,
                "reason": a.reason,
                "status": a.status,
                "meeting_link": a.meeting_link,
                "doctor_notes": a.doctor_notes,
                "created_at": a.created_at,
            }
            for a in appts
        ]

    elif current_user.role == "doctor":
        doctor = await doctor_profile_of(db, current_user)
        if not doctor:
            return []

        active_patient_ids = select(PatientDoctorAccess.patient_id).where(
            PatientDoctorAccess.doctor_id == doctor.id,
            PatientDoctorAccess.status == "active",
        )
        # The appointments and the patients they name do not depend on each other, so they are
        # asked at the same time instead of one after the other. Each patient's user comes in the
        # same SELECT as the patient (panel_reads.linked_patients_with_users).
        async def read_appointments(session: AsyncSession):
            return (await session.execute(
                select(AppointmentRequest)
                .where(
                    AppointmentRequest.doctor_id == doctor.id,
                    AppointmentRequest.patient_id.in_(active_patient_ids),
                )
                .order_by(AppointmentRequest.created_at.desc())
            )).scalars().all()

        appts, patients = await gather_sessions(
            read_appointments,
            lambda session: linked_patients_with_users(session, doctor.id),
        )
        return [
            {
                "id": a.id,
                "patient_id": a.patient_id,
                "patient_name": patient_name_of(patients, a.patient_id),
                "requested_date": a.requested_date,
                "reason": a.reason,
                "status": a.status,
                "meeting_link": a.meeting_link,
                "doctor_notes": a.doctor_notes,
                "created_at": a.created_at,
            }
            for a in appts
        ]

    return []
