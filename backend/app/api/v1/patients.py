import json
"""Patient profile management and doctor pairing endpoints."""

from datetime import datetime, date, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload, joinedload
from backend.app.core.database import gather_sessions, get_db
from backend.app.core.json_types import decode_json_if_serialized
from backend.app.models import (
    User,
    PatientProfile,
    DoctorProfile,
    DoctorPracticeCode,
    PatientDoctorAccess,
    AuditLog,
    Assessment,
    Response,
    PatientPersonalisationProfile,
    PatientPersonalGoal,
    DEFAULT_DASHBOARD_SECTIONS,
)
from backend.app.clinical.instruments import calculate_mrs_score
from backend.app.schemas import (
    PatientProfileResponse,
    LinkDoctorRequest,
    PersonalisationProfileResponse,
    PersonalisationPreferencesUpdate,
    ExperienceSettingsPayload,
    PersonalGoalCreate,
    PersonalGoalUpdate,
    PersonalGoalResponse,
    DEFAULT_DASHBOARD_SECTION_ORDER,
    DashboardLayoutPayload,
    get_default_dashboard_layout,
)
from backend.app.api.deps import get_current_user, get_current_patient

router = APIRouter()


class PatientProfileDetailResponse(PatientProfileResponse):
    logging_streak_days: int = 0
    latest_mrs_score: Optional[int] = None


