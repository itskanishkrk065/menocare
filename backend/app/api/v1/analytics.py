"""Deterministic time-series charts and differential screening endpoints."""

from datetime import datetime, date, timedelta, timezone
from typing import Dict, List, Optional, Any, Literal
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from backend.app.core.database import get_db
from backend.app.models import (
    User, PatientProfile, DoctorProfile, Assessment, Response, BleedingRecord,
    LabReport, LabAnalyte, PatientDoctorAccess, PatientMedication, MedicationLog,
    AnomalyAlert, AppointmentRequest,
)
from backend.app.analytics.engine import DeterministicAnalyticsEngine
from backend.app.analytics.differential import DifferentialScreeningEngine
from backend.app.analytics.canonical_score import evaluate_eligibility_snapshot
from backend.app.analytics.cycle_predictor import predict_next_period
from backend.app.analytics.patient_bundle import build_patient_bundle, load_patient_bundle, resolve_as_of
from backend.app.analytics.unified_engine import EngineOptions, UnifiedClinicalEngine
from backend.app.services import engine_switches
from backend.app.analytics.forecasting import forecast_patient
from backend.app.analytics.stage_estimator import estimate_stage
from backend.app.services.adaptive_questionnaire import ROTATING_QUESTION_BANK
from backend.app.services.clinical_state_service import open_alerts_statement, question_plan
from backend.app.services.feedback_service import load_feedback_summary
from backend.app.analytics.overview_summary import (
    build_patient_overview_payload,
    normalize_question_code,
    CORE_CANONICAL_CODES,
)
from backend.app.analytics.eligibility import evaluate_observation_eligibility
from backend.app.api.deps import get_current_user

router = APIRouter()


