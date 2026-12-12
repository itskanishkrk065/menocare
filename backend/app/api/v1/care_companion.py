"""Phase 4: My Care Companion — Doctor Questions, Consultation Preparation & Explicit Sharing."""

from datetime import date, datetime, timedelta, timezone
from typing import Optional, Dict, Any, List
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.app.core.database import get_db
from backend.app.api.deps import get_current_user, get_current_patient
from backend.app.models import (
    User,
    PatientProfile,
    DoctorProfile,
    PatientDoctorAccess,
    AppointmentRequest,
    Assessment,
    BleedingRecord,
    PatientMedication,
    MedicationLog,
    AnomalyAlert,
    ClinicalReport,
    PatientPersonalisationProfile,
    PatientPersonalGoal,
    PatientJournalEntry,
    PatientDoctorQuestion,
    PatientConsultationPrep,
    PatientDoctorMessage,
    AuditLog,
)
from backend.app.analytics.overview_summary import build_patient_overview_payload
from backend.app.schemas import (
    DoctorQuestionCreate,
    DoctorQuestionUpdate,
    DoctorQuestionResponse,
    ConsultationPrepPreviewRequest,
    ConsultationPrepSaveRequest,
    ConsultationPrepShareRequest,
    ConsultationPrepResponse,
    QuestionStatus,
)

router = APIRouter()


