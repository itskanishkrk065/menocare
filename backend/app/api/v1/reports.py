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
    BleedingRecord, LabReport, LabAnalyte, PatientDoctorAccess, AuditLog, PatientMedication,
)
from backend.app.analytics.engine import DeterministicAnalyticsEngine
from backend.app.analytics.differential import DifferentialScreeningEngine
from backend.app.analytics.anomaly import AnomalyAlertEngine
from backend.app.analytics.patient_bundle import build_patient_bundle
from backend.app.analytics.unified_engine import EngineOptions, UnifiedClinicalEngine
from backend.app.services import engine_switches
from backend.app.analytics.canonical_score import (
    compute_canonical_symptom_score,
    evaluate_eligibility_snapshot,
)
from backend.app.analytics.cycle_predictor import predict_next_period
from backend.app.analytics.overview_summary import CODE_ALIASES, normalize_question_code
from backend.app.analytics.eligibility import evaluate_observation_eligibility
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
    patient: PatientProfile, days: int, db: AsyncSession, *, include_unified_state: bool = False
) -> dict:
    """Compiles the ground truth mathematical payload for a patient.

    ``include_unified_state`` adds the unified clinical state, built from the data this
    function has already loaded. Callers that store the payload or hand it to the narrative
    summarizer leave it off, so those stay exactly as before.
    """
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

    # 3. Verified Labs (chronologically ordered WITH report_date & unit for SI normalization & TTL)
    l_res = await db.execute(
        select(LabAnalyte, LabReport.report_date, LabReport.created_at)
        .join(LabReport, LabAnalyte.lab_report_id == LabReport.id)
        .where(LabReport.patient_id == patient.id, LabAnalyte.is_verified_by_user == True)
        .order_by(LabReport.report_date.asc().nulls_first(), LabReport.created_at.asc())
    )
    lab_rows = l_res.all()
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
    lab_markers_summary = [
        {
            "analyte_name": l.analyte_name,
            "numeric_value": l.numeric_value,
            "unit": l.unit,
            "flag": l.flag,
            "reference_range_low": l.reference_range_low,
            "reference_range_high": l.reference_range_high,
            "report_date": str(r_date) if r_date else None,
        }
        for l, r_date, _ in lab_rows
    ]

    # 4. ALL-TIME responses (chronologically ordered) for eligibility, canonical score & red flags
    all_resp_res = await db.execute(
        select(Response, Assessment.assessment_date, Assessment.id, Assessment.completed_at)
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
            "assessment_id": r.id,
            "completed_at": r.completed_at,
        }
        for r in all_resp_res.all()
    ]
    eligibility = evaluate_eligibility_snapshot(all_daily_records_dict)

    meds_res = await db.execute(
        select(PatientMedication).where(
            PatientMedication.patient_id == patient.id,
            PatientMedication.is_active == True,
        )
    )
    merged_meds: List[Any] = list(meds_res.scalars().all()) + list(patient.current_medications or [])

    patient_age = datetime.now(timezone.utc).year - patient.birth_year
    surg = patient.surgical_history if isinstance(patient.surgical_history, dict) else {}
    amenorrhea_days = int(surg.get("amenorrhea_days") or 0)

    canonical_score = compute_canonical_symptom_score(
        all_daily_records_dict,
        lifetime_complete_days=eligibility["gate_count_observation_days"],
    )
    cycle_prediction = predict_next_period(
        bleeding_records=bleeding_dicts,
        straw_stage=patient.straw_stage,
        patient_age=patient_age,
        surgical_history=surg,
        active_medications=merged_meds,
        amenorrhea_days=amenorrhea_days,
    )

    screenings, clinical_context = DifferentialScreeningEngine.evaluate_patient_differential_with_context(
        patient_age=patient_age,
        straw_stage=patient.straw_stage,
        daily_records=all_daily_records_dict,
        bleeding_records=bleeding_dicts,
        verified_labs=verified_labs_dict,
        total_recorded_days=eligibility["gate_count_observation_days"],
        amenorrhea_days=amenorrhea_days,
        lab_observations=lab_observations,
        surgical_history=surg,
        active_medications=merged_meds,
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
        total_recorded_days=eligibility["gate_count_observation_days"],
        amenorrhea_days=amenorrhea_days,
        lab_observations=lab_observations,
        surgical_history=surg,
        active_medications=merged_meds,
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

    payload = {
        "patient_id": patient.id,
        "evaluation_window_days": days,
        "adherence_rate_pct": adherence,
        "total_recorded_days": len(set(recorded_dates)),
        "canonical_symptom_score": canonical_score,
        "cycle_prediction": cycle_prediction,
        "diagnostic_eligibility": eligibility,
        "clinical_context": clinical_context,
        "symptom_trends": symptom_trends,
        "differential_screenings": screenings,
        "active_red_flags": active_red_flags,
        "verified_lab_markers": lab_markers_summary,
    }
    if include_unified_state and engine_switches.engine_on():
        payload["unified_state"] = UnifiedClinicalEngine.evaluate_patient(
            build_patient_bundle(
                patient_id=patient.id,
                as_of=end_date,
                patient_age=patient_age,
                straw_stage=patient.straw_stage,
                daily_records=all_daily_records_dict,
                bleeding_records=bleeding_dicts,
                verified_labs=verified_labs_dict,
                lab_observations=lab_observations,
                active_medications=merged_meds,
                surgical_history=surg,
                amenorrhea_days=amenorrhea_days,
                lifetime_complete_days=eligibility["gate_count_observation_days"],
                clock_source="report_window",
            ),
            options=EngineOptions(**engine_switches.option_values()),
        ).to_dict()
    return payload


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

    payload = await _compile_deterministic_payload(patient, days, db, include_unified_state=True)
    # The unified state goes back to the caller only; the stored report and the AI narrative
    # keep exactly the payload they had before.
    unified_state = payload.pop("unified_state", None)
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
        "unified_state": unified_state,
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