async def _resolve_patient_target(
    patient_id: Optional[str], current_user: User, db: AsyncSession
) -> PatientProfile:
    """Validates authorization and returns target patient profile."""
    if current_user.role == "patient":
        res = await db.execute(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
        patient = res.scalars().first()
        if not patient:
            raise HTTPException(status_code=404, detail="Patient profile not found.")
        return patient

    elif current_user.role == "doctor":
        if not patient_id:
            raise HTTPException(status_code=400, detail="Doctor must provide patient_id query parameter.")
        d_res = await db.execute(select(DoctorProfile).where(DoctorProfile.user_id == current_user.id))
        doctor = d_res.scalars().first()
        if not doctor:
            raise HTTPException(status_code=404, detail="Doctor profile not found.")

        # Check explicit access permission
        link_res = await db.execute(
            select(PatientDoctorAccess).where(
                PatientDoctorAccess.doctor_id == doctor.id,
                PatientDoctorAccess.patient_id == patient_id,
                PatientDoctorAccess.status == "active",
            )
        )
        if not link_res.scalars().first():
            raise HTTPException(status_code=403, detail="Not authorized to access this patient's records.")

        p_res = await db.execute(select(PatientProfile).where(PatientProfile.id == patient_id))
        patient = p_res.scalars().first()
        if not patient:
            raise HTTPException(status_code=404, detail="Patient not found.")
        return patient

    raise HTTPException(status_code=403, detail="Unauthorized.")


@router.get("/patient-overview")
async def get_patient_overview(
    days: int = Query(default=30, description="Reporting window in days (7, 30, 60, or 90)"),
    tz: Optional[str] = Query(default=None, description="IANA timezone e.g. Asia/Kolkata"),
    client_date: Optional[date] = Query(default=None, description="Optional local date override YYYY-MM-DD"),
    patient_id: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Unified, deterministic Patient Dashboard overview (metric_version=2.0.0)."""
    if days not in (7, 30, 60, 90):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="days must be one of 7, 30, 60, or 90.",
        )
    patient = await _resolve_patient_target(patient_id, current_user, db)

    tz_label = "UTC"
    if client_date is not None:
        local_today = client_date
        tz_label = tz or "client_local"
    elif tz:
        try:
            local_today = datetime.now(ZoneInfo(tz)).date()
            tz_label = tz
        except Exception:
            local_today = datetime.now(timezone.utc).date()
    else:
        local_today = datetime.now(timezone.utc).date()

    prev_start = local_today - timedelta(days=(2 * days) - 1)

    # Optimized batch queries (1 per table, scoped strictly to patient_id)
    assess_res = await db.execute(
        select(Assessment)
        .where(
            Assessment.patient_id == patient.id,
            Assessment.assessment_date >= prev_start,
            Assessment.assessment_date <= local_today,
        )
        .order_by(Assessment.assessment_date.asc(), Assessment.completed_at.asc())
        .options(selectinload(Assessment.responses))
    )
    assessments = assess_res.scalars().all()

    meds_res = await db.execute(
        select(PatientMedication).where(
            PatientMedication.patient_id == patient.id,
            PatientMedication.is_active == True,
        )
    )
    medications = meds_res.scalars().all()
    active_med_ids = [m.id for m in medications]

    curr_start = local_today - timedelta(days=days - 1)
    if active_med_ids:
        med_logs_res = await db.execute(
            select(MedicationLog)
            .where(
                MedicationLog.patient_id == patient.id,
                MedicationLog.medication_id.in_(active_med_ids),
                MedicationLog.log_date >= curr_start,
                MedicationLog.log_date <= local_today,
            )
            .order_by(MedicationLog.logged_at.asc())
        )
        med_logs = med_logs_res.scalars().all()
    else:
        med_logs = []

    labs_res = await db.execute(
        select(LabReport).where(LabReport.patient_id == patient.id)
    )
    lab_reports = labs_res.scalars().all()

    alerts_res = await db.execute(
        select(AnomalyAlert).where(AnomalyAlert.patient_id == patient.id)
    )
    alerts = alerts_res.scalars().all()

    appts_res = await db.execute(
        select(AppointmentRequest)
        .where(AppointmentRequest.patient_id == patient.id)
        .order_by(AppointmentRequest.created_at.desc())
    )
    appointments = appts_res.scalars().all()

    # Fetch bleeding records for Next Predicted Period engine
    bleeding_res = await db.execute(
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
        for b in bleeding_res.scalars().all()
    ]

    # Compute lifetime 30-day diagnostic observation eligibility + continuity + canonical score across all-time assessments
    all_resp_res = await db.execute(
        select(
            Response.question_code,
            Response.intensity,
            Response.notes,
            Assessment.assessment_date,
            Assessment.id,
            Assessment.completed_at,
        )
        .join(Assessment, Response.assessment_id == Assessment.id)
        .where(Assessment.patient_id == patient.id)
        .order_by(Assessment.assessment_date.asc(), Assessment.completed_at.asc())
    )
    all_time_daily_records = [
        {
            "question_code": q_code,
            "intensity": intensity,
            "notes": notes,
            "date": str(a_date),
            "assessment_id": a_id,
            "completed_at": comp_at,
        }
        for q_code, intensity, notes, a_date, a_id, comp_at in all_resp_res.all()
    ]
    eligibility = evaluate_eligibility_snapshot(all_time_daily_records, today=local_today)

    merged_meds_for_cycle: List[Any] = list(medications) + list(patient.current_medications or [])

    payload = build_patient_overview_payload(
        local_today=local_today,
        days=days,
        timezone_label=tz_label,
        assessments=assessments,
        medications=medications,
        med_logs=med_logs,
        lab_reports=lab_reports,
        alerts=alerts,
        appointments=appointments,
        all_time_eligibility=eligibility,
        bleeding_records=bleeding_dicts,
        straw_stage=patient.straw_stage,
        patient_age=local_today.year - patient.birth_year,
        surgical_history=patient.surgical_history if isinstance(patient.surgical_history, dict) else {},
        all_time_daily_records=all_time_daily_records,
    )
    # Re-run cycle prediction with merged profile + structured medications so Mirena/HRT strings are respected
    surg = patient.surgical_history if isinstance(patient.surgical_history, dict) else {}
    payload["cycle_prediction"] = predict_next_period(
        bleeding_records=bleeding_dicts,
        straw_stage=patient.straw_stage,
        patient_age=local_today.year - patient.birth_year,
        surgical_history=surg,
        active_medications=merged_meds_for_cycle,
        amenorrhea_days=int(surg.get("amenorrhea_days") or 0),
        today=local_today,
    )
    payload["diagnostic_eligibility"] = eligibility
    return payload


@router.get("/charts")
async def get_time_series_charts(
    days: int = Query(default=30, ge=7, le=365),
    tz: Optional[str] = Query(default=None, description="IANA timezone e.g. Asia/Kolkata"),
    client_date: Optional[date] = Query(default=None, description="Optional local date override YYYY-MM-DD"),
    patient_id: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Computes SMA-7 and SMA-30 time-series data for interactive frontend graphs."""
    patient = await _resolve_patient_target(patient_id, current_user, db)

    if client_date is not None:
        local_today = client_date
    elif tz:
        try:
            local_today = datetime.now(ZoneInfo(tz)).date()
        except Exception:
            local_today = datetime.now(timezone.utc).date()
    else:
        local_today = datetime.now(timezone.utc).date()

    start_date = local_today - timedelta(days=days - 1)

    # Fetch assessments in date range up to local_today ordered chronologically
    res = await db.execute(
        select(Assessment)
        .where(
            Assessment.patient_id == patient.id,
            Assessment.assessment_date >= start_date,
            Assessment.assessment_date <= local_today,
        )
        .order_by(Assessment.assessment_date.asc(), Assessment.completed_at.asc())
        .options(selectinload(Assessment.responses))
    )
    raw_assessments = res.scalars().all()

    # Deduplicate same-day assessments (keep latest per calendar date)
    latest_by_date: Dict[date, Assessment] = {}
    for a in raw_assessments:
        latest_by_date[a.assessment_date] = a
    assessments = [latest_by_date[d] for d in sorted(latest_by_date.keys())]

    # Organize by canonical symptom code (supporting both legacy and adaptive CORE_ codes)
    by_symptom: Dict[str, List[Dict[str, Any]]] = {code: [] for code in CORE_CANONICAL_CODES}

    recorded_dates = []
    for a in assessments:
        recorded_dates.append(a.assessment_date)
        resp_map: Dict[str, Any] = {}
        for r in a.responses:
            canon, is_known = normalize_question_code(r.question_code)
            if is_known and canon in by_symptom:
                resp_map[canon] = r
        for code in by_symptom.keys():
            r = resp_map.get(code)
            if r is not None and r.intensity is not None:
                by_symptom[code].append({
                    "date": str(a.assessment_date),
                    "intensity": r.intensity,
                    "frequency_count": r.frequency_count,
                })

    # Compute moving averages for each symptom
    smoothed_charts: Dict[str, Any] = {}
    symptom_summary: Dict[str, Any] = {}

    symptom_labels = {
        "VM_HF": "Hot Flashes",
        "VM_NS": "Night Sweats",
        "SL_SQ": "Sleep Disruption",
        "PS_MD": "Mood Swings",
        "PS_AX": "Anxiety",
        "PH_FT": "Fatigue",
    }

    for code, series in by_symptom.items():
        smoothed_charts[code] = DeterministicAnalyticsEngine.compute_moving_averages(series)
        intensities = [item["intensity"] for item in series]
        metrics = DeterministicAnalyticsEngine.calculate_symptom_metrics(intensities)
        mk_test = DeterministicAnalyticsEngine.mann_kendall_trend_test(intensities)

        current_sma30 = smoothed_charts[code][-1]["sma_30"] if smoothed_charts[code] else 0.0

        symptom_summary[code] = {
            "name": symptom_labels.get(code, code),
            "trend": mk_test["trend"],
            "confidence": mk_test["confidence"],
            "p_value": mk_test["p_value"],
            "presence_rate_pct": metrics["presence_rate_pct"],
            "mean_intensity": metrics["mean_intensity"],
            "current_sma_30": current_sma30,
        }

    adherence_pct = DeterministicAnalyticsEngine.calculate_adherence_rate(
        recorded_dates, start_date, local_today
    )

    return {
        "evaluation_window_days": days,
        "adherence_rate_pct": adherence_pct,
        "total_recorded_days": len(set(recorded_dates)),
        "symptom_summary": symptom_summary,
        "time_series_data": smoothed_charts,
    }


@router.get("/cycle-prediction")
async def get_cycle_prediction(
    tz: Optional[str] = Query(default=None, description="IANA timezone e.g. Asia/Kolkata"),
    client_date: Optional[date] = Query(default=None, description="Optional local date override YYYY-MM-DD"),
    patient_id: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Deterministically estimates the next menstrual period & cycle regularity."""
    patient = await _resolve_patient_target(patient_id, current_user, db)
    if client_date is not None:
        local_today = client_date
    elif tz:
        try:
            local_today = datetime.now(ZoneInfo(tz)).date()
        except Exception:
            local_today = datetime.now(timezone.utc).date()
    else:
        local_today = datetime.now(timezone.utc).date()

    bleeding_res = await db.execute(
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
        for b in bleeding_res.scalars().all()
    ]

    meds_res = await db.execute(
        select(PatientMedication).where(
            PatientMedication.patient_id == patient.id,
            PatientMedication.is_active == True,
        )
    )
    merged_meds: List[Any] = list(meds_res.scalars().all()) + list(patient.current_medications or [])
    surg = patient.surgical_history if isinstance(patient.surgical_history, dict) else {}

    return predict_next_period(
        bleeding_records=bleeding_dicts,
        straw_stage=patient.straw_stage,
        patient_age=local_today.year - patient.birth_year,
        surgical_history=surg,
        active_medications=merged_meds,
        amenorrhea_days=int(surg.get("amenorrhea_days") or 0),
        today=local_today,
    )


@router.get("/differential")
async def get_differential_screenings(
    patient_id: Optional[str] = Query(default=None),
    tz: Optional[str] = Query(default=None, description="IANA timezone e.g. Asia/Kolkata"),
    client_date: Optional[date] = Query(default=None, description="Optional local date override YYYY-MM-DD"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Evaluates longitudinal data against the 15-condition differential screening matrix."""
    patient = await _resolve_patient_target(patient_id, current_user, db)

    # Fetch daily symptoms ordered chronologically (including assessment_id & completed_at for backfill guard)
    resp_res = await db.execute(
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
        for r in resp_res.all()
    ]

    # Fetch bleeding records ordered chronologically
    bleeding_res = await db.execute(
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
        for b in bleeding_res.scalars().all()
    ]

    # Fetch verified lab markers ordered chronologically WITH report_date & unit for SI conversion & TTL
    labs_res = await db.execute(
        select(LabAnalyte, LabReport.report_date, LabReport.created_at)
        .join(LabReport, LabAnalyte.lab_report_id == LabReport.id)
        .where(LabReport.patient_id == patient.id, LabAnalyte.is_verified_by_user == True)
        .order_by(LabReport.report_date.asc().nulls_first(), LabReport.created_at.asc())
    )
    lab_rows = labs_res.all()
    verified_labs = {analyte.analyte_name: analyte.numeric_value for analyte, _, _ in lab_rows}
    lab_observations = [
        {
            "analyte_name": analyte.analyte_name,
            "numeric_value": analyte.numeric_value,
            "unit": analyte.unit,
            "report_date": r_date,
            "created_at": c_at,
        }
        for analyte, r_date, c_at in lab_rows
    ]

    meds_res = await db.execute(
        select(PatientMedication).where(
            PatientMedication.patient_id == patient.id,
            PatientMedication.is_active == True,
        )
    )
    merged_meds: List[Any] = list(meds_res.scalars().all()) + list(patient.current_medications or [])

    eligibility = evaluate_eligibility_snapshot(daily_records_dict)
    surg = patient.surgical_history if isinstance(patient.surgical_history, dict) else {}
    amenorrhea_days = int(surg.get("amenorrhea_days") or 0)

    matches, clinical_context = DifferentialScreeningEngine.evaluate_patient_differential_with_context(
        patient_age=datetime.now(timezone.utc).year - patient.birth_year,
        straw_stage=patient.straw_stage,
        daily_records=daily_records_dict,
        bleeding_records=bleeding_dicts,
        verified_labs=verified_labs,
        total_recorded_days=eligibility["gate_count_observation_days"],
        amenorrhea_days=amenorrhea_days,
        lab_observations=lab_observations,
        surgical_history=surg,
        active_medications=merged_meds,
    )

    # Unified state: exactly the data already loaded above, evaluated through one patient-local
    # clock. Additive only, and absent entirely while the engine is switched off.
    unified_state = None
    if engine_switches.engine_on():
        as_of, as_of_source = resolve_as_of(client_date, tz)
        options = EngineOptions(**engine_switches.option_values())
        feedback = await load_feedback_summary(db, patient_ids=[patient.id]) if options.feedback_summary else {}
        unified_state = UnifiedClinicalEngine.evaluate_patient(
            build_patient_bundle(
                patient_id=patient.id,
                as_of=as_of,
                patient_age=as_of.year - patient.birth_year,
                straw_stage=patient.straw_stage,
                daily_records=daily_records_dict,
                bleeding_records=bleeding_dicts,
                verified_labs=verified_labs,
                lab_observations=lab_observations,
                active_medications=merged_meds,
                surgical_history=surg,
                amenorrhea_days=amenorrhea_days,
                lifetime_complete_days=eligibility["gate_count_observation_days"],
                clock_source=as_of_source,
            ),
            feedback=feedback,
            options=options,
        ).to_dict()

    payload = {
        "patient_id": patient.id,
        "straw_stage": patient.straw_stage,
        "screenings": matches,
        "verified_labs_used": verified_labs,
        "eligibility": eligibility,
        "continuity": clinical_context["continuity"],
        "clinical_context": clinical_context,
        "suggested_workups": clinical_context["suggested_workups"],
        "suppressed_rules": clinical_context["suppressed_rules"],
        "confounder_notes": clinical_context["confounder_notes"],
        "lab_audit": clinical_context["lab_audit"],
        "total_recorded_days": eligibility["valid_observation_days"],
        "required_observation_days": 30,
        "is_eligible_for_differential": (
            eligibility["is_eligible"]
            and clinical_context["screening_gate"] in ("open", "degraded")
        ),
    }
    if unified_state is not None:
        payload["unified_state"] = unified_state
    return payload


@router.get("/unified-state")
async def get_unified_clinical_state(
    tz: Optional[str] = Query(default=None, description="IANA timezone e.g. Asia/Kolkata"),
    client_date: Optional[date] = Query(default=None, description="Optional local date override YYYY-MM-DD"),
    patient_id: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Evaluates the patient with every clinical engine through one clock and one output.

    Answers 404 while the engine is switched off.

    Returns the ``UnifiedClinicalState`` (schema 1.0): reliability weight and screening gate,
    Tier A red flags, the 15-condition evidence table with exact log-odds attribution, the
    robust shift and cycle pass-throughs, a read-only reconciliation of open alerts, triage
    evidence and a plain-language patient summary. Probabilities are uncalibrated evidence
    scores, not diagnoses. ``client_date`` or ``tz`` sets the patient-local ``as_of`` date.
    """
    patient = await _resolve_patient_target(patient_id, current_user, db)
    as_of, as_of_source = resolve_as_of(client_date, tz)
    bundle = await load_patient_bundle(db, patient, as_of, clock_source=as_of_source)

    open_alerts = (await db.execute(open_alerts_statement(patient.id))).scalars().all()

    options = _require_engine()
    feedback = await load_feedback_summary(db, patient_ids=[patient.id]) if options.feedback_summary else {}
    state = UnifiedClinicalEngine.evaluate_patient(bundle, open_alerts=open_alerts, feedback=feedback, options=options)
    return {
        "as_of": as_of.isoformat(),
        "as_of_source": as_of_source,
        "unified_state": state.to_dict(),
    }


def _as_of_params(tz: Optional[str], client_date: Optional[date]):
    return resolve_as_of(client_date, tz)


def _require_engine(feature: Optional[str] = None) -> EngineOptions:
    """404 when the engine, or the part being asked for, is switched off (the app behaves as before it existed)."""
    switches = engine_switches.current()
    if not switches["engine"] or (feature is not None and not switches[feature]):
        raise HTTPException(status_code=404, detail="This part of the unified clinical engine is switched off.")
    return EngineOptions(**engine_switches.option_values())


@router.get("/stage")
async def get_stage_estimate(
    tz: Optional[str] = Query(default=None, description="IANA timezone e.g. Asia/Kolkata"),
    client_date: Optional[date] = Query(default=None, description="Optional local date override YYYY-MM-DD"),
    patient_id: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Derives the STRAW+10 stage from the patient's own data and compares it with the reported stage."""
    _require_engine("stage_estimation")
    patient = await _resolve_patient_target(patient_id, current_user, db)
    as_of, as_of_source = _as_of_params(tz, client_date)
    bundle = await load_patient_bundle(db, patient, as_of, clock_source=as_of_source)
    return estimate_stage(
        bleeding_records=bundle.bleeding_records, patient_age=bundle.patient_age,
        surgical_history=bundle.surgical_history, active_medications=bundle.active_medications,
        lab_observations=bundle.lab_observations, reported_stage=bundle.straw_stage,
        amenorrhea_days=bundle.amenorrhea_days, today=as_of,
    )


@router.get("/forecast")
async def get_symptom_forecast(
    horizon_days: int = Query(default=7, ge=1, le=14, description="Days ahead to forecast"),
    tz: Optional[str] = Query(default=None, description="IANA timezone e.g. Asia/Kolkata"),
    client_date: Optional[date] = Query(default=None, description="Optional local date override YYYY-MM-DD"),
    patient_id: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Next-week outlook per core symptom, with an 80% interval and its own backtest."""
    _require_engine("forecast")
    patient = await _resolve_patient_target(patient_id, current_user, db)
    as_of, _ = _as_of_params(tz, client_date)
    bundle = await load_patient_bundle(db, patient, as_of, clock_source="forecast")
    return forecast_patient(bundle.daily_records, as_of, horizon=horizon_days)


@router.get("/question-plan")
async def get_question_plan(
    tz: Optional[str] = Query(default=None, description="IANA timezone e.g. Asia/Kolkata"),
    client_date: Optional[date] = Query(default=None, description="Optional local date override YYYY-MM-DD"),
    patient_id: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Ranks the rotating questions by expected information gain (read-only; ranking only)."""
    _require_engine()
    patient = await _resolve_patient_target(patient_id, current_user, db)
    as_of, _ = _as_of_params(tz, client_date)
    return await question_plan(
        db,
        patient_id=patient.id,
        as_of=as_of,
        candidate_codes=[q["code"] for q in ROTATING_QUESTION_BANK],
        names={q["code"]: str(q.get("text") or q.get("name") or q["code"]) for q in ROTATING_QUESTION_BANK},
    )
