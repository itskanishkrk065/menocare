"""Clinical report generation and certified PDF download endpoints."""

from datetime import datetime, date, timedelta, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Response as FastAPIResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.models import (
    User, PatientProfile, DoctorProfile, ClinicalReport, Assessment, Response,
    BleedingRecord, LabReport, LabAnalyte, PatientDoctorAccess, AuditLog
)
from backend.app.analytics.engine import DeterministicAnalyticsEngine
from backend.app.analytics.differential import DifferentialScreeningEngine
from backend.app.analytics.anomaly import AnomalyAlertEngine
from backend.app.analytics.overview_summary import CODE_ALIASES, normalize_question_code
try:
    from backend.app.analytics.eligibility import evaluate_observation_eligibility
except ImportError:  # pragma: no cover - fallback if eligibility module is not yet loaded
    def evaluate_observation_eligibility(
        daily_records: List[Dict[str, Any]],
        required_days: int = 30,
    ) -> Dict[str, Any]:
        valid_dates = set()
        for rec in daily_records or []:
            d = rec.get("date")
            if not d:
                continue
            code = rec.get("question_code")
            if not code:
                continue
            canon, is_known = normalize_question_code(str(code))
            if is_known and canon is not None and rec.get("intensity") is not None:
                valid_dates.add(str(d)[:10])
        valid_count = len(valid_dates)
        remaining = max(0, required_days - valid_count)
        is_eligible = valid_count >= required_days
        return {
            "valid_observation_days": valid_count,
            "required_observation_days": required_days,
            "remaining_observation_days": remaining,
            "is_eligible": is_eligible,
            "progress_pct": round(min(100.0, (valid_count / required_days) * 100.0), 1) if required_days > 0 else 100.0,
            "status": "eligible" if is_eligible else "collecting_data",
        }
from backend.app.services.ai_summarizer import AISummarizationGateway
from backend.app.services.pdf_generator import ClinicalPDFGenerator
from backend.app.api.deps import get_current_user

router = APIRouter()

AI_DISABLED_REASON = "Clinical AI Summary is disabled until Gemini API credentials are configured."


def _is_ai_summary_configured() -> bool:
    checker = getattr(AISummarizationGateway, "is_configured", None)
    if callable(checker):
        return bool(checker())
    return bool((settings.GEMINI_API_KEY or "").strip())


def _patient_pseudonym(patient: PatientProfile) -> str:
    """Zero-PII pseudonym (age + STRAW stage only) for every Gemini-facing call.

    Never embed names, emails, or identifiers: the pseudonym is sent to an external
    model, so both the generate and PDF-download endpoints must use this helper.
    """
    patient_age = datetime.now(timezone.utc).year - patient.birth_year
    return f"Patient-{patient_age}-{(patient.straw_stage or 'unknown').upper()}"