@router.get("/profile", response_model=PatientProfileDetailResponse)
async def get_patient_profile(
    patient: PatientProfile = Depends(get_current_patient),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieves patient profile with linked doctor information, logging streak, and latest MRS score."""
    today = date.today()

    # The active doctor link, the check-in dates and the MRS answers do not depend on each
    # other, so they are asked at the same time instead of one after the other. The link's
    # doctor, and that doctor's user, follow the link in one SELECT (a lookup by primary key).
    async def read_active_link(session: AsyncSession):
        link = (await session.execute(
            select(PatientDoctorAccess)
            .where(PatientDoctorAccess.patient_id == patient.id, PatientDoctorAccess.status == "active")
        )).scalars().first()
        if link is None:
            return None, None
        doctor = (await session.execute(
            select(DoctorProfile)
            .where(DoctorProfile.id == link.doctor_id)
            .options(joinedload(DoctorProfile.user, innerjoin=False))
        )).scalars().first()
        return link, doctor

    async def read_checkin_dates(session: AsyncSession):
        return (await session.execute(
            select(Assessment.assessment_date)
            .where(
                Assessment.patient_id == patient.id,
                Assessment.assessment_date <= today,
            )
            .distinct()
        )).scalars().all()

    async def read_mrs_answers(session: AsyncSession):
        return (await session.execute(
            select(
                Assessment.id,
                Assessment.assessment_date,
                Response.question_code,
                Response.intensity,
            )
            .join(Response, Response.assessment_id == Assessment.id)
            .where(
                Assessment.patient_id == patient.id,
                Response.question_code.like("MRS_%"),
            )
            .order_by(Assessment.assessment_date.desc(), Assessment.completed_at.desc())
        )).all()

    (active_link, active_link_doctor), checkin_date_rows, mrs_rows = await gather_sessions(
        read_active_link, read_checkin_dates, read_mrs_answers
    )

    doctor_name = None
    doctor_id = None
    if active_link and active_link_doctor and active_link_doctor.user:
        doctor_name = active_link_doctor.user.full_name
        doctor_id = active_link.doctor_id

    # Compute consecutive daily check-in streak ending today or yesterday
    logged_dates = {d for d in checkin_date_rows if d is not None}

    if today in logged_dates:
        cursor: Optional[date] = today
    elif (today - timedelta(days=1)) in logged_dates:
        cursor = today - timedelta(days=1)
    else:
        cursor = None

    logging_streak_days = 0
    while cursor is not None and cursor in logged_dates:
        logging_streak_days += 1
        cursor -= timedelta(days=1)

    # Compute latest MRS score from latest MRS Assessment or surgical_history
    assess_mrs_score: Optional[int] = None
    assess_mrs_date: Optional[date] = None
    if mrs_rows:
        latest_aid = mrs_rows[0][0]
        assess_mrs_date = mrs_rows[0][1]
        mrs_map = {
            row[2]: int(row[3])
            for row in mrs_rows
            if row[0] == latest_aid and row[3] is not None
        }
        if mrs_map:
            assess_mrs_score = calculate_mrs_score(mrs_map)["total_score"]

    surg = patient.surgical_history if isinstance(patient.surgical_history, dict) else {}
    hist_mrs_score: Optional[int] = None
    if surg.get("latest_mrs_total") is not None:
        try:
            hist_mrs_score = int(surg["latest_mrs_total"])
        except (TypeError, ValueError):
            hist_mrs_score = None
    elif isinstance(surg.get("baseline_mrs"), dict) and surg["baseline_mrs"].get("total_score") is not None:
        try:
            hist_mrs_score = int(surg["baseline_mrs"]["total_score"])
        except (TypeError, ValueError):
            hist_mrs_score = None

    hist_mrs_date: Optional[date] = None
    raw_hist_date = surg.get("latest_mrs_date")
    if isinstance(raw_hist_date, str):
        try:
            hist_mrs_date = date.fromisoformat(raw_hist_date[:10])
        except ValueError:
            hist_mrs_date = None

    if assess_mrs_score is not None and hist_mrs_score is not None:
        if hist_mrs_date is not None and (assess_mrs_date is None or hist_mrs_date >= assess_mrs_date):
            latest_mrs_score: Optional[int] = hist_mrs_score
        else:
            latest_mrs_score = assess_mrs_score
    else:
        latest_mrs_score = hist_mrs_score if hist_mrs_score is not None else assess_mrs_score

    return PatientProfileDetailResponse(
        id=patient.id,
        user_id=patient.user_id,
        full_name=current_user.full_name,
        birth_year=patient.birth_year,
        straw_stage=patient.straw_stage,
        linked_doctor_name=doctor_name,
        linked_doctor_id=doctor_id,
        created_at=patient.created_at,
        logging_streak_days=logging_streak_days,
        latest_mrs_score=latest_mrs_score,
    )


@router.post("/link-doctor")
async def link_doctor_by_code(
    payload: LinkDoctorRequest,
    patient: PatientProfile = Depends(get_current_patient),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Pairs a patient with a doctor using the doctor's practice code (e.g. 'DR-SHARMA-91A')."""
    clean_code = payload.practice_code.strip().upper()

    # Search for active practice code
    code_res = await db.execute(
        select(DoctorPracticeCode)
        .where(DoctorPracticeCode.code == clean_code, DoctorPracticeCode.is_active == True)
        .options(selectinload(DoctorPracticeCode.doctor).selectinload(DoctorProfile.user))
    )
    practice_code_record = code_res.scalar_one_or_none()

    if not practice_code_record or not practice_code_record.doctor:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invalid or expired doctor practice code. Please confirm the code with your clinician.",
        )

    doctor = practice_code_record.doctor

    # Check if existing link exists
    existing_link_res = await db.execute(
        select(PatientDoctorAccess).where(
            PatientDoctorAccess.patient_id == patient.id,
            PatientDoctorAccess.doctor_id == doctor.id,
        )
    )
    existing_link = existing_link_res.scalar_one_or_none()

    if existing_link:
        existing_link.status = "active"
        existing_link.linked_via_code = clean_code
        existing_link.linked_at = datetime.now(timezone.utc)
    else:
        new_link = PatientDoctorAccess(
            patient_id=patient.id,
            doctor_id=doctor.id,
            linked_via_code=clean_code,
            status="active",
        )
        db.add(new_link)

    # Log audit entry
    audit = AuditLog(
        actor_id=current_user.id,
        patient_id=patient.id,
        action="LINK_DOCTOR",
        details=f"Linked patient to Dr. {doctor.user.full_name} via code {clean_code}",
    )
    db.add(audit)
    await db.commit()

    return {
        "success": True,
        "message": f"Successfully linked your care record with Dr. {doctor.user.full_name}.",
        "doctor_name": doctor.user.full_name,
        "clinic_name": doctor.clinic_name,
        "clinic_phone": doctor.clinic_phone,
    }


