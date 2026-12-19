"""Longitudinal symptom tracking and baseline assessment endpoints."""

from datetime import datetime, date, timedelta, timezone
from typing import List, Dict, Any, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from backend.app.core.database import gather_sessions, get_db
from backend.app.models import (
    User, PatientProfile, Assessment, Response, BleedingRecord, AnomalyAlert,
    PatientDoctorAccess, DoctorProfile, LabReport, LabAnalyte, AuditLog, PatientMedication,
)
from backend.app.schemas import DailyCheckInRequest, BaselineMRSRequest
from backend.app.clinical.instruments import (
    DAILY_SENTINEL_ITEMS, MRS_QUESTIONS, calculate_mrs_score, determine_straw_stage
)
from backend.app.analytics.anomaly import AnomalyAlertEngine
from backend.app.analytics.patient_bundle import invalidate_patient_records
from backend.app.services.clinical_state_service import schedule_snapshot_refresh
from backend.app.api.deps import get_current_user, get_current_patient

router = APIRouter()


@router.get("/questions/sentinel")
async def get_sentinel_questions():
    """Returns the 6-item daily sentinel symptom questionnaire."""
    return DAILY_SENTINEL_ITEMS


@router.get("/questions/mrs")
async def get_mrs_questions():
    """Returns the 11-item Menopause Rating Scale question bank."""
    return MRS_QUESTIONS