@router.get("/overview")
async def get_care_companion_overview(
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Aggregates upcoming/past appointments, linked doctor, questions, meds, and saved preps."""
    link_res = await db.execute(
        select(PatientDoctorAccess)
        .where(PatientDoctorAccess.patient_id == patient.id, PatientDoctorAccess.status == "active")
        .options(selectinload(PatientDoctorAccess.doctor).selectinload(DoctorProfile.user))
    )
    active_link = link_res.scalars().first()
    linked_doctor = None
    if active_link and active_link.doctor and active_link.doctor.user:
        linked_doctor = {
            "id": active_link.doctor.id,
            "name": active_link.doctor.user.full_name,
            "specialty": active_link.doctor.specialty,
            "clinic_name": active_link.doctor.clinic_name,
        }

    appt_res = await db.execute(
        select(AppointmentRequest)
        .where(AppointmentRequest.patient_id == patient.id)
        .options(selectinload(AppointmentRequest.doctor).selectinload(DoctorProfile.user))
        .order_by(AppointmentRequest.created_at.desc())
    )
    appointments = [
        {
            "id": a.id,
            "doctor_id": a.doctor_id,
            "doctor_name": a.doctor.user.full_name if a.doctor and a.doctor.user else "Care Team",
            "requested_date": a.requested_date.isoformat() if a.requested_date else None,
            "reason": a.reason,
            "status": a.status,
            "created_at": a.created_at.isoformat(),
        }
        for a in appt_res.scalars().all()
    ]

    q_res = await db.execute(
        select(PatientDoctorQuestion)
        .where(PatientDoctorQuestion.patient_id == patient.id)
        .order_by(PatientDoctorQuestion.created_at.desc())
    )
    questions = list(q_res.scalars().all())

    med_res = await db.execute(
        select(PatientMedication)
        .where(PatientMedication.patient_id == patient.id, PatientMedication.is_active == True)
    )
    medications = [
        {
            "id": m.id,
            "name": m.name,
            "dosage": m.dosage,
            "frequency": m.frequency,
            "category": m.category,
            "instructions": m.instructions,
        }
        for m in med_res.scalars().all()
    ]

    rep_res = await db.execute(
        select(ClinicalReport)
        .where(ClinicalReport.patient_id == patient.id)
        .order_by(ClinicalReport.created_at.desc())
        .limit(5)
    )
    reports = [
        {
            "id": r.id,
            "start_date": r.start_date.isoformat(),
            "end_date": r.end_date.isoformat(),
            "created_at": r.created_at.isoformat(),
        }
        for r in rep_res.scalars().all()
    ]

    return {
        "linked_doctor": linked_doctor,
        "appointments": appointments,
        "unanswered_questions_count": sum(1 for q in questions if q.status == "unanswered"),
        "discussed_questions_count": sum(1 for q in questions if q.status == "discussed"),
        "active_medications": medications,
        "recent_reports": reports,
    }


@router.get("/questions", response_model=list[DoctorQuestionResponse])
async def list_doctor_questions(
    status_filter: Optional[QuestionStatus] = Query(default=None, alias="status"),
    category: Optional[str] = Query(default=None, max_length=64),
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Lists the authenticated patient's saved questions for her doctor."""
    stmt = select(PatientDoctorQuestion).where(PatientDoctorQuestion.patient_id == patient.id)
    if status_filter:
        stmt = stmt.where(PatientDoctorQuestion.status == status_filter)
    if category:
        stmt = stmt.where(PatientDoctorQuestion.category == category)
    stmt = stmt.order_by(PatientDoctorQuestion.created_at.desc())
    res = await db.execute(stmt)
    return list(res.scalars().all())


@router.post("/questions", response_model=DoctorQuestionResponse, status_code=status.HTTP_201_CREATED)
async def create_doctor_question(
    payload: DoctorQuestionCreate,
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Creates a personal question for a doctor consultation (from manual entry or existing item)."""
    if payload.journal_entry_id:
        j_res = await db.execute(
            select(PatientJournalEntry).where(
                PatientJournalEntry.id == payload.journal_entry_id,
                PatientJournalEntry.patient_id == patient.id,
            )
        )
        if not j_res.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Referenced journal entry not found.")

    if payload.appointment_id:
        ap_res = await db.execute(
            select(AppointmentRequest).where(
                AppointmentRequest.id == payload.appointment_id,
                AppointmentRequest.patient_id == patient.id,
            )
        )
        if not ap_res.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Referenced appointment not found.")

    q = PatientDoctorQuestion(
        patient_id=patient.id,
        title=payload.title,
        description=payload.description,
        category=payload.category,
        status="unanswered",
        source_type=payload.source_type,
        source_ref_id=payload.source_ref_id,
        journal_entry_id=payload.journal_entry_id,
        appointment_id=payload.appointment_id,
    )
    db.add(q)
    await db.commit()
    await db.refresh(q)
    return q


@router.patch("/questions/{question_id}", response_model=DoctorQuestionResponse)
async def update_doctor_question(
    question_id: str,
    payload: DoctorQuestionUpdate,
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Updates, marks as discussed, reopens, or archives a patient's question."""
    res = await db.execute(
        select(PatientDoctorQuestion).where(
            PatientDoctorQuestion.id == question_id,
            PatientDoctorQuestion.patient_id == patient.id,
        )
    )
    q = res.scalar_one_or_none()
    if not q:
        raise HTTPException(status_code=404, detail="Question not found.")

    fields_set = payload.model_fields_set
    if "title" in fields_set and payload.title is not None:
        q.title = payload.title
    if "description" in fields_set:
        q.description = payload.description
    if "category" in fields_set:
        q.category = payload.category
    if "appointment_id" in fields_set:
        # IDOR guard: a re-parented question may only reference one of this patient's
        # own appointments (explicit `null` simply clears the link).
        if payload.appointment_id is not None:
            ap_res = await db.execute(
                select(AppointmentRequest).where(
                    AppointmentRequest.id == payload.appointment_id,
                    AppointmentRequest.patient_id == patient.id,
                )
            )
            if not ap_res.scalars().first():
                raise HTTPException(
                    status_code=404, detail="Referenced appointment not found."
                )
        q.appointment_id = payload.appointment_id
    if "status" in fields_set and payload.status is not None:
        q.status = payload.status
        q.discussed_at = datetime.now(timezone.utc) if payload.status == "discussed" else None

    q.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(q)
    return q


@router.delete("/questions/{question_id}")
async def delete_doctor_question(
    question_id: str,
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Deletes a patient's question."""
    res = await db.execute(
        select(PatientDoctorQuestion).where(
            PatientDoctorQuestion.id == question_id,
            PatientDoctorQuestion.patient_id == patient.id,
        )
    )
    q = res.scalar_one_or_none()
    if not q:
        raise HTTPException(status_code=404, detail="Question not found.")
    await db.delete(q)
    await db.commit()
    return {"success": True, "id": question_id}


async def _compile_prep_payload(
    payload: ConsultationPrepPreviewRequest,
    patient: PatientProfile,
    current_user: User,
    db: AsyncSession,
) -> Dict[str, Any]:
    """Builds a structured consultation prep report respecting patient-selected sections and notes."""
    days = payload.reporting_period_days
    today = date.today()
    included = set(payload.included_sections)
    sections: Dict[str, Any] = {}

    # Appointment context (never invent dates)
    appointment_info = None
    if payload.appointment_id:
        ap_res = await db.execute(
            select(AppointmentRequest)
            .where(
                AppointmentRequest.id == payload.appointment_id,
                AppointmentRequest.patient_id == patient.id,
            )
            .options(selectinload(AppointmentRequest.doctor).selectinload(DoctorProfile.user))
        )
        ap = ap_res.scalar_one_or_none()
        if not ap:
            raise HTTPException(status_code=404, detail="Selected appointment not found.")
        appointment_info = {
            "id": ap.id,
            "doctor_name": ap.doctor.user.full_name if ap.doctor and ap.doctor.user else None,
            "requested_date": ap.requested_date.isoformat() if ap.requested_date else None,
            "status": ap.status,
            "reason": ap.reason,
        }

    if "patient_context" in included:
        sections["patient_context"] = {
            "source_type": "patient_reported",
            "patient_name": current_user.full_name,
            "birth_year": patient.birth_year,
            "straw_stage": patient.straw_stage,
            "reporting_period_days": days,
            "generated_on": today.isoformat(),
            "appointment": appointment_info,
        }

    if "health_concerns" in included:
        pref_res = await db.execute(
            select(PatientPersonalisationProfile).where(
                PatientPersonalisationProfile.patient_id == patient.id
            )
        )
        pref = pref_res.scalar_one_or_none()
        goal_res = await db.execute(
            select(PatientPersonalGoal).where(
                PatientPersonalGoal.patient_id == patient.id,
                PatientPersonalGoal.status == "active",
            )
        )
        sections["health_concerns"] = {
            "source_type": "patient_reported",
            "health_priorities": list(pref.health_priorities or []) if pref else [],
            "active_goals": [
                {"id": g.id, "title": g.title, "review_date": g.review_date.isoformat() if g.review_date else None}
                for g in goal_res.scalars().all()
            ],
        }

    if "symptom_history" in included:
        a_res = await db.execute(
            select(Assessment)
            .where(Assessment.patient_id == patient.id)
            .options(selectinload(Assessment.responses))
        )
        assessments = list(a_res.scalars().all())
        m_res = await db.execute(select(PatientMedication).where(PatientMedication.patient_id == patient.id))
        meds = list(m_res.scalars().all())
        ml_res = await db.execute(select(MedicationLog).where(MedicationLog.patient_id == patient.id))
        med_logs = list(ml_res.scalars().all())

        ov = build_patient_overview_payload(
            local_today=today,
            days=days,
            timezone_label="UTC",
            assessments=assessments,
            medications=meds,
            med_logs=med_logs,
            lab_reports=[],
            alerts=[],
            appointments=[],
        )
        sections["symptom_history"] = {
            "source_type": "system_generated",
            "note": "Summary computed from patient-logged check-ins; not a clinical diagnosis.",
            "period": ov["period"],
            "overall_summary": ov["overall_summary"],
            "top_symptoms": [
                {
                    "name": s["name"],
                    "reported_days": s["reported_days"],
                    "assessed_days": s["assessed_days"],
                    "avg_severity_when_reported": s["avg_severity_when_reported"],
                    "severity_label": s["severity_label"],
                    "direction": s["direction"],
                }
                for s in ov["symptom_ranking"]
                if s["reported_days"] > 0
            ][:6],
        }

    if "medications" in included:
        m_res = await db.execute(
            select(PatientMedication).where(PatientMedication.patient_id == patient.id)
        )
        meds = list(m_res.scalars().all())
        pref_res = await db.execute(
            select(PatientPersonalisationProfile).where(
                PatientPersonalisationProfile.patient_id == patient.id
            )
        )
        pref = pref_res.scalar_one_or_none()
        sections["medications"] = {
            "source_type": "patient_reported",
            "active_medications": [
                {
                    "name": m.name,
                    "dosage": m.dosage,
                    "frequency": m.frequency,
                    "category": m.category,
                }
                for m in meds
                if m.is_active
            ],
            "personal_notes": pref.medication_personal_notes if pref else None,
        }

    if "cycle_history" in included:
        b_res = await db.execute(
            select(BleedingRecord)
            .where(BleedingRecord.patient_id == patient.id)
            .order_by(BleedingRecord.record_date.desc())
        )
        recorded_bleed = [
            {
                "date": b.record_date.isoformat(),
                "status": b.status,
                "pelvic_pain_intensity": b.pelvic_pain_intensity,
                "is_estimated": False,
            }
            for b in b_res.scalars().all()
            if b.status and b.status != "none"
        ][:14]
        estimated_next = None
        if recorded_bleed:
            latest_d = date.fromisoformat(recorded_bleed[0]["date"])
            estimated_next = {
                "date": (latest_d + timedelta(days=28)).isoformat(),
                "label": "Estimated next cycle window (approx. 28-day reference)",
                "is_estimated": True,
            }
        sections["cycle_history"] = {
            "source_type": "patient_reported",
            "recorded_bleeding_days": recorded_bleed,
            "estimated_reference": estimated_next,
        }

    if "saved_observations" in included:
        al_res = await db.execute(
            select(AnomalyAlert)
            .where(AnomalyAlert.patient_id == patient.id)
            .order_by(AnomalyAlert.created_at.desc())
            .limit(5)
        )
        sections["saved_observations"] = {
            "source_type": "system_generated",
            "note": "Pattern observations from your records; intended for clinician discussion, not a diagnosis.",
            "observations": [
                {
                    "id": al.id,
                    "condition_name": al.condition_name,
                    # AnomalyAlert stores its narrative in `description` (no `explanation` column).
                    "explanation": getattr(al, "description", None) or "",
                    "created_at": al.created_at.date().isoformat(),
                }
                for al in al_res.scalars().all()
            ],
        }

    if "questions" in included:
        q_stmt = select(PatientDoctorQuestion).where(
            PatientDoctorQuestion.patient_id == patient.id
        )
        if payload.selected_question_ids:
            q_stmt = q_stmt.where(PatientDoctorQuestion.id.in_(payload.selected_question_ids))
        else:
            q_stmt = q_stmt.where(PatientDoctorQuestion.status == "unanswered")
        q_res = await db.execute(q_stmt.order_by(PatientDoctorQuestion.created_at.desc()))
        sections["questions"] = {
            "source_type": "patient_reported",
            "items": [
                {"id": q.id, "title": q.title, "description": q.description, "category": q.category}
                for q in q_res.scalars().all()
            ],
        }

    # Private journal notes ONLY when explicitly selected by the patient!
    if "personal_notes" in included and payload.selected_journal_ids:
        j_res = await db.execute(
            select(PatientJournalEntry).where(
                PatientJournalEntry.patient_id == patient.id,
                PatientJournalEntry.id.in_(payload.selected_journal_ids),
            )
        )
        sections["personal_notes"] = {
            "source_type": "patient_reported",
            "items": [
                {
                    "id": j.id,
                    "title": j.title,
                    "body": j.body,
                    "entry_date": j.entry_date.isoformat(),
                }
                for j in j_res.scalars().all()
            ],
        }

    return {
        "reporting_period_days": days,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "sections": sections,
    }


@router.post("/prep/preview")
async def preview_consultation_prep(
    payload: ConsultationPrepPreviewRequest,
    patient: PatientProfile = Depends(get_current_patient),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Generates a preview of the consultation preparation report without saving or sharing."""
    return await _compile_prep_payload(payload, patient, current_user, db)


@router.get("/prep", response_model=list[ConsultationPrepResponse])
async def list_consultation_preps(
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Lists saved consultation preparation reports owned by the authenticated patient."""
    res = await db.execute(
        select(PatientConsultationPrep)
        .where(PatientConsultationPrep.patient_id == patient.id)
        .order_by(PatientConsultationPrep.created_at.desc())
    )
    return list(res.scalars().all())


@router.post("/prep", response_model=ConsultationPrepResponse, status_code=status.HTTP_201_CREATED)
async def save_consultation_prep(
    payload: ConsultationPrepSaveRequest,
    patient: PatientProfile = Depends(get_current_patient),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Saves a reviewed consultation preparation report (private, never auto-shared)."""
    report_payload = await _compile_prep_payload(payload, patient, current_user, db)
    prep = PatientConsultationPrep(
        patient_id=patient.id,
        appointment_id=payload.appointment_id,
        reporting_period_days=payload.reporting_period_days,
        included_sections=list(payload.included_sections),
        selected_question_ids=list(payload.selected_question_ids),
        selected_journal_ids=list(payload.selected_journal_ids),
        report_payload=report_payload,
        shared_with_doctor=False,
    )
    db.add(prep)
    await db.commit()
    await db.refresh(prep)
    return prep


@router.post("/prep/{prep_id}/share", response_model=ConsultationPrepResponse)
async def share_consultation_prep_with_doctor(
    prep_id: str,
    payload: ConsultationPrepShareRequest,
    patient: PatientProfile = Depends(get_current_patient),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Explicitly shares a saved consultation prep report with the patient's linked doctor."""
    if not payload.confirm_share:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit confirmation is required before sharing your preparation report.",
        )

    res = await db.execute(
        select(PatientConsultationPrep).where(
            PatientConsultationPrep.id == prep_id,
            PatientConsultationPrep.patient_id == patient.id,
        )
    )
    prep = res.scalar_one_or_none()
    if not prep:
        raise HTTPException(status_code=404, detail="Preparation report not found.")

    link_res = await db.execute(
        select(PatientDoctorAccess).where(
            PatientDoctorAccess.patient_id == patient.id,
            PatientDoctorAccess.status == "active",
        )
    )
    active_link = link_res.scalars().first()
    if not active_link:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active clinician link found. Link a doctor before sharing.",
        )

    prep.shared_with_doctor = True
    prep.shared_at = datetime.now(timezone.utc)

    q_count = len(prep.report_payload.get("sections", {}).get("questions", {}).get("items", []))
    msg = PatientDoctorMessage(
        patient_id=patient.id,
        doctor_id=active_link.doctor_id,
        sender_role="patient",
        message_text=(
            f"Shared consultation preparation summary ({prep.reporting_period_days}-day window"
            f"{f', {q_count} questions' if q_count else ''})."
        ),
    )
    db.add(msg)
    db.add(
        AuditLog(
            actor_id=current_user.id,
            patient_id=patient.id,
            action="SHARE_CONSULTATION_PREP",
            details=f"Patient explicitly shared consultation prep {prep.id} with doctor {active_link.doctor_id}.",
        )
    )
    await db.commit()
    await db.refresh(prep)
    return prep