@router.delete("/unlink-doctor")
async def unlink_doctor(
    patient: PatientProfile = Depends(get_current_patient),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Revokes clinician access to patient record (DPDPA consent revocation)."""
    links_res = await db.execute(
        select(PatientDoctorAccess).where(
            PatientDoctorAccess.patient_id == patient.id,
            PatientDoctorAccess.status == "active",
        )
    )
    active_links = links_res.scalars().all()

    for link in active_links:
        link.status = "revoked"
        link.revoked_at = datetime.now(timezone.utc)

    audit = AuditLog(
        actor_id=current_user.id,
        patient_id=patient.id,
        action="REVOKE_DOCTOR_ACCESS",
        details="Patient revoked clinician access to longitudinal health records.",
    )
    db.add(audit)
    await db.commit()

    return {"success": True, "message": "Doctor access successfully revoked."}


# ---------------------------------------------------------------------------
# Phase 1: Personal Health Profile, Priorities, Goals & Preferences (Private)
# ---------------------------------------------------------------------------

async def _build_personalisation_response(
    patient: PatientProfile,
    current_user: User,
    pref: PatientPersonalisationProfile | None,
    db: AsyncSession,
) -> PersonalisationProfileResponse:
    link_res = await db.execute(
        select(PatientDoctorAccess)
        .where(PatientDoctorAccess.patient_id == patient.id, PatientDoctorAccess.status == "active")
        .options(selectinload(PatientDoctorAccess.doctor).selectinload(DoctorProfile.user))
    )
    active_link = link_res.scalars().first()
    doctor_name = (
        active_link.doctor.user.full_name
        if active_link and active_link.doctor and active_link.doctor.user
        else None
    )

    if pref is None:
        return PersonalisationProfileResponse(
            patient_id=patient.id,
            full_name=current_user.full_name,
            email=current_user.email,
            birth_year=patient.birth_year,
            straw_stage=patient.straw_stage,
            linked_doctor_name=doctor_name,
            preferred_display_name=None,
            health_priorities=[],
            explanation_style="concise",
            default_reporting_period=30,
            dashboard_section_order=list(DEFAULT_DASHBOARD_SECTION_ORDER),
            hidden_secondary_sections=[],
            weekly_reflections_enabled=True,
            reminder_appointments_enabled=True,
            reminder_medication_time=None,
            reminder_checkin_enabled=False,
            medication_personal_notes=None,
            appearance_mode="light",
            accent_palette="sage",
            text_scale="standard",
            display_density="comfortable",
            motion_preference="standard",
            experience_settings=ExperienceSettingsPayload(),
            language="en",
            updated_at=None,
        )

    health_priorities = decode_json_if_serialized(pref.health_priorities, list)
    section_order = decode_json_if_serialized(pref.dashboard_section_order, list)
    hidden_sections = decode_json_if_serialized(pref.hidden_secondary_sections, list)
    exp_settings = decode_json_if_serialized(pref.experience_settings, dict)

    return PersonalisationProfileResponse(
        patient_id=patient.id,
        full_name=current_user.full_name,
        email=current_user.email,
        birth_year=patient.birth_year,
        straw_stage=patient.straw_stage,
        linked_doctor_name=doctor_name,
        preferred_display_name=pref.preferred_display_name,
        health_priorities=list(health_priorities if isinstance(health_priorities, list) else []),
        explanation_style=pref.explanation_style or "concise",
        default_reporting_period=pref.default_reporting_period or 30,
        dashboard_section_order=list(section_order if isinstance(section_order, list) and section_order else DEFAULT_DASHBOARD_SECTION_ORDER),
        hidden_secondary_sections=list(hidden_sections if isinstance(hidden_sections, list) else []),
        weekly_reflections_enabled=True if pref.weekly_reflections_enabled is None else bool(pref.weekly_reflections_enabled),
        reminder_appointments_enabled=True if pref.reminder_appointments_enabled is None else bool(pref.reminder_appointments_enabled),
        reminder_medication_time=pref.reminder_medication_time,
        reminder_checkin_enabled=False if pref.reminder_checkin_enabled is None else bool(pref.reminder_checkin_enabled),
        medication_personal_notes=pref.medication_personal_notes,
        appearance_mode=pref.appearance_mode or "light",
        accent_palette=pref.accent_palette or "sage",
        text_scale=pref.text_scale or "standard",
        display_density=pref.display_density or "comfortable",
        motion_preference=pref.motion_preference or "standard",
        experience_settings=ExperienceSettingsPayload.model_validate(exp_settings if isinstance(exp_settings, dict) else {}),
        language=pref.language or "en",
        updated_at=pref.updated_at,
    )

@router.get("/personalisation", response_model=PersonalisationProfileResponse)
async def get_personalisation_profile(
    patient: PatientProfile = Depends(get_current_patient),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieves the authenticated patient's private personalisation profile and preferences."""
    res = await db.execute(
        select(PatientPersonalisationProfile).where(
            PatientPersonalisationProfile.patient_id == patient.id
        )
    )
    pref = res.scalar_one_or_none()
    return await _build_personalisation_response(patient, current_user, pref, db)


@router.put("/personalisation", response_model=PersonalisationProfileResponse)
async def update_personalisation_profile(
    payload: PersonalisationPreferencesUpdate,
    patient: PatientProfile = Depends(get_current_patient),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Creates or updates the authenticated patient's priorities and experience preferences."""
    res = await db.execute(
        select(PatientPersonalisationProfile).where(
            PatientPersonalisationProfile.patient_id == patient.id
        )
    )
    pref = res.scalar_one_or_none()
    if pref is None:
        pref = PatientPersonalisationProfile(
            patient_id=patient.id,
            health_priorities=[],
            dashboard_section_order=list(DEFAULT_DASHBOARD_SECTIONS),
        )
        db.add(pref)

    fields_set = payload.model_fields_set
    if "preferred_display_name" in fields_set:
        pref.preferred_display_name = payload.preferred_display_name
    if "health_priorities" in fields_set and payload.health_priorities is not None:
        pref.health_priorities = list(payload.health_priorities)
    if "explanation_style" in fields_set and payload.explanation_style is not None:
        pref.explanation_style = payload.explanation_style
    if "default_reporting_period" in fields_set and payload.default_reporting_period is not None:
        pref.default_reporting_period = payload.default_reporting_period
    if "dashboard_section_order" in fields_set and payload.dashboard_section_order is not None:
        pref.dashboard_section_order = list(payload.dashboard_section_order)
    if "hidden_secondary_sections" in fields_set and payload.hidden_secondary_sections is not None:
        pref.hidden_secondary_sections = list(payload.hidden_secondary_sections)
    if "weekly_reflections_enabled" in fields_set and payload.weekly_reflections_enabled is not None:
        pref.weekly_reflections_enabled = payload.weekly_reflections_enabled
    if "reminder_appointments_enabled" in fields_set and payload.reminder_appointments_enabled is not None:
        pref.reminder_appointments_enabled = payload.reminder_appointments_enabled
    if "reminder_medication_time" in fields_set:
        pref.reminder_medication_time = payload.reminder_medication_time
    if "reminder_checkin_enabled" in fields_set and payload.reminder_checkin_enabled is not None:
        pref.reminder_checkin_enabled = payload.reminder_checkin_enabled
    if "medication_personal_notes" in fields_set:
        pref.medication_personal_notes = payload.medication_personal_notes
    if "appearance_mode" in fields_set and payload.appearance_mode is not None:
        pref.appearance_mode = payload.appearance_mode
    if "accent_palette" in fields_set and payload.accent_palette is not None:
        pref.accent_palette = payload.accent_palette
    if "text_scale" in fields_set and payload.text_scale is not None:
        pref.text_scale = payload.text_scale
    if "display_density" in fields_set and payload.display_density is not None:
        pref.display_density = payload.display_density
    if "motion_preference" in fields_set and payload.motion_preference is not None:
        pref.motion_preference = payload.motion_preference
    if "experience_settings" in fields_set and payload.experience_settings is not None:
        pref.experience_settings = payload.experience_settings.model_dump()
    if "language" in fields_set and payload.language is not None:
        pref.language = payload.language

    pref.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(pref)
    return await _build_personalisation_response(patient, current_user, pref, db)


@router.get("/goals", response_model=list[PersonalGoalResponse])
async def list_personal_goals(
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Lists the authenticated patient's private personal health goals."""
    res = await db.execute(
        select(PatientPersonalGoal)
        .where(PatientPersonalGoal.patient_id == patient.id)
        .order_by(PatientPersonalGoal.status.asc(), PatientPersonalGoal.created_at.desc())
    )
    return list(res.scalars().all())


@router.post("/goals", response_model=PersonalGoalResponse, status_code=status.HTTP_201_CREATED)
async def create_personal_goal(
    payload: PersonalGoalCreate,
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Creates a private personal health goal owned by the authenticated patient."""
    goal = PatientPersonalGoal(
        patient_id=patient.id,
        title=payload.title,
        description=payload.description,
        status="active",
        review_date=payload.review_date,
    )
    db.add(goal)
    await db.commit()
    await db.refresh(goal)
    return goal


@router.patch("/goals/{goal_id}", response_model=PersonalGoalResponse)
async def update_personal_goal(
    goal_id: str,
    payload: PersonalGoalUpdate,
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Updates a private personal health goal owned by the authenticated patient."""
    res = await db.execute(
        select(PatientPersonalGoal).where(
            PatientPersonalGoal.id == goal_id,
            PatientPersonalGoal.patient_id == patient.id,
        )
    )
    goal = res.scalar_one_or_none()
    if not goal:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Personal goal not found.",
        )

    fields_set = payload.model_fields_set
    if "title" in fields_set and payload.title is not None:
        goal.title = payload.title
    if "description" in fields_set:
        goal.description = payload.description
    if payload.clear_review_date:
        goal.review_date = None
    elif "review_date" in fields_set:
        goal.review_date = payload.review_date
    if "status" in fields_set and payload.status is not None:
        goal.status = payload.status
        goal.completed_at = (
            datetime.now(timezone.utc) if payload.status == "completed" else None
        )

    goal.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(goal)
    return goal


@router.delete("/goals/{goal_id}")
async def delete_personal_goal(
    goal_id: str,
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Deletes a private personal health goal owned by the authenticated patient."""
    res = await db.execute(
        select(PatientPersonalGoal).where(
            PatientPersonalGoal.id == goal_id,
            PatientPersonalGoal.patient_id == patient.id,
        )
    )
    goal = res.scalar_one_or_none()
    if not goal:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Personal goal not found.",
        )

    await db.delete(goal)
    await db.commit()
    return {"success": True, "id": goal_id}


# ---------------------------------------------------------------------------
# Phase 7: Modular Dashboard Layout Persistence & Validation
# ---------------------------------------------------------------------------

def _migrate_or_default_layout(raw_layout: Optional[dict]) -> DashboardLayoutPayload:
    """Migrates older layout versions or falls back cleanly to the default layout."""
    if not raw_layout or not isinstance(raw_layout, dict):
        return DashboardLayoutPayload.model_validate(get_default_dashboard_layout())
    try:
        migrated = dict(raw_layout)
        if "version" not in migrated:
            migrated["version"] = 1
        if isinstance(migrated.get("items"), list):
            migrated["items"] = [
                {**it, "orientation": it.get("orientation") or "horizontal"}
                if isinstance(it, dict)
                else it
                for it in migrated["items"]
            ]
        return DashboardLayoutPayload.model_validate(migrated)
    except Exception:
        return DashboardLayoutPayload.model_validate(get_default_dashboard_layout())


@router.get("/dashboard-layout", response_model=DashboardLayoutPayload)
async def get_dashboard_layout(
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Returns the authenticated patient's saved modular dashboard layout (or default)."""
    res = await db.execute(
        select(PatientPersonalisationProfile).where(
            PatientPersonalisationProfile.patient_id == patient.id
        )
    )
    pref = res.scalar_one_or_none()
    return _migrate_or_default_layout(pref.dashboard_layout if pref else None)


@router.put("/dashboard-layout", response_model=DashboardLayoutPayload)
async def save_dashboard_layout(
    payload: DashboardLayoutPayload,
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Validates and persists the authenticated patient's modular dashboard layout."""
    res = await db.execute(
        select(PatientPersonalisationProfile).where(
            PatientPersonalisationProfile.patient_id == patient.id
        )
    )
    pref = res.scalar_one_or_none()
    if pref is None:
        pref = PatientPersonalisationProfile(
            patient_id=patient.id,
            health_priorities=[],
            dashboard_section_order=list(DEFAULT_DASHBOARD_SECTIONS),
        )
        db.add(pref)

    pref.dashboard_layout = payload.model_dump()
    pref.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(pref)
    return payload


@router.post("/dashboard-layout/reset", response_model=DashboardLayoutPayload)
async def reset_dashboard_layout(
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Restores the recommended default modular dashboard layout for the patient."""
    default_layout = get_default_dashboard_layout()
    res = await db.execute(
        select(PatientPersonalisationProfile).where(
            PatientPersonalisationProfile.patient_id == patient.id
        )
    )
    pref = res.scalar_one_or_none()
    if pref is None:
        pref = PatientPersonalisationProfile(
            patient_id=patient.id,
            health_priorities=[],
            dashboard_section_order=list(DEFAULT_DASHBOARD_SECTIONS),
            dashboard_layout=default_layout,
        )
        db.add(pref)
    else:
        pref.dashboard_layout = default_layout
        pref.updated_at = datetime.now(timezone.utc)

    await db.commit()
    return DashboardLayoutPayload.model_validate(default_layout)
