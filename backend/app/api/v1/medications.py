"""Patient medication and HRT adherence endpoints."""

from datetime import datetime, date, timedelta, timezone
from typing import List, Dict, Any, Optional
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, delete
from sqlalchemy.orm import selectinload
from pydantic import BaseModel

from backend.app.core.database import get_db
from backend.app.models import User, PatientProfile, DoctorProfile, PatientDoctorAccess, PatientMedication, MedicationLog
from backend.app.analytics.patient_bundle import invalidate_patient_records
from backend.app.api.deps import get_current_user, get_current_patient

router = APIRouter()


class MedicationCreate(BaseModel):
    name: str
    dosage: str
    frequency: str = "daily"  # daily, nightly, weekly, biweekly
    category: str = "hrt"  # hrt, supplement, thyroid, bone_density, other
    instructions: Optional[str] = None


@router.get("/")
async def list_medications(
    patient_id: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Lists medications and today's taken status for patient or reviewing doctor."""
    target_patient_id: Optional[str] = None

    if current_user.role == "patient":
        p_res = await db.execute(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
        p = p_res.scalars().first()
        if not p:
            raise HTTPException(status_code=404, detail="Patient profile not found.")
        target_patient_id = p.id
    elif current_user.role == "doctor":
        if not patient_id:
            raise HTTPException(status_code=400, detail="patient_id is required for clinician lookup.")
        d_res = await db.execute(select(DoctorProfile).where(DoctorProfile.user_id == current_user.id))
        doctor = d_res.scalars().first()
        if not doctor:
            raise HTTPException(status_code=404, detail="Doctor profile not found.")
        access_res = await db.execute(
            select(PatientDoctorAccess).where(
                PatientDoctorAccess.doctor_id == doctor.id,
                PatientDoctorAccess.patient_id == patient_id,
                PatientDoctorAccess.status == "active",
            )
        )
        if not access_res.scalars().first():
            raise HTTPException(status_code=403, detail="Not authorized to access this patient's records.")
        target_patient_id = patient_id
    else:
        raise HTTPException(status_code=403, detail="Not authorized to access medications.")

    today = date.today()

    # Query active medications
    meds_res = await db.execute(
        select(PatientMedication)
        .where(
            PatientMedication.patient_id == target_patient_id,
            PatientMedication.is_active == True,
        )
        .order_by(PatientMedication.created_at.asc())
    )
    medications = meds_res.scalars().all()

    # Query today's logs
    logs_res = await db.execute(
        select(MedicationLog).where(
            MedicationLog.patient_id == target_patient_id,
            MedicationLog.log_date == today,
        )
    )
    taken_med_ids = {log.medication_id for log in logs_res.scalars().all() if log.taken}

    results = []
    for m in medications:
        results.append({
            "id": m.id,
            "name": m.name,
            "dosage": m.dosage,
            "frequency": m.frequency,
            "category": m.category,
            "instructions": m.instructions,
            "taken_today": m.id in taken_med_ids,
            "created_at": m.created_at.isoformat(),
        })

    return results


@router.post("/")
async def create_medication(
    payload: MedicationCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Adds a prescribed medication or daily supplement to patient routine."""
    if current_user.role != "patient":
        raise HTTPException(status_code=403, detail="Only patients can add medications.")

    p_res = await db.execute(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
    patient = p_res.scalars().first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient profile not found.")

    med = PatientMedication(
        patient_id=patient.id,
        name=payload.name,
        dosage=payload.dosage,
        frequency=payload.frequency,
        category=payload.category,
        instructions=payload.instructions,
        is_active=True,
    )
    db.add(med)
    await db.commit()
    invalidate_patient_records(str(patient.id))
    await db.refresh(med)

    return {
        "id": med.id,
        "name": med.name,
        "dosage": med.dosage,
        "frequency": med.frequency,
        "category": med.category,
        "instructions": med.instructions,
        "taken_today": False,
    }


@router.post("/{medication_id}/toggle")
async def toggle_medication_taken(
    medication_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Toggles today's taken status for a medication."""
    if current_user.role != "patient":
        raise HTTPException(status_code=403, detail="Only patients can toggle medications.")

    p_res = await db.execute(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
    patient = p_res.scalars().first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient profile not found.")

    med_res = await db.execute(
        select(PatientMedication).where(PatientMedication.id == medication_id)
    )
    med = med_res.scalars().first()
    if not med:
        raise HTTPException(status_code=404, detail="Medication not found.")
    if med.patient_id != patient.id:
        raise HTTPException(status_code=403, detail="Not authorized to modify this medication.")

    today = date.today()

    log_res = await db.execute(
        select(MedicationLog).where(
            MedicationLog.medication_id == medication_id,
            MedicationLog.patient_id == patient.id,
            MedicationLog.log_date == today,
        )
    )
    existing_log = log_res.scalars().first()

    if existing_log:
        await db.delete(existing_log)
        await db.commit()
        invalidate_patient_records(str(patient.id))
        return {"medication_id": medication_id, "taken_today": False}
    else:
        new_log = MedicationLog(
            medication_id=medication_id,
            patient_id=patient.id,
            log_date=today,
            taken=True,
        )
        db.add(new_log)
        await db.commit()
        invalidate_patient_records(str(patient.id))
        return {"medication_id": medication_id, "taken_today": True}


@router.delete("/{medication_id}")
async def delete_medication(
    medication_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Deactivates a medication from routine."""
    if current_user.role != "patient":
        raise HTTPException(status_code=403, detail="Only patients can remove medications.")

    p_res = await db.execute(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
    patient = p_res.scalars().first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient profile not found.")

    med_res = await db.execute(
        select(PatientMedication).where(PatientMedication.id == medication_id)
    )
    med = med_res.scalars().first()
    if not med:
        raise HTTPException(status_code=404, detail="Medication not found.")
    if med.patient_id != patient.id:
        raise HTTPException(status_code=403, detail="Not authorized to delete this medication.")

    med.is_active = False
    await db.commit()
    invalidate_patient_records(str(patient.id))
    return {"success": True, "message": "Medication removed from active routine."}


@router.get("/adherence")
async def get_adherence_stats(
    patient_id: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Computes real 30-day compliance rate percentage and consecutive daily streak."""
    target_patient_id: Optional[str] = None
    if current_user.role == "patient":
        p_res = await db.execute(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
        p = p_res.scalars().first()
        target_patient_id = p.id if p else None
    elif current_user.role == "doctor":
        if not patient_id:
            raise HTTPException(status_code=400, detail="patient_id is required for clinician lookup.")
        d_res = await db.execute(select(DoctorProfile).where(DoctorProfile.user_id == current_user.id))
        doctor = d_res.scalars().first()
        if not doctor:
            raise HTTPException(status_code=404, detail="Doctor profile not found.")
        access_res = await db.execute(
            select(PatientDoctorAccess).where(
                PatientDoctorAccess.doctor_id == doctor.id,
                PatientDoctorAccess.patient_id == patient_id,
                PatientDoctorAccess.status == "active",
            )
        )
        if not access_res.scalars().first():
            raise HTTPException(status_code=403, detail="Not authorized to access this patient's records.")
        target_patient_id = patient_id
    else:
        raise HTTPException(status_code=403, detail="Not authorized to access medication adherence.")

    empty_payload = {
        "adherence_pct": None,
        "adherence_rate_pct": None,
        "streak_days": 0,
        "active_medications_count": 0,
        "total_active_medications": 0,
        "taken_today_count": 0,
        "logs_last_30d": 0,
        "total_doses_logged": 0,
    }

    if not target_patient_id:
        return empty_payload

    meds_res = await db.execute(
        select(PatientMedication).where(
            PatientMedication.patient_id == target_patient_id,
            PatientMedication.is_active == True,
        )
    )
    active_meds = meds_res.scalars().all()
    active_count = len(active_meds)

    if active_count == 0:
        return empty_payload

    active_med_ids = [m.id for m in active_meds]
    today = date.today()
    window_start = today - timedelta(days=29)

    logs_res = await db.execute(
        select(MedicationLog).where(
            MedicationLog.patient_id == target_patient_id,
            MedicationLog.medication_id.in_(active_med_ids),
            MedicationLog.taken == True,
            MedicationLog.log_date <= today,
        )
    )
    taken_logs = logs_res.scalars().all()

    logs_30d_pairs = {
        (log.medication_id, log.log_date)
        for log in taken_logs
        if window_start <= log.log_date <= today
    }
    logs_last_30d = len(logs_30d_pairs)
    taken_today_count = len(
        {med_id for med_id, log_dt in logs_30d_pairs if log_dt == today}
    )

    scheduled_30 = active_count * 30
    adherence_pct = (
        min(100.0, round((logs_last_30d / scheduled_30) * 100.0, 1))
        if logs_last_30d > 0
        else 0.0
    )

    # Real consecutive daily streak ending today (or yesterday if not yet taken today)
    taken_dates = {log.log_date for log in taken_logs}
    if today in taken_dates:
        cursor: Optional[date] = today
    elif (today - timedelta(days=1)) in taken_dates:
        cursor = today - timedelta(days=1)
    else:
        cursor = None

    streak_days = 0
    while cursor is not None and cursor in taken_dates:
        streak_days += 1
        cursor -= timedelta(days=1)

    return {
        "adherence_pct": adherence_pct,
        "adherence_rate_pct": adherence_pct,
        "streak_days": streak_days,
        "active_medications_count": active_count,
        "total_active_medications": active_count,
        "taken_today_count": taken_today_count,
        "logs_last_30d": logs_last_30d,
        "total_doses_logged": logs_last_30d,
    }
