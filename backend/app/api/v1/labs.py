"""100% Local lab report upload and extraction endpoints."""

import os
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.models import (
    User, PatientProfile, LabReport, LabAnalyte, AuditLog, PatientMedication,
    PatientDoctorAccess, DoctorProfile, Assessment, Response, BleedingRecord, AnomalyAlert
)
from backend.app.schemas import LabReportResponse, VerifyLabReportRequest
from backend.app.services.local_ocr import LocalOCRExtractionEngine
from backend.app.analytics.anomaly import AnomalyAlertEngine
from backend.app.analytics.patient_bundle import invalidate_patient_records
from backend.app.services.clinical_state_service import schedule_snapshot_refresh
from backend.app.api.deps import get_current_user, get_current_patient

router = APIRouter()

MAX_UPLOAD_SIZE_BYTES = 15 * 1024 * 1024  # 15 MB
UPLOAD_CHUNK_SIZE = 1024 * 1024  # 1 MB
ALLOWED_CONTENT_TYPES = {
    "application/pdf",
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/tiff",
}
ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg", ".tiff", ".tif"}


@router.post("/upload", response_model=LabReportResponse, status_code=status.HTTP_201_CREATED)
async def upload_lab_report(
    file: UploadFile = File(...),
    patient: PatientProfile = Depends(get_current_patient),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Uploads a scanned lab report and extracts blood test analytes locally via Tesseract / pdfplumber."""
    if file.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{file.content_type}'. Please upload a PDF or image (PNG/JPG/TIFF).",
        )

    raw_basename = os.path.basename(file.filename or "")
    ext = Path(raw_basename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file extension. Allowed extensions: .pdf, .png, .jpg, .jpeg, .tiff, .tif.",
        )

    # Save file locally in secure uploads directory using a safe UUID-based filename
    upload_root = Path(settings.UPLOAD_DIR).resolve()
    upload_root.mkdir(parents=True, exist_ok=True)
    ts = int(datetime.now(timezone.utc).timestamp())
    safe_filename = f"{patient.id}_{ts}_{uuid.uuid4().hex[:8]}{ext}"
    resolved_path = (upload_root / safe_filename).resolve()
    if not resolved_path.is_relative_to(upload_root):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid upload destination path.",
        )
    file_path = str(resolved_path)

    total_bytes = 0
    try:
        with open(file_path, "wb") as buffer:
            while True:
                chunk = await file.read(UPLOAD_CHUNK_SIZE)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > MAX_UPLOAD_SIZE_BYTES:
                    raise HTTPException(
                        status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                        detail="Uploaded file exceeds the 15 MB size limit.",
                    )
                buffer.write(chunk)
    except HTTPException:
        resolved_path.unlink(missing_ok=True)
        raise
    except Exception:
        resolved_path.unlink(missing_ok=True)
        raise

    # Run Local OCR
    raw_ocr_text = LocalOCRExtractionEngine.extract_text_from_file(file_path, file.content_type or "")
    extracted_analytes_data = LocalOCRExtractionEngine.parse_lab_analytes(raw_ocr_text)

    display_filename = raw_basename or f"Scanned_Lab_Report{ext}"

    # Save LabReport in DB
    lab_report = LabReport(
        patient_id=patient.id,
        file_name=display_filename,
        file_path=file_path,
        mime_type=file.content_type or "application/pdf",
        report_date=datetime.now().date(),
        status="pending_verification",
        raw_ocr_text=raw_ocr_text[:4000],  # store head for inspection
    )
    db.add(lab_report)
    await db.flush()

    # Save Extracted Analytes
    analyte_objects = []
    for item in extracted_analytes_data:
        analyte_obj = LabAnalyte(
            lab_report_id=lab_report.id,
            analyte_name=item["analyte_name"],
            numeric_value=item["numeric_value"],
            unit=item["unit"],
            reference_range_low=item["reference_range_low"],
            reference_range_high=item["reference_range_high"],
            flag=item["flag"],
            is_verified_by_user=False,
        )
        db.add(analyte_obj)
        analyte_objects.append(analyte_obj)

    # Log audit entry
    audit = AuditLog(
        actor_id=current_user.id,
        patient_id=patient.id,
        action="LOCAL_LAB_OCR_EXTRACTION",
        details=f"Extracted {len(analyte_objects)} analytes locally from {display_filename}.",
    )
    db.add(audit)
    await db.commit()

    # Reload with analytes relationship
    res = await db.execute(
        select(LabReport).where(LabReport.id == lab_report.id).options(selectinload(LabReport.analytes))
    )
    return res.scalar_one()


@router.get("/reports", response_model=List[LabReportResponse])
async def list_patient_lab_reports(
    patient_id: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Lists all lab reports and their extracted analytes for a patient or clinician."""
    target_patient_id: Optional[str] = None

    if current_user.role == "patient":
        pat_res = await db.execute(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
        pat = pat_res.scalar_one_or_none()
        if not pat:
            raise HTTPException(status_code=404, detail="Patient profile not found")
        target_patient_id = pat.id
    elif current_user.role == "doctor":
        if not patient_id:
            raise HTTPException(status_code=400, detail="patient_id is required for clinician access")
        doc_res = await db.execute(select(DoctorProfile).where(DoctorProfile.user_id == current_user.id))
        doc = doc_res.scalar_one_or_none()
        if not doc:
            raise HTTPException(status_code=404, detail="Doctor profile not found")
        link_res = await db.execute(
            select(PatientDoctorAccess).where(
                PatientDoctorAccess.doctor_id == doc.id,
                PatientDoctorAccess.patient_id == patient_id,
                PatientDoctorAccess.status == "active",
            )
        )
        if not link_res.scalars().first():
            raise HTTPException(status_code=403, detail="Not authorized to access patient records.")
        target_patient_id = patient_id
    else:
        raise HTTPException(status_code=403, detail="Unauthorized")

    res = await db.execute(
        select(LabReport)
        .where(LabReport.patient_id == target_patient_id)
        .order_by(LabReport.created_at.desc())
        .options(selectinload(LabReport.analytes))
    )
    return res.scalars().all()


@router.put("/reports/{report_id}/verify")
async def verify_lab_report(
    report_id: str,
    payload: VerifyLabReportRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Human-in-the-loop verification: confirms and saves corrected lab values (patient or linked doctor)."""
    res = await db.execute(
        select(LabReport)
        .where(LabReport.id == report_id)
        .options(selectinload(LabReport.analytes))
    )
    report = res.scalars().first()
    if not report:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lab report not found.")

    patient: Optional[PatientProfile] = None
    if current_user.role == "patient":
        pat_res = await db.execute(
            select(PatientProfile).where(PatientProfile.user_id == current_user.id)
        )
        patient = pat_res.scalars().first()
        if not patient:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Patient profile not found.")
        if report.patient_id != patient.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not authorized to verify this lab report.",
            )
    elif current_user.role == "doctor":
        doc_res = await db.execute(
            select(DoctorProfile).where(DoctorProfile.user_id == current_user.id)
        )
        doctor = doc_res.scalars().first()
        if not doctor:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Doctor profile not found.")
        link_res = await db.execute(
            select(PatientDoctorAccess).where(
                PatientDoctorAccess.doctor_id == doctor.id,
                PatientDoctorAccess.patient_id == report.patient_id,
                PatientDoctorAccess.status == "active",
            )
        )
        if not link_res.scalars().first():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not authorized to verify this patient's lab report.",
            )
        pat_res = await db.execute(
            select(PatientProfile).where(PatientProfile.id == report.patient_id)
        )
        patient = pat_res.scalars().first()
        if not patient:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Patient profile not found.")
    else:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Unauthorized.")

    # Remove existing and replace with verified analytes
    for old_a in report.analytes:
        await db.delete(old_a)
    await db.flush()

    for update in payload.analytes:
        a_obj = LabAnalyte(
            lab_report_id=report.id,
            analyte_name=update.analyte_name,
            numeric_value=update.numeric_value,
            unit=update.unit,
            reference_range_low=update.reference_range_low,
            reference_range_high=update.reference_range_high,
            flag=update.flag,
            is_verified_by_user=True,
        )
        db.add(a_obj)

    report.status = "verified"
    db.add(
        AuditLog(
            actor_id=current_user.id,
            patient_id=patient.id,
            action="VERIFY_LAB_REPORT",
            details=f"Verified {len(payload.analytes)} analytes on lab report {report.id} ({current_user.role}).",
        )
    )
    await db.commit()

    # Re-evaluate anomalies with ALL verified lab data (chronological, with unit & report_date)
    all_labs_res = await db.execute(
        select(LabAnalyte, LabReport.report_date, LabReport.created_at)
        .join(LabReport, LabAnalyte.lab_report_id == LabReport.id)
        .where(LabReport.patient_id == patient.id, LabAnalyte.is_verified_by_user == True)
        .order_by(LabReport.report_date.asc().nulls_first(), LabReport.created_at.asc())
    )
    lab_rows = all_labs_res.all()
    verified_labs_dict = {lab.analyte_name: lab.numeric_value for lab, _, _ in lab_rows}
    lab_observations = [
        {
            "analyte_name": lab.analyte_name,
            "numeric_value": lab.numeric_value,
            "unit": lab.unit,
            "report_date": r_date,
            "created_at": c_at,
        }
        for lab, r_date, c_at in lab_rows
    ]

    doc_link_res = await db.execute(
        select(PatientDoctorAccess)
        .where(PatientDoctorAccess.patient_id == patient.id, PatientDoctorAccess.status == "active")
        .options(selectinload(PatientDoctorAccess.doctor).selectinload(DoctorProfile.user))
    )
    doc_link = doc_link_res.scalars().first()
    doctor_id = doc_link.doctor_id if doc_link else None
    doctor_name = doc_link.doctor.user.full_name if doc_link and doc_link.doctor and doc_link.doctor.user else None

    # Fetch daily symptoms and bleeding
    hist_resp_res = await db.execute(
        select(Response, Assessment.assessment_date, Assessment.id, Assessment.completed_at)
        .join(Assessment, Response.assessment_id == Assessment.id)
        .where(Assessment.patient_id == patient.id)
        .order_by(Assessment.assessment_date.asc(), Assessment.completed_at.asc())
    )
    daily_records_dict = [
        {
            "question_code": r.Response.question_code,
            "intensity": r.Response.intensity,
            "notes": r.Response.notes,
            "date": str(r.assessment_date),
            "assessment_id": r.id,
            "completed_at": r.completed_at,
        }
        for r in hist_resp_res.all()
    ]
    unique_dates = len({r["date"] for r in daily_records_dict if r.get("date")})

    hist_bleeding_res = await db.execute(
        select(BleedingRecord)
        .where(BleedingRecord.patient_id == patient.id)
        .order_by(BleedingRecord.record_date.asc(), BleedingRecord.created_at.asc())
    )
    bleeding_dicts = [
        {
            "status": b.status,
            "duration_days": b.duration_days,
            "has_clots": b.has_clots,
            "basal_body_temp": b.basal_body_temp,
            "pelvic_pain_intensity": b.pelvic_pain_intensity,
            "record_date": str(b.record_date),
        }
        for b in hist_bleeding_res.scalars().all()
    ]

    meds_res = await db.execute(
        select(PatientMedication).where(
            PatientMedication.patient_id == patient.id,
            PatientMedication.is_active == True,
        )
    )
    merged_meds = list(meds_res.scalars().all()) + list(patient.current_medications or [])

    surg = patient.surgical_history if isinstance(patient.surgical_history, dict) else {}
    amenorrhea_days = int(surg.get("amenorrhea_days") or 0)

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
    filtered_alerts = AnomalyAlertEngine.filter_with_hysteresis_and_cooldown(
        detected_alerts,
        existing_alerts_res.scalars().all(),
    )

    created_alerts = []
    for alert_data in filtered_alerts:
        db.add(AnomalyAlert(**alert_data))
        created_alerts.append(alert_data)

    if created_alerts:
        await db.commit()

    # A verified lab changes rule-outs, so the stored unified clinical state is refreshed too,
    # after this response has gone out.
    invalidate_patient_records(str(patient.id))
    schedule_snapshot_refresh(
        patient_id=patient.id, as_of=datetime.now(timezone.utc).date(), source="lab_verify"
    )

    return {
        "success": True,
        "message": f"Successfully verified {len(payload.analytes)} laboratory analytes.",
        "status": "verified",
        "new_alerts_triggered": created_alerts,
        "new_alerts_count": len(created_alerts),
    }