@router.post("/daily")
async def submit_daily_check_in(
    check_in: DailyCheckInRequest,
    patient: PatientProfile = Depends(get_current_patient),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Submits daily micro-check-in (<90s), bleeding record, and triggers anomaly detection."""
    # 1. Upsert Assessment for this date
    existing_assessment_res = await db.execute(
        select(Assessment).where(
            Assessment.patient_id == patient.id,
            Assessment.assessment_date == check_in.assessment_date,
        )
        .order_by(Assessment.completed_at.desc())
        .options(selectinload(Assessment.responses))
    )
    assessment = existing_assessment_res.scalars().first()

    if not assessment:
        assessment = Assessment(
            patient_id=patient.id,
            assessment_date=check_in.assessment_date,
            completed_at=datetime.now(timezone.utc),
        )
        db.add(assessment)
        await db.flush()
    else:
        # Clear existing responses for update
        for r in assessment.responses:
            await db.delete(r)
        await db.flush()

    # 2. Add Responses for sentinel questions (preserve per-item notes and additional_symptom_notes)
    additional_notes = (check_in.additional_symptom_notes or "").strip() or None
    target_additional_idx: Optional[int] = None
    if additional_notes and check_in.responses:
        for idx, item in enumerate(check_in.responses):
            if item.question_code in ("VM_HF", "CORE_VM_HF"):
                target_additional_idx = idx
                break
        if target_additional_idx is None:
            target_additional_idx = 0

    for idx, item in enumerate(check_in.responses):
        item_note = (item.notes or "").strip() or None
        if idx == target_additional_idx and additional_notes:
            if item_note and additional_notes not in item_note:
                combined_note = f"{item_note}\n{additional_notes}"
            else:
                combined_note = item_note or additional_notes
        else:
            combined_note = item_note

        resp = Response(
            assessment_id=assessment.id,
            question_code=item.question_code,
            intensity=item.intensity,
            frequency_count=item.frequency_count,
            functional_impact=item.functional_impact,
            notes=combined_note,
        )
        db.add(resp)

    # 3. Upsert Bleeding Record
    existing_bleeding_res = await db.execute(
        select(BleedingRecord)
        .where(
            BleedingRecord.patient_id == patient.id,
            BleedingRecord.record_date == check_in.assessment_date,
        )
        .order_by(BleedingRecord.created_at.desc())
    )
    bleeding_rec = existing_bleeding_res.scalars().first()
    if not bleeding_rec:
        bleeding_rec = BleedingRecord(
            patient_id=patient.id,
            record_date=check_in.assessment_date,
            status=check_in.bleeding_status,
            duration_days=check_in.duration_days,
            has_clots=check_in.has_clots,
            basal_body_temp=check_in.basal_body_temp,
            pelvic_pain_intensity=check_in.pelvic_pain_intensity,
        )
        db.add(bleeding_rec)
    else:
        bleeding_rec.status = check_in.bleeding_status
        bleeding_rec.duration_days = check_in.duration_days
        bleeding_rec.has_clots = check_in.has_clots
        bleeding_rec.basal_body_temp = check_in.basal_body_temp
        bleeding_rec.pelvic_pain_intensity = check_in.pelvic_pain_intensity

    await db.commit()

    # 4. Run Deterministic Anomaly & Differential Engine
    # Fetch patient's linked doctor
    doc_link_res = await db.execute(
        select(PatientDoctorAccess)
        .where(PatientDoctorAccess.patient_id == patient.id, PatientDoctorAccess.status == "active")
        .options(selectinload(PatientDoctorAccess.doctor).selectinload(DoctorProfile.user))
    )
    doc_link = doc_link_res.scalars().first()
    doctor_id = doc_link.doctor_id if doc_link else None
    doctor_name = doc_link.doctor.user.full_name if doc_link and doc_link.doctor and doc_link.doctor.user else None

    # Fetch longitudinal historical daily records (including assessment_id & completed_at for backfill guard)
    hist_resp_res = await db.execute(
        select(Response, Assessment.assessment_date, Assessment.id, Assessment.completed_at)
        .join(Assessment, Response.assessment_id == Assessment.id)
        .where(Assessment.patient_id == patient.id)
        .order_by(Assessment.assessment_date.asc(), Assessment.completed_at.asc())
    )
    all_responses = hist_resp_res.all()
    daily_records_dict = [
        {
            "question_code": r.Response.question_code,
            "intensity": r.Response.intensity,
            "notes": r.Response.notes,
            "date": str(r.assessment_date),
            "assessment_id": r.id,
            "completed_at": r.completed_at,
        }
        for r in all_responses
    ]

    # Fetch all bleeding records
    hist_bleeding_res = await db.execute(
        select(BleedingRecord)
        .where(BleedingRecord.patient_id == patient.id)
        .order_by(BleedingRecord.record_date.asc(), BleedingRecord.created_at.asc())
    )
    all_bleeding = hist_bleeding_res.scalars().all()
    bleeding_dicts = [
        {
            "status": b.status,
            "duration_days": b.duration_days,
            "has_clots": b.has_clots,
            "basal_body_temp": b.basal_body_temp,
            "pelvic_pain_intensity": b.pelvic_pain_intensity,
            "record_date": str(b.record_date),
        }
        for b in all_bleeding
    ]

    # Fetch verified labs chronologically WITH unit & report_date for SI normalization & TTL
    labs_res = await db.execute(
        select(LabAnalyte, LabReport.report_date, LabReport.created_at)
        .join(LabReport, LabAnalyte.lab_report_id == LabReport.id)
        .where(LabReport.patient_id == patient.id, LabAnalyte.is_verified_by_user == True)
        .order_by(LabReport.report_date.asc().nulls_first(), LabReport.created_at.asc())
    )
    lab_rows = labs_res.all()
    verified_labs_dict = {l.analyte_name: l.numeric_value for l, _, _ in lab_rows}
    lab_observations = [
        {
            "analyte_name": l.analyte_name,
            "numeric_value": l.numeric_value,
            "unit": l.unit,
            "report_date": r_date,
            "created_at": c_at,
        }
        for l, r_date, c_at in lab_rows
    ]

    meds_res = await db.execute(
        select(PatientMedication).where(
            PatientMedication.patient_id == patient.id,
            PatientMedication.is_active == True,
        )
    )
    merged_meds: List[Any] = list(meds_res.scalars().all()) + list(patient.current_medications or [])

    surg = patient.surgical_history if isinstance(patient.surgical_history, dict) else {}
    amenorrhea_days = int(surg.get("amenorrhea_days") or 0)

    # Evaluate anomalies with 3-axis temporal gating, lab normalization, & confounder guards
    unique_dates = len({r["date"] for r in daily_records_dict if r.get("date")})
    detected_alerts = AnomalyAlertEngine.check_for_anomalies(
        patient_id=patient.id,
        doctor_id=doctor_id,
        doctor_name=doctor_name,
        patient_age=datetime.now(timezone.utc).year - patient.birth_year,
        straw_stage=patient.straw_stage,
        daily_records=daily_records_dict,
        bleeding_records=bleeding_dicts,
        verified_labs=verified_labs_dict,
        total_recorded_days=unique_dates,
        amenorrhea_days=amenorrhea_days,
        lab_observations=lab_observations,
        surgical_history=surg,
        active_medications=merged_meds,
    )

    existing_alerts_res = await db.execute(
        select(AnomalyAlert).where(AnomalyAlert.patient_id == patient.id)
    )
    existing_alerts = existing_alerts_res.scalars().all()
    filtered_alerts = AnomalyAlertEngine.filter_with_hysteresis_and_cooldown(
        detected_alerts,
        existing_alerts,
    )

    created_alerts = []
    for alert_data in filtered_alerts:
        alert_obj = AnomalyAlert(**alert_data)
        db.add(alert_obj)
        created_alerts.append(alert_data)

    if created_alerts:
        await db.commit()

    # The stored unified clinical state is refreshed after this response has gone out, so the
    # check-in itself never waits for the engine.
    invalidate_patient_records(str(patient.id))
    schedule_snapshot_refresh(
        patient_id=patient.id, as_of=datetime.now(timezone.utc).date(), source="checkin"
    )

    return {
        "success": True,
        "message": "Daily check-in recorded successfully.",
        "assessment_date": check_in.assessment_date,
        "new_alerts_triggered": created_alerts,
    }


@router.get("/history")
async def get_check_in_history(
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Retrieves patient's longitudinal symptom history for calendar and logs."""
    # Check-ins and bleeding records do not depend on each other, so they are asked at the same
    # time instead of one after the other; each round trip to a remote database costs about
    # 100 ms. The answers of each check-in are selected by the check-ins' ids, so they follow the
    # check-ins on the same connection.
    async def read_assessments(session: AsyncSession):
        return (await session.execute(
            select(Assessment)
            .where(Assessment.patient_id == patient.id)
            .order_by(Assessment.assessment_date.desc())
            .options(selectinload(Assessment.responses))
        )).scalars().all()

    async def read_bleeding(session: AsyncSession):
        return (await session.execute(
            select(BleedingRecord)
            .where(BleedingRecord.patient_id == patient.id)
            .order_by(BleedingRecord.record_date.desc())
        )).scalars().all()

    assessments, bleeding_records = await gather_sessions(read_assessments, read_bleeding)
    bleeding_map = {b.record_date: b for b in bleeding_records}

    history = []
    for a in assessments:
        b = bleeding_map.get(a.assessment_date)
        history.append({
            "assessment_id": a.id,
            "date": str(a.assessment_date),
            "responses": {r.question_code: {"intensity": r.intensity, "frequency": r.frequency_count} for r in a.responses},
            "bleeding": {
                "status": b.status if b else "none",
                "duration_days": b.duration_days if b else 0,
                "has_clots": b.has_clots if b else False,
                "basal_body_temp": b.basal_body_temp if b else None,
                "pelvic_pain_intensity": b.pelvic_pain_intensity if b else 0,
            } if b else None,
        })

    return history


def _normalize_mrs_responses(raw: Dict[str, int]) -> Dict[str, int]:
    """Normalizes MRS keys such as 'mrs_1'..'mrs_11' or 'MRS_1' to canonical 'MRS_01'..'MRS_11'."""
    normalized: Dict[str, int] = {}
    for raw_key, val in (raw or {}).items():
        key = str(raw_key).strip().upper()
        if key.startswith("MRS_"):
            suffix = key[4:]
            if suffix.isdigit():
                num = int(suffix)
                if 1 <= num <= 11:
                    key = f"MRS_{num:02d}"
        normalized[key] = val
    return normalized


@router.post("/baseline-mrs")
async def submit_baseline_mrs(
    payload: BaselineMRSRequest,
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Calculates and stores initial Menopause Rating Scale (MRS) benchmark & STRAW+10 stage."""
    normalized_responses = _normalize_mrs_responses(payload.responses)
    mrs_result = calculate_mrs_score(normalized_responses)

    # Determine STRAW+10 reproductive aging stage
    straw_stage = determine_straw_stage(
        age=datetime.now(timezone.utc).year - patient.birth_year,
        cycle_length_variation_days=payload.cycle_length_variation_days,
        amenorrhea_days=payload.amenorrhea_days,
        is_bilateral_oophorectomy=payload.is_bilateral_oophorectomy,
    )

    existing_history = dict(patient.surgical_history or {})
    existing_history.update({
        "is_bilateral_oophorectomy": payload.is_bilateral_oophorectomy,
        "last_menstrual_period": (
            str(payload.last_menstrual_period_date)
            if payload.last_menstrual_period_date
            else existing_history.get("last_menstrual_period")
        ),
        "baseline_mrs": mrs_result,
        "latest_mrs_total": mrs_result["total_score"],
        "latest_mrs_date": date.today().isoformat(),
    })
    if payload.amenorrhea_days or "amenorrhea_days" in payload.model_fields_set:
        existing_history["amenorrhea_days"] = payload.amenorrhea_days

    patient.straw_stage = straw_stage
    patient.surgical_history = existing_history

    await db.commit()

    return {
        "success": True,
        "mrs_score": mrs_result,
        "straw_stage": straw_stage,
        "straw_stage_label": straw_stage.replace("_", " ").title(),
    }