async def _compile_deterministic_payload(
    patient: PatientProfile, days: int, db: AsyncSession
) -> dict:
    """Compiles the ground truth mathematical payload for a patient."""
    end_date = date.today()
    start_date = end_date - timedelta(days=days - 1)

    # 1. Fetch window assessments ordered chronologically and deduplicate same-day rows (latest wins)
    res = await db.execute(
        select(Assessment)
        .where(
            Assessment.patient_id == patient.id,
            Assessment.assessment_date >= start_date,
            Assessment.assessment_date <= end_date,
        )
        .order_by(Assessment.assessment_date.asc(), Assessment.completed_at.asc())
        .options(selectinload(Assessment.responses))
    )
    raw_assessments = res.scalars().all()
    latest_by_date: dict[date, Assessment] = {}
    for a in raw_assessments:
        latest_by_date[a.assessment_date] = a
    assessments = [latest_by_date[d] for d in sorted(latest_by_date.keys())]

    by_symptom_series: dict[str, list[dict[str, Any]]] = {
        "VM_HF": [], "VM_NS": [], "SL_SQ": [], "PS_MD": [], "PS_AX": [], "PH_FT": []
    }
    recorded_dates: list[date] = []
    notes_list: list[str] = []

    for a in assessments:
        recorded_dates.append(a.assessment_date)
        # Canonicalize adaptive core codes (CORE_VM_HF, ...) and legacy seed aliases
        # (SO_FT, MD_AN, MD_MS) so every check-in flow feeds the same sentinel series
        # without zero-imputing missing or unasked symptoms.
        resp_map = {
            CODE_ALIASES.get(r.question_code, r.question_code): r for r in a.responses
        }
        for code in by_symptom_series.keys():
            r = resp_map.get(code)
            if r is not None and r.intensity is not None:
                by_symptom_series[code].append({
                    "date": str(a.assessment_date),
                    "intensity": r.intensity,
                })
                if r.notes:
                    notes_list.append(r.notes)

    symptom_labels = {
        "VM_HF": "Hot Flashes", "VM_NS": "Night Sweats", "SL_SQ": "Sleep Disruption",
        "PS_MD": "Mood Swings", "PS_AX": "Anxiety", "PH_FT": "Fatigue"
    }

    symptom_trends = {}
    for code, series_objs in by_symptom_series.items():
        intensities = [pt["intensity"] for pt in series_objs]
        metrics = DeterministicAnalyticsEngine.calculate_symptom_metrics(intensities)
        mk = DeterministicAnalyticsEngine.mann_kendall_trend_test(intensities)
        smoothed = DeterministicAnalyticsEngine.compute_moving_averages(series_objs)
        current_sma30 = smoothed[-1]["sma_30"] if smoothed else 0.0

        symptom_trends[code] = {
            "name": symptom_labels.get(code, code),
            "trend": mk["trend"],
            "confidence": mk["confidence"],
            "presence_rate_pct": metrics["presence_rate_pct"],
            "mean_intensity": metrics["mean_intensity"],
            "assessed_days": len(intensities),
            "current_sma_30": current_sma30,
        }

    adherence = DeterministicAnalyticsEngine.calculate_adherence_rate(recorded_dates, start_date, end_date)

    # 2. Bleeding records (all-time, chronologically ordered)
    b_res = await db.execute(
        select(BleedingRecord)
        .where(BleedingRecord.patient_id == patient.id)
        .order_by(BleedingRecord.record_date.asc())
    )
    bleeding_dicts = [
        {
            "status": b.status,
            "duration_days": b.duration_days,
            "has_clots": b.has_clots,
            "basal_body_temp": b.basal_body_temp,
            "pelvic_pain_intensity": b.pelvic_pain_intensity,
            # Required by the differential engine to verify calendar-consecutive bleeding days
            "record_date": str(b.record_date),
        }
        for b in b_res.scalars().all()
    ]

    # 3. Verified Labs (chronologically ordered so latest verified reading wins per analyte)
    l_res = await db.execute(
        select(LabAnalyte)
        .join(LabReport, LabAnalyte.lab_report_id == LabReport.id)
        .where(LabReport.patient_id == patient.id, LabAnalyte.is_verified_by_user == True)
        .order_by(LabReport.report_date.asc(), LabReport.created_at.asc())
    )
    verified_labs_objs = l_res.scalars().all()
    verified_labs_dict = {l.analyte_name: l.numeric_value for l in verified_labs_objs}
    lab_markers_summary = [
        {
            "analyte_name": l.analyte_name,
            "numeric_value": l.numeric_value,
            "unit": l.unit,
            "flag": l.flag,
            "reference_range_low": l.reference_range_low,
            "reference_range_high": l.reference_range_high,
        }
        for l in verified_labs_objs
    ]

    # 4. ALL-TIME responses (chronologically ordered) for 30-day differential eligibility & red flags
    all_resp_res = await db.execute(
        select(Response, Assessment.assessment_date)
        .join(Assessment, Response.assessment_id == Assessment.id)
        .where(Assessment.patient_id == patient.id)
        .order_by(Assessment.assessment_date.asc(), Assessment.completed_at.asc())
    )
    all_daily_records_dict = [
        {
            "question_code": r.Response.question_code,
            "intensity": r.Response.intensity,
            "notes": r.Response.notes,
            "date": str(r.assessment_date),
        }
        for r in all_resp_res.all()
    ]
    eligibility = evaluate_observation_eligibility(all_daily_records_dict)

    patient_age = datetime.now(timezone.utc).year - patient.birth_year
    surg = patient.surgical_history if isinstance(patient.surgical_history, dict) else {}
    amenorrhea_days = int(surg.get("amenorrhea_days") or 0)

    screenings = DifferentialScreeningEngine.evaluate_patient_differential(
        patient_age=patient_age,
        straw_stage=patient.straw_stage,
        daily_records=all_daily_records_dict,
        bleeding_records=bleeding_dicts,
        verified_labs=verified_labs_dict,
        total_recorded_days=eligibility["valid_observation_days"],
        amenorrhea_days=amenorrhea_days,
    )

    # Surface ALL Tier A red flags (RED_PMB, RED_CHEST, RED_DVT, RED_PSYCH) via AnomalyAlertEngine
    detected_anomalies = AnomalyAlertEngine.check_for_anomalies(
        patient_id=patient.id,
        doctor_id=None,
        doctor_name=None,
        patient_age=patient_age,
        straw_stage=patient.straw_stage,
        daily_records=all_daily_records_dict,
        bleeding_records=bleeding_dicts,
        verified_labs=verified_labs_dict,
        total_recorded_days=eligibility["valid_observation_days"],
        amenorrhea_days=amenorrhea_days,
    )
    active_red_flags = [
        {
            "indicator": al["condition_code"],
            "title": al["condition_name"],
            "severity_level": al["severity_level"],
            "description": al["description"],
            "recommended_action": al["recommended_action"],
        }
        for al in detected_anomalies
        if al.get("trigger_type") == "red_flag"
    ]

    return {
        "patient_id": patient.id,
        "evaluation_window_days": days,
        "adherence_rate_pct": adherence,
        "total_recorded_days": len(set(recorded_dates)),
        "diagnostic_eligibility": eligibility,
        "symptom_trends": symptom_trends,
        "differential_screenings": screenings,
        "active_red_flags": active_red_flags,
        "verified_lab_markers": lab_markers_summary,
    }


