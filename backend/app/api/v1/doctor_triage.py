"""API endpoints for Doctor Follow-up Prioritisation & Triage Queue."""

from datetime import date
from typing import Optional
import asyncio
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from backend.app.core.database import gather_sessions, get_db
from backend.app.models import (
    User, DoctorProfile, DoctorPrioritisationTask, AlertFeedback, AnomalyAlert,
    ClinicalStateSnapshot, PatientDoctorAccess,
)
from backend.app.api.deps import get_current_user, get_current_doctor
from backend.app.api.v1.panel_reads import linked_patients_with_users
from backend.app.services.feedback_service import evidence_for, load_feedback_summary, record_feedback
from backend.app.services.prioritisation_service import PatientPrioritisationService

router = APIRouter()


class PriorityOverrideRequest(BaseModel):
    override_tier: str = Field(..., pattern="^(urgent_clinical|clinical_attention|administrative_followup|routine)$")
    override_notes: str = Field(..., min_length=3, max_length=1000)


class StatusUpdateRequest(BaseModel):
    status: str = Field(..., pattern="^(pending|reviewed|acknowledged|resolved)$")


@router.get("/queue")
async def get_triage_queue(
    tier_filter: Optional[str] = Query(None),
    doctor: DoctorProfile = Depends(get_current_doctor),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieves ranked doctor triage queue with linked patient info, transparent scores, and evidence."""
    # The queue is built from this doctor's active patients. Their profiles (each with its user,
    # in one SELECT) are only needed to build the response, so they are read while the queue
    # refreshes, beside its first query, instead of one after the other on the request's session.
    # The profiles are looked up by id below, so the order of the rows does not matter.
    profiles_fetch = asyncio.ensure_future(
        gather_sessions(lambda session: linked_patients_with_users(session, doctor.id))
    )
    tasks = await PatientPrioritisationService.refresh_doctor_triage_queue(db, doctor.id)
    patients_map = (await profiles_fetch)[0]

    results = []
    for t in tasks:
        if tier_filter and t.priority_tier != tier_filter:
            continue
        p = patients_map.get(t.patient_id)
        results.append({
            "task_id": t.id,
            "patient_id": t.patient_id,
            "patient_name": p.user.full_name if p and p.user else "Patient",
            "patient_age": (date.today().year - p.birth_year) if p and p.birth_year else 48,
            "straw_stage": p.straw_stage if p else "unknown",
            "priority_tier": t.priority_tier,
            "priority_score": t.priority_score,
            "status": t.status,
            "override_tier": t.override_tier,
            "override_notes": t.override_notes,
            "reasons": t.reasons,
            "unified_evaluation": getattr(t, "_unified_evaluation", None),
            "created_at": t.created_at.isoformat() if t.created_at else None,
            "updated_at": t.updated_at.isoformat() if t.updated_at else None,
        })

    return results


@router.post("/task/{task_id}/override")
async def override_task_priority(
    task_id: str,
    override_req: PriorityOverrideRequest,
    doctor: DoctorProfile = Depends(get_current_doctor),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Allows clinician to override triage tier with justification."""
    try:
        updated = await PatientPrioritisationService.override_patient_priority(
            db,
            task_id=task_id,
            doctor_id=doctor.id,
            override_tier=override_req.override_tier,
            override_notes=override_req.override_notes,
        )
        return {
            "success": True,
            "task_id": updated.id,
            "new_priority_tier": updated.priority_tier,
            "override_tier": updated.override_tier,
            "override_notes": updated.override_notes,
        }
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.post("/task/{task_id}/status")
async def update_task_status(
    task_id: str,
    status_req: StatusUpdateRequest,
    doctor: DoctorProfile = Depends(get_current_doctor),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Updates the status of a prioritisation task (e.g. reviewed, acknowledged, resolved)."""
    res = await db.execute(
        select(DoctorPrioritisationTask).where(
            DoctorPrioritisationTask.id == task_id,
            DoctorPrioritisationTask.doctor_id == doctor.id,
        )
    )
    task = res.scalar_one_or_none()
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Triage task not found.")

    task.status = status_req.status
    await db.commit()
    return {"success": True, "task_id": task.id, "status": task.status}


class FeedbackRequest(BaseModel):
    patient_id: str
    condition_code: str = Field(..., min_length=1, max_length=64)
    outcome: str = Field(..., pattern="^(confirmed|ruled_out|not_applicable|false_alarm)$")
    alert_id: Optional[str] = None
    notes: Optional[str] = Field(default=None, max_length=1000)


async def _require_link(db: AsyncSession, doctor_id: str, patient_id: str) -> None:
    link = (
        await db.execute(
            select(PatientDoctorAccess).where(
                PatientDoctorAccess.doctor_id == doctor_id,
                PatientDoctorAccess.patient_id == patient_id,
                PatientDoctorAccess.status == "active",
            )
        )
    ).scalars().first()
    if not link:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to give feedback for this patient.")


@router.post("/feedback", status_code=status.HTTP_201_CREATED)
async def submit_feedback(
    payload: FeedbackRequest,
    doctor: DoctorProfile = Depends(get_current_doctor),
    db: AsyncSession = Depends(get_db),
):
    """Records a clinician's verdict on one flagged condition.

    What the model said at the time is stored from the latest snapshot, so each verdict is a
    labelled example. Giving a new verdict for the same alert replaces the earlier one.
    """
    await _require_link(db, doctor.id, payload.patient_id)
    if payload.alert_id:
        alert = (
            await db.execute(select(AnomalyAlert).where(AnomalyAlert.id == payload.alert_id))
        ).scalars().first()
        if alert is None or alert.patient_id != payload.patient_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found for this patient.")

    snapshot = (
        await db.execute(
            select(ClinicalStateSnapshot).where(ClinicalStateSnapshot.patient_id == payload.patient_id)
        )
    ).scalars().first()
    evidence = evidence_for(snapshot.payload if snapshot else None, payload.condition_code)

    row = await record_feedback(
        db, patient_id=payload.patient_id, doctor_id=doctor.id, condition_code=payload.condition_code,
        outcome=payload.outcome, alert_id=payload.alert_id, notes=payload.notes, evidence=evidence,
    )
    await db.commit()
    return {
        "feedback_id": row.id,
        "outcome": row.outcome,
        "evidence_recorded": bool(evidence),
        "learning": await load_feedback_summary(db, patient_ids=[payload.patient_id], doctor_id=doctor.id),
    }


@router.get("/feedback")
async def list_feedback(
    patient_id: Optional[str] = Query(default=None),
    doctor: DoctorProfile = Depends(get_current_doctor),
    db: AsyncSession = Depends(get_db),
):
    """The caller's own verdicts, and what the model has learned from them so far."""
    if patient_id:
        await _require_link(db, doctor.id, patient_id)
        patient_ids = [patient_id]
    else:
        patient_ids = [
            link.patient_id for link in (await db.execute(
                select(PatientDoctorAccess).where(
                    PatientDoctorAccess.doctor_id == doctor.id, PatientDoctorAccess.status == "active"
                )
            )).scalars().all()
        ]
    summary = await load_feedback_summary(db, patient_ids=patient_ids, doctor_id=doctor.id)
    query = select(AlertFeedback).where(AlertFeedback.doctor_id == doctor.id)
    if patient_id:
        query = query.where(AlertFeedback.patient_id == patient_id)
    rows = (await db.execute(query.order_by(AlertFeedback.created_at.desc()))).scalars().all()
    return {
        "items": [
            {
                "id": row.id, "patient_id": row.patient_id, "alert_id": row.alert_id,
                "condition_code": row.condition_code, "outcome": row.outcome, "notes": row.notes,
                "created_at": row.created_at.isoformat() if row.created_at else None,
            }
            for row in rows
        ],
        "learning": summary,
    }