@router.post("/generate")
async def generate_clinical_summary(
    patient_id: Optional[str] = Query(default=None),
    days: int = Query(default=30, ge=7, le=90),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Generates a clinical report with Gemini AI summary when configured, or explicit disabled status."""
    # Resolve target patient
    if current_user.role == "patient":
        p_res = await db.execute(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
        patient = p_res.scalars().first()
        if not patient:
            raise HTTPException(status_code=404, detail="Patient profile not found.")
    elif current_user.role == "doctor":
        if not patient_id:
            raise HTTPException(status_code=400, detail="patient_id required for doctor requests.")
        d_res = await db.execute(select(DoctorProfile).where(DoctorProfile.user_id == current_user.id))
        doctor = d_res.scalars().first()
        if not doctor:
            raise HTTPException(status_code=404, detail="Doctor profile not found.")

        # Check explicit access permission
        access_res = await db.execute(
            select(PatientDoctorAccess).where(
                PatientDoctorAccess.doctor_id == doctor.id,
                PatientDoctorAccess.patient_id == patient_id,
                PatientDoctorAccess.status == "active",
            )
        )
        if not access_res.scalars().first():
            raise HTTPException(status_code=403, detail="Not authorized to access this patient's records.")

        p_res = await db.execute(select(PatientProfile).where(PatientProfile.id == patient_id))
        patient = p_res.scalars().first()
        if not patient:
            raise HTTPException(status_code=404, detail="Patient not found.")
    else:
        raise HTTPException(status_code=403, detail="Unauthorized.")

    payload = await _compile_deterministic_payload(patient, days, db)
    pseudonym = _patient_pseudonym(patient)

    ai_enabled = _is_ai_summary_configured()
    ai_disabled_reason: Optional[str] = None
    if ai_enabled:
        summary_dict, is_fallback = await AISummarizationGateway.generate_clinical_summary(
            deterministic_payload=payload, patient_pseudonym=pseudonym
        )
    else:
        summary_dict = None
        is_fallback = True
        ai_disabled_reason = AI_DISABLED_REASON

    # Save report to DB
    end_date = date.today()
    start_date = end_date - timedelta(days=days - 1)
    report = ClinicalReport(
        patient_id=patient.id,
        start_date=start_date,
        end_date=end_date,
        analytical_payload=payload,
        ai_summary=summary_dict,
        is_fallback_template=is_fallback,
        generated_by=current_user.id,
    )
    db.add(report)

    # Log audit entry
    audit = AuditLog(
        actor_id=current_user.id,
        patient_id=patient.id,
        action="GENERATE_CLINICAL_REPORT",
        details=f"Generated clinical summary (ai_enabled={ai_enabled}, fallback={is_fallback}) for {days} days.",
    )
    db.add(audit)
    await db.commit()

    return {
        "report_id": report.id,
        "ai_summary_enabled": ai_enabled,
        "ai_disabled_reason": ai_disabled_reason,
        "is_fallback_template": is_fallback,
        "ai_summary": summary_dict,
        "analytical_payload": payload,
        "generated_at": report.created_at,
    }


@router.get("/download-pdf")
async def download_clinical_pdf(
    patient_id: Optional[str] = Query(default=None),
    days: int = Query(default=30, ge=7, le=90),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Generates and downloads a watermarked clinical PDF document."""
    if current_user.role == "patient":
        p_res = await db.execute(
            select(PatientProfile)
            .where(PatientProfile.user_id == current_user.id)
            .options(selectinload(PatientProfile.user))
        )
        patient = p_res.scalars().first()
        if not patient:
            raise HTTPException(status_code=404, detail="Patient profile not found.")
    elif current_user.role == "doctor":
        if not patient_id:
            raise HTTPException(status_code=400, detail="patient_id required.")
        d_res = await db.execute(select(DoctorProfile).where(DoctorProfile.user_id == current_user.id))
        doctor = d_res.scalars().first()
        if not doctor:
            raise HTTPException(status_code=404, detail="Doctor profile not found.")

        # Check explicit access permission
        access_res = await db.execute(
            select(PatientDoctorAccess).where(
                PatientDoctorAccess.doctor_id == doctor.id,
                PatientDoctorAccess.patient_id == patient_id,
                PatientDoctorAccess.status == "active",
            )
        )
        if not access_res.scalars().first():
            raise HTTPException(status_code=403, detail="Not authorized to access this patient's records.")

        p_res = await db.execute(
            select(PatientProfile)
            .where(PatientProfile.id == patient_id)
            .options(selectinload(PatientProfile.user))
        )
        patient = p_res.scalars().first()
        if not patient:
            raise HTTPException(status_code=404, detail="Patient not found.")
    else:
        raise HTTPException(status_code=403, detail="Unauthorized.")

    # Find linked doctor info
    link_res = await db.execute(
        select(PatientDoctorAccess)
        .where(PatientDoctorAccess.patient_id == patient.id, PatientDoctorAccess.status == "active")
        .options(selectinload(PatientDoctorAccess.doctor).selectinload(DoctorProfile.user))
    )
    doc_link = link_res.scalars().first()
    doctor_info = None
    if doc_link and doc_link.doctor:
        doctor_info = {
            "full_name": doc_link.doctor.user.full_name,
            "clinic_name": doc_link.doctor.clinic_name,
        }

    payload = await _compile_deterministic_payload(patient, days, db)
    if _is_ai_summary_configured():
        # Zero-PII pseudonym only: the patient's name must never leave the system for Gemini.
        summary_dict, _ = await AISummarizationGateway.generate_clinical_summary(
            deterministic_payload=payload, patient_pseudonym=_patient_pseudonym(patient)
        )
    else:
        summary_dict = None

    end_date = date.today()
    start_date = end_date - timedelta(days=days - 1)
    pdf_bytes = ClinicalPDFGenerator.generate_report_pdf(
        patient_info={
            "full_name": patient.user.full_name,
            "birth_year": patient.birth_year,
            "straw_stage": patient.straw_stage,
        },
        doctor_info=doctor_info,
        start_date=start_date,
        end_date=end_date,
        analytics_payload=payload,
        ai_summary=summary_dict,
    )

    # Log audit
    audit = AuditLog(
        actor_id=current_user.id,
        patient_id=patient.id,
        action="EXPORT_PDF_REPORT",
        details=f"Exported clinical consultation PDF report for {days} days.",
    )
    db.add(audit)
    await db.commit()

    safe_name = "".join(c if (c.isascii() and (c.isalnum() or c in "-_")) else "_" for c in (patient.user.full_name or "Patient")).strip("_") or "Patient"
    return FastAPIResponse(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="Clinical_Summary_{safe_name}.pdf"'},
    )
