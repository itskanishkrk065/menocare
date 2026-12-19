"""Doctor dashboard and clinical patient management endpoints."""

from datetime import datetime, date, timedelta, timezone
import random
import string
from typing import Optional, List, Dict, Any
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status, Body
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_
from sqlalchemy.orm import selectinload
from backend.app.core.database import gather_sessions, get_db
from backend.app.models import (
    User, DoctorProfile, DoctorPracticeCode, PatientDoctorAccess, PatientProfile,
    AnomalyAlert, AuditLog, AppointmentRequest, DoctorClinicalNote, LabReport,
    LabAnalyte, Assessment, Response, BleedingRecord, PatientMedication,
    MedicationLog, PatientDoctorMessage
)
from backend.app.clinical.instruments import calculate_mrs_score
from backend.app.analytics.overview_summary import CODE_ALIASES, NON_SYMPTOM_CORE_CODES
from backend.app.schemas import DoctorProfileResponse, PracticeCodeResponse
from backend.app.api.deps import get_current_user, get_current_doctor
from backend.app.api.v1.panel_reads import (
    active_links,
    alerts_of,
    linked_patients_with_users,
    patient_name_of,
)

router = APIRouter()


async def _verify_active_patient_link(
    db: AsyncSession, doctor_id: str, patient_id: str
) -> None:
    link_res = await db.execute(
        select(PatientDoctorAccess).where(
            PatientDoctorAccess.doctor_id == doctor_id,
            PatientDoctorAccess.patient_id == patient_id,
            PatientDoctorAccess.status == "active",
        )
    )
    if not link_res.scalars().first():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to access this patient's records.",
        )


def _extract_history_mrs(surgical_history: Any) -> tuple[Optional[date], Optional[int]]:
    if not isinstance(surgical_history, dict):
        return None, None
    score: Optional[int] = None
    if surgical_history.get("latest_mrs_total") is not None:
        try:
            score = int(surgical_history["latest_mrs_total"])
        except (TypeError, ValueError):
            score = None
    elif (
        isinstance(surgical_history.get("baseline_mrs"), dict)
        and surgical_history["baseline_mrs"].get("total_score") is not None
    ):
        try:
            score = int(surgical_history["baseline_mrs"]["total_score"])
        except (TypeError, ValueError):
            score = None
    mrs_date: Optional[date] = None
    raw_date = surgical_history.get("latest_mrs_date")
    if isinstance(raw_date, str):
        try:
            mrs_date = date.fromisoformat(raw_date[:10])
        except ValueError:
            mrs_date = None
    return mrs_date, score


def _to_iso_sort_key(value: Any) -> str:
    if isinstance(value, datetime):
        dt = value.astimezone(timezone.utc) if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)
        return dt.strftime("%Y-%m-%dT%H:%M:%S.%fZ")
    if isinstance(value, date):
        return f"{value.isoformat()}T00:00:00.000000Z"
    return ""


class DoctorCreateAppointment(BaseModel):
    patient_id: str
    requested_date: date
    reason: str
    meeting_link: Optional[str] = None


class AppointmentStatusUpdate(BaseModel):
    status: str  # 'confirmed', 'completed', 'cancelled'
    meeting_link: Optional[str] = None
    doctor_notes: Optional[str] = None


class ClinicalNoteCreate(BaseModel):
    note_type: str = "soap"
    subjective: Optional[str] = None
    objective: Optional[str] = None
    assessment: Optional[str] = None
    plan: Optional[str] = None


class DoctorProfileUpdate(BaseModel):
    full_name: str
    specialty: Optional[str] = None
    license_number: Optional[str] = None
    clinic_name: Optional[str] = None
    clinic_phone: Optional[str] = None
    clinic_address: Optional[str] = None


@router.get("/profile", response_model=DoctorProfileResponse)
async def get_doctor_profile(
    doctor: DoctorProfile = Depends(get_current_doctor),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieves doctor profile with current active practice code."""
    # Find active practice code
    code_res = await db.execute(
        select(DoctorPracticeCode)
        .where(DoctorPracticeCode.doctor_id == doctor.id, DoctorPracticeCode.is_active == True)
        .order_by(DoctorPracticeCode.created_at.desc())
    )
    active_code = code_res.scalars().first()

    return DoctorProfileResponse(
        id=doctor.id,
        user_id=doctor.user_id,
        full_name=current_user.full_name,
        license_number=doctor.license_number,
        specialty=doctor.specialty,
        clinic_name=doctor.clinic_name,
        clinic_phone=doctor.clinic_phone,
        clinic_address=doctor.clinic_address,
        active_code=active_code.code if active_code else None,
    )


@router.put("/profile", response_model=DoctorProfileResponse)
async def update_doctor_profile(
    payload: DoctorProfileUpdate,
    doctor: DoctorProfile = Depends(get_current_doctor),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Updates doctor profile details and user full name."""
    cleaned_name = payload.full_name.strip()
    if not cleaned_name:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Full name cannot be empty",
        )

    current_user.full_name = cleaned_name
    cleaned_specialty = payload.specialty.strip() if payload.specialty else ""
    if cleaned_specialty:
        doctor.specialty = cleaned_specialty
    elif not doctor.specialty:
        doctor.specialty = "Menopause & Women's Health"
    doctor.license_number = payload.license_number.strip() if payload.license_number else None
    doctor.clinic_name = payload.clinic_name.strip() if payload.clinic_name else None
    doctor.clinic_phone = payload.clinic_phone.strip() if payload.clinic_phone else None
    doctor.clinic_address = payload.clinic_address.strip() if payload.clinic_address else None

    await db.commit()
    await db.refresh(current_user)
    await db.refresh(doctor)

    code_res = await db.execute(
        select(DoctorPracticeCode)
        .where(DoctorPracticeCode.doctor_id == doctor.id, DoctorPracticeCode.is_active == True)
        .order_by(DoctorPracticeCode.created_at.desc())
    )
    active_code = code_res.scalars().first()

    return DoctorProfileResponse(
        id=doctor.id,
        user_id=doctor.user_id,
        full_name=current_user.full_name,
        license_number=doctor.license_number,
        specialty=doctor.specialty,
        clinic_name=doctor.clinic_name,
        clinic_phone=doctor.clinic_phone,
        clinic_address=doctor.clinic_address,
        active_code=active_code.code if active_code else None,
    )


@router.get("/practice-code", response_model=PracticeCodeResponse)
async def get_practice_code(
    doctor: DoctorProfile = Depends(get_current_doctor),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieves the active practice pairing code to share with patients."""
    code_res = await db.execute(
        select(DoctorPracticeCode)
        .where(DoctorPracticeCode.doctor_id == doctor.id, DoctorPracticeCode.is_active == True)
        .order_by(DoctorPracticeCode.created_at.desc())
    )
    active_code = code_res.scalars().first()

    if not active_code:
        # Generate new one
        clean_name = "".join(c for c in current_user.full_name if c.isalpha()).upper()[:5] or "DOC"
        new_code_str = f"DR-{clean_name}-" + "".join(random.choices(string.ascii_uppercase + string.digits, k=4))
        active_code = DoctorPracticeCode(doctor_id=doctor.id, code=new_code_str, is_active=True)
        db.add(active_code)
        await db.commit()

    return PracticeCodeResponse(
        code=active_code.code,
        doctor_name=current_user.full_name,
        clinic_name=doctor.clinic_name,
        created_at=active_code.created_at,
    )


@router.get("/patients")
async def list_authorized_patients(
    doctor: DoctorProfile = Depends(get_current_doctor),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Lists all active patients linked to this doctor with comprehensive clinical findings."""
    # The links and the patients behind them (each with its user, in one SELECT) do not depend
    # on each other, so they are asked at the same time.
    links, patients = await gather_sessions(
        lambda session: active_links(session, doctor.id),
        lambda session: linked_patients_with_users(session, doctor.id),
    )
    active_patient_ids = [
        link.patient_id for link in links
        if link.patient_id in patients and patients[link.patient_id].user is not None
    ]

    mrs_by_patient: Dict[str, tuple[Optional[date], int]] = {}
    active_meds_by_patient: Dict[str, List[PatientMedication]] = {pid: [] for pid in active_patient_ids}
    inactive_meds_by_patient: Dict[str, set[str]] = {pid: set() for pid in active_patient_ids}
    alerts_by_patient: Dict[str, List[AnomalyAlert]] = {}
    if active_patient_ids:
        # The alerts are selected by the links' patient ids, the medications and the MRS answers
        # by the patients that have a user, so all three follow the links. They do not depend on
        # each other and are asked at the same time.
        async def read_alerts(session: AsyncSession):
            return await alerts_of(session, list(dict.fromkeys(link.patient_id for link in links)))

        async def read_medications(session: AsyncSession):
            return (await session.execute(
                select(PatientMedication)
                .where(PatientMedication.patient_id.in_(active_patient_ids))
                .order_by(PatientMedication.created_at.asc())
            )).scalars().all()

        async def read_mrs_answers(session: AsyncSession):
            return (await session.execute(
                select(
                    Assessment.patient_id,
                    Assessment.id,
                    Assessment.assessment_date,
                    Response.question_code,
                    Response.intensity,
                )
                .join(Response, Response.assessment_id == Assessment.id)
                .where(
                    Assessment.patient_id.in_(active_patient_ids),
                    Response.question_code.like("MRS_%"),
                )
                .order_by(Assessment.assessment_date.desc(), Assessment.completed_at.desc())
            )).all()

        alerts_by_patient, medication_rows, mrs_rows = await gather_sessions(
            read_alerts, read_medications, read_mrs_answers
        )
        for m in medication_rows:
            if m.is_active:
                active_meds_by_patient.setdefault(m.patient_id, []).append(m)
            else:
                m_name = (m.name or "").strip()
                m_dosage = (m.dosage or "").strip()
                if m_name:
                    inactive_meds_by_patient.setdefault(m.patient_id, set()).add(m_name.lower())
                    if m_dosage:
                        inactive_meds_by_patient[m.patient_id].add(f"{m_name} ({m_dosage})".lower())

        latest_aid_by_patient: Dict[str, str] = {}
        latest_date_by_patient: Dict[str, Optional[date]] = {}
        mrs_responses_by_patient: Dict[str, Dict[str, int]] = {}
        for p_id, a_id, a_date, q_code, intensity in mrs_rows:
            if p_id not in latest_aid_by_patient:
                latest_aid_by_patient[p_id] = a_id
                latest_date_by_patient[p_id] = a_date
                mrs_responses_by_patient[p_id] = {}
            if latest_aid_by_patient[p_id] == a_id and intensity is not None:
                mrs_responses_by_patient[p_id][q_code] = int(intensity)

        for p_id, resp_map in mrs_responses_by_patient.items():
            if resp_map:
                mrs_by_patient[p_id] = (
                    latest_date_by_patient.get(p_id),
                    calculate_mrs_score(resp_map)["total_score"],
                )

    patient_list = []
    for link in links:
        patient = patients.get(link.patient_id)
        if patient is None or patient.user is None:
            continue

        patient_alerts = alerts_by_patient.get(patient.id, [])
        unack_alerts = [a for a in patient_alerts if not a.is_acknowledged_by_doctor]
        has_red_flags = any(a.severity_level in ["urgent", "emergency"] for a in unack_alerts)

        alerts_summary = [
            {
                "id": a.id,
                "condition_name": a.condition_name,
                "severity_level": a.severity_level,
                "confidence_score": a.confidence_score,
                "description": a.description,
                "recommended_action": a.recommended_action,
                "is_acknowledged_by_doctor": a.is_acknowledged_by_doctor,
                "created_at": a.created_at.strftime("%Y-%m-%d") if a.created_at else None,
            }
            for a in patient_alerts
        ]

        hist_date, hist_mrs = _extract_history_mrs(patient.surgical_history)
        assess_entry = mrs_by_patient.get(patient.id)
        assess_date, assess_mrs = assess_entry if assess_entry else (None, None)
        if assess_mrs is not None and hist_mrs is not None:
            if hist_date is not None and (assess_date is None or hist_date >= assess_date):
                composite_mrs_score: Optional[int] = hist_mrs
            else:
                composite_mrs_score = assess_mrs
        else:
            composite_mrs_score = hist_mrs if hist_mrs is not None else assess_mrs

        merged_meds: List[str] = []
        seen_med_keys: set[str] = set()
        active_bare_names: set[str] = set()
        for m in active_meds_by_patient.get(patient.id, []):
            m_name = (m.name or "").strip()
            m_dosage = (m.dosage or "").strip()
            if not m_name:
                continue
            label = f"{m_name} ({m_dosage})" if m_dosage else m_name
            key = label.lower()
            if key not in seen_med_keys:
                seen_med_keys.add(key)
                active_bare_names.add(m_name.lower())
                merged_meds.append(label)

        inactive_keys = inactive_meds_by_patient.get(patient.id, set())
        raw_profile_meds = patient.current_medications or []
        if isinstance(raw_profile_meds, str):
            raw_profile_meds = [s.strip() for s in raw_profile_meds.split(",") if s.strip()]
        for item in raw_profile_meds:
            text = str(item or "").strip()
            if not text:
                continue
            tkey = text.lower()
            if tkey in seen_med_keys or tkey in active_bare_names or tkey in inactive_keys:
                continue
            seen_med_keys.add(tkey)
            merged_meds.append(text)

        patient_list.append({
            "patient_id": patient.id,
            "full_name": patient.user.full_name,
            "email": patient.user.email,
            "birth_year": patient.birth_year,
            "age": (date.today().year - patient.birth_year) if patient.birth_year else 48,
            "straw_stage": patient.straw_stage.replace("_", " ").title(),
            "linked_at": link.linked_at.strftime("%Y-%m-%d") if link.linked_at else None,
            "linked_doctor_name": current_user.full_name,
            "composite_mrs_score": composite_mrs_score,
            "unacknowledged_alerts_count": len(unack_alerts),
            "has_high_priority_alerts": has_red_flags,
            "alerts": alerts_summary,
            "surgical_history": patient.surgical_history,
            "current_medications": merged_meds,
        })

    return patient_list


@router.get("/overview")
async def get_doctor_overview(
    doctor: DoctorProfile = Depends(get_current_doctor),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Clinical Command Center KPI metrics: patient counts, alerts, appointments."""
    # 1-5. Five reads that do not depend on each other, asked at the same time instead of one
    # after the other: with a remote database each round trip costs about 100 ms, so one by one
    # they took several times as long. The patients named by today's appointments are read with
    # their users in one SELECT (panel_reads.linked_patients_with_users).
    today = date.today()
    active_patients_subq = select(PatientDoctorAccess.patient_id).where(
        PatientDoctorAccess.doctor_id == doctor.id,
        PatientDoctorAccess.status == "active",
    )

    async def read_patient_count(session: AsyncSession):
        return (await session.execute(
            select(func.count(PatientDoctorAccess.id)).where(
                PatientDoctorAccess.doctor_id == doctor.id,
                PatientDoctorAccess.status == "active",
            )
        )).scalar() or 0

    async def read_alerts(session: AsyncSession):
        return (await session.execute(
            select(AnomalyAlert)
            .join(PatientDoctorAccess, PatientDoctorAccess.patient_id == AnomalyAlert.patient_id)
            .where(
                PatientDoctorAccess.doctor_id == doctor.id,
                PatientDoctorAccess.status == "active",
                AnomalyAlert.is_acknowledged_by_doctor == False,
            )
        )).scalars().all()

    async def read_appointments(session: AsyncSession):
        return (await session.execute(
            select(AppointmentRequest)
            .where(
                AppointmentRequest.doctor_id == doctor.id,
                AppointmentRequest.patient_id.in_(active_patients_subq),
            )
            .order_by(AppointmentRequest.requested_date.asc())
        )).scalars().all()

    async def read_stage_counts(session: AsyncSession):
        return (await session.execute(
            select(PatientProfile.straw_stage, func.count(PatientProfile.id))
            .join(PatientDoctorAccess, PatientDoctorAccess.patient_id == PatientProfile.id)
            .where(
                PatientDoctorAccess.doctor_id == doctor.id,
                PatientDoctorAccess.status == "active",
            )
            .group_by(PatientProfile.straw_stage)
        )).all()

    # 1. Total linked patients
    total_patients, alerts, all_appts, patients, stage_rows = await gather_sessions(
        read_patient_count, read_alerts, read_appointments,
        lambda session: linked_patients_with_users(session, doctor.id),
        read_stage_counts,
    )

    # 2. Alerts breakdown
    critical_alerts = [a for a in alerts if a.severity_level in ["urgent", "emergency"]]

    # 3. Scheduled appointments for today & upcoming (active linked patients only)
    today_appts = [a for a in all_appts if a.requested_date == today and a.status != "cancelled"]

    # 4. STRAW stage breakdown (active linked patients only)
    stages = {(row[0] or "unclassified").replace("_", " ").title(): row[1] for row in stage_rows}

    return {
        "doctor_name": current_user.full_name,
        "clinic_name": doctor.clinic_name,
        "total_patients": total_patients,
        "active_alerts_count": len(alerts),
        "critical_red_flags_count": len(critical_alerts),
        "today_appointments_count": len(today_appts),
        "straw_distribution": stages,
        "today_appointments": [
            {
                "id": a.id,
                "patient_id": a.patient_id,
                "patient_name": patient_name_of(patients, a.patient_id),
                "requested_date": str(a.requested_date),
                "reason": a.reason,
                "status": a.status,
                "meeting_link": a.meeting_link,
            }
            for a in today_appts
        ],
    }


SYMPTOM_META = {
    "VM_HF": ("Hot Flashes", "Vasomotor"),
    "VM_NS": ("Night Sweats", "Vasomotor"),
    "SL_SQ": ("Sleep Disruption", "Sleep"),
    "SL_IN": ("Insomnia", "Sleep"),
    "SL_NW": ("Night Waking", "Sleep"),
    "PH_FT": ("Fatigue", "Somatic"),
    "SO_FT": ("Fatigue", "Somatic"),
    "SO_JA": ("Joint Pain", "Somatic"),
    "PS_MD": ("Mood Swings", "Mood"),
    "PS_AX": ("Anxiety", "Mood"),
    "MD_AN": ("Anxiety", "Mood"),
    "MD_MS": ("Mood Swings", "Mood"),
    "CG_BF": ("Brain Fog", "Cognitive"),
    "UG_VD": ("Vaginal Dryness", "Urogenital"),
    # All 18 Rotating Adaptive Symptoms
    "ROT_COG_FOG": ("Brain Fog", "Cognitive"),
    "ROT_COG_MEM": ("Memory Lapses", "Cognitive"),
    "ROT_PS_IRR": ("Irritability", "Mood"),
    "ROT_PS_CONF": ("Emotional Overwhelm", "Mood"),
    "ROT_SL_EMA": ("Early Awakening", "Sleep"),
    "ROT_VAS_DIZ": ("Dizziness & Lightheadedness", "Vasomotor"),
    "ROT_MSK_JNT": ("Joint Discomfort", "Somatic"),
    "ROT_MSK_BCK": ("Back & Pelvic Ache", "Somatic"),
    "ROT_URO_DRY": ("Vaginal Dryness", "Urogenital"),
    "ROT_URO_URG": ("Urinary Urgency", "Urogenital"),
    "ROT_URO_PAIN": ("Pelvic or Urogenital Discomfort", "Urogenital"),
    "ROT_CAR_PAL": ("Heart Palpitations", "Somatic"),
    "ROT_SKN_DRY": ("Skin Changes", "Somatic"),
    "ROT_GAS_BLT": ("Abdominal Bloating", "Somatic"),
    "ROT_SEX_LIB": ("Libido & Intimacy Changes", "Urogenital"),
    "ROT_NEU_HA": ("Headaches & Migraines", "Somatic"),
    "ROT_THY_CHL": ("Cold Sensitivity", "Somatic"),
    "ROT_MET_APP": ("Appetite & Cravings", "Somatic"),
}


def _canonicalize_symptom_code(raw_code: Optional[str]) -> Optional[str]:
    """Maps legacy and adaptive CORE_ codes to canonical codes; skips non-symptom metadata codes."""
    if not raw_code:
        return None
    code = str(raw_code).strip()
    if (
        code in NON_SYMPTOM_CORE_CODES
        or code == "CORE_BL_STAT"
        or code.startswith("ADAPT_")
        or code.upper().startswith("MRS_")
    ):
        return None
    return CODE_ALIASES.get(code, code)


@router.get("/analytics")
async def get_doctor_analytics(
    days: int = 30,
    doctor: DoctorProfile = Depends(get_current_doctor),
    db: AsyncSession = Depends(get_db),
):
    """Real longitudinal cohort symptom analytics across active linked patients."""
    window_days = max(7, min(days, 90))

    links_res = await db.execute(
        select(PatientDoctorAccess.patient_id).where(
            PatientDoctorAccess.doctor_id == doctor.id,
            PatientDoctorAccess.status == "active",
        )
    )
    patient_ids = [r[0] for r in links_res.all()]
    if not patient_ids:
        return {
            "window_days": window_days,
            "window_start": None,
            "window_end": None,
            "total_linked_patients": 0,
            "active_logging_patients": 0,
            "total_checkins_in_window": 0,
            "daily_series": [],
            "symptom_prevalence": [],
            "stage_distribution": [],
        }

    max_date_res = await db.execute(
        select(func.max(Assessment.assessment_date)).where(
            Assessment.patient_id.in_(patient_ids)
        )
    )
    latest_date = max_date_res.scalar() or date.today()
    window_start = latest_date - timedelta(days=window_days - 1)

    assess_res = await db.execute(
        select(
            Assessment.id,
            Assessment.patient_id,
            Assessment.assessment_date,
        ).where(
            Assessment.patient_id.in_(patient_ids),
            Assessment.assessment_date >= window_start,
            Assessment.assessment_date <= latest_date,
        )
    )
    assessments = assess_res.all()
    assess_map = {a[0]: (a[1], a[2]) for a in assessments}
    assess_ids = list(assess_map.keys())
    active_patients = len({a[1] for a in assessments})

    daily_buckets: Dict[date, Dict[str, Any]] = {}
    symptom_buckets: Dict[str, Dict[str, Any]] = {}

    if assess_ids:
        resp_res = await db.execute(
            select(
                Response.assessment_id,
                Response.question_code,
                Response.intensity,
            ).where(
                Response.assessment_id.in_(assess_ids),
                Response.intensity.isnot(None),
            )
        )
        for assess_id, q_code, intensity in resp_res.all():
            canon_code = _canonicalize_symptom_code(q_code)
            if not canon_code:
                continue
            p_id, a_date = assess_map[assess_id]
            d_entry = daily_buckets.setdefault(
                a_date,
                {
                    "patients": set(),
                    "all": [],
                    "vasomotor": [],
                    "sleep": [],
                    "mood": [],
                    "somatic": [],
                },
            )
            d_entry["patients"].add(p_id)
            d_entry["all"].append(float(intensity))

            label, domain = SYMPTOM_META.get(
                canon_code, (canon_code.replace("_", " ").title(), "Other")
            )
            if domain == "Vasomotor":
                d_entry["vasomotor"].append(float(intensity))
            elif domain == "Sleep":
                d_entry["sleep"].append(float(intensity))
            elif domain == "Mood":
                d_entry["mood"].append(float(intensity))
            elif domain == "Somatic":
                d_entry["somatic"].append(float(intensity))

            s_entry = symptom_buckets.setdefault(
                canon_code,
                {
                    "code": canon_code,
                    "label": label,
                    "domain": domain,
                    "values": [],
                    "mod_sev": 0,
                },
            )
            s_entry["values"].append(float(intensity))
            if intensity >= 2:
                s_entry["mod_sev"] += 1

    def _mean(vals: List[float]) -> Optional[float]:
        return round(sum(vals) / len(vals), 2) if vals else None

    daily_series = []
    for d in sorted(daily_buckets.keys()):
        b = daily_buckets[d]
        daily_series.append(
            {
                "date": str(d),
                "checkins_count": len(b["patients"]),
                "avg_intensity": _mean(b["all"]),
                "vasomotor_avg": _mean(b["vasomotor"]),
                "sleep_avg": _mean(b["sleep"]),
                "mood_avg": _mean(b["mood"]),
                "somatic_avg": _mean(b["somatic"]),
            }
        )

    symptom_prevalence = []
    for code, s in symptom_buckets.items():
        n = len(s["values"])
        symptom_prevalence.append(
            {
                "code": code,
                "label": s["label"],
                "domain": s["domain"],
                "avg_intensity": round(sum(s["values"]) / n, 2),
                "moderate_severe_pct": round((s["mod_sev"] / n) * 100),
                "entries_count": n,
            }
        )
    symptom_prevalence.sort(key=lambda x: x["avg_intensity"], reverse=True)

    stage_res = await db.execute(
        select(PatientProfile.straw_stage, func.count(PatientProfile.id))
        .where(PatientProfile.id.in_(patient_ids))
        .group_by(PatientProfile.straw_stage)
    )
    stage_distribution = [
        {
            "stage": (row[0] or "unknown").replace("_", " ").title(),
            "count": row[1],
        }
        for row in stage_res.all()
    ]

    return {
        "window_days": window_days,
        "window_start": str(window_start),
        "window_end": str(latest_date),
        "total_linked_patients": len(patient_ids),
        "active_logging_patients": active_patients,
        "total_checkins_in_window": len(assessments),
        "daily_series": daily_series,
        "symptom_prevalence": symptom_prevalence,
        "stage_distribution": stage_distribution,
    }


@router.post("/appointments")
async def create_doctor_appointment(
    payload: DoctorCreateAppointment,
    doctor: DoctorProfile = Depends(get_current_doctor),
    db: AsyncSession = Depends(get_db),
):
    """Doctor schedules or initiates a clinical meeting with a patient."""
    # Verify link
    link = await db.execute(
        select(PatientDoctorAccess).where(
            PatientDoctorAccess.doctor_id == doctor.id,
            PatientDoctorAccess.patient_id == payload.patient_id,
            PatientDoctorAccess.status == "active",
        )
    )
    if not link.scalar_one_or_none():
        raise HTTPException(status_code=403, detail="Patient is not authorized under this doctor.")

    appt = AppointmentRequest(
        patient_id=payload.patient_id,
        doctor_id=doctor.id,
        requested_date=payload.requested_date,
        reason=payload.reason,
        status="confirmed",
        meeting_link=payload.meeting_link or f"https://meet.jit.si/MenoCare-{payload.patient_id[:8]}",
    )
    db.add(appt)
    await db.commit()
    return {"message": "Consultation scheduled successfully", "id": appt.id, "meeting_link": appt.meeting_link}


@router.patch("/appointments/{appointment_id}")
async def update_appointment_status(
    appointment_id: str,
    payload: AppointmentStatusUpdate,
    doctor: DoctorProfile = Depends(get_current_doctor),
    db: AsyncSession = Depends(get_db),
):
    """Update appointment status, meeting link, or doctor notes."""
    res = await db.execute(
        select(AppointmentRequest).where(
            AppointmentRequest.id == appointment_id,
            AppointmentRequest.doctor_id == doctor.id,
        )
    )
    appt = res.scalar_one_or_none()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found.")

    appt.status = payload.status
    if payload.meeting_link is not None:
        cleaned_link = payload.meeting_link.strip()
        appt.meeting_link = cleaned_link or None
    if appt.status == "confirmed" and not appt.meeting_link:
        appt.meeting_link = f"https://meet.jit.si/MenoCare-{appt.patient_id[:8]}-{appt.id[:6]}"
    if payload.doctor_notes is not None:
        appt.doctor_notes = payload.doctor_notes

    await db.commit()
    return {
        "message": "Appointment updated",
        "id": appt.id,
        "status": appt.status,
        "meeting_link": appt.meeting_link,
    }


@router.get("/patients/{patient_id}/notes")
async def list_patient_notes(
    patient_id: str,
    doctor: DoctorProfile = Depends(get_current_doctor),
    db: AsyncSession = Depends(get_db),
):
    """Retrieves SOAP clinical consultation notes written by doctors for this patient."""
    await _verify_active_patient_link(db, doctor.id, patient_id)

    res = await db.execute(
        select(DoctorClinicalNote)
        .where(
            DoctorClinicalNote.patient_id == patient_id,
            DoctorClinicalNote.doctor_id == doctor.id,
        )
        .order_by(DoctorClinicalNote.created_at.desc())
    )
    notes = res.scalars().all()
    return [
        {
            "id": n.id,
            "note_type": n.note_type,
            "subjective": n.subjective,
            "objective": n.objective,
            "assessment": n.assessment,
            "plan": n.plan,
            "created_at": n.created_at.strftime("%Y-%m-%d %H:%M") if n.created_at else None,
        }
        for n in notes
    ]


@router.post("/patients/{patient_id}/notes")
async def add_patient_clinical_note(
    patient_id: str,
    payload: ClinicalNoteCreate,
    doctor: DoctorProfile = Depends(get_current_doctor),
    db: AsyncSession = Depends(get_db),
):
    """Records a new clinical SOAP consultation note into patient's longitudinal record."""
    await _verify_active_patient_link(db, doctor.id, patient_id)

    note = DoctorClinicalNote(
        patient_id=patient_id,
        doctor_id=doctor.id,
        note_type=payload.note_type,
        subjective=payload.subjective,
        objective=payload.objective,
        assessment=payload.assessment,
        plan=payload.plan,
    )
    db.add(note)
    await db.commit()
    return {"message": "Clinical note saved successfully", "id": note.id}


@router.get("/patients/{patient_id}/timeline")
async def get_patient_timeline_feed(
    patient_id: str,
    doctor: DoctorProfile = Depends(get_current_doctor),
    db: AsyncSession = Depends(get_db),
):
    """Returns a unified social-media-style chronological health feed for the patient.

    Combines daily check-in posts, patient voice notes, bleeding updates,
    anomaly alerts, lab panel milestones, and doctor SOAP notes.
    """
    # Verify authorization
    link_res = await db.execute(
        select(PatientDoctorAccess).where(
            PatientDoctorAccess.doctor_id == doctor.id,
            PatientDoctorAccess.patient_id == patient_id,
            PatientDoctorAccess.status == "active",
        )
    )
    if not link_res.scalar_one_or_none():
        raise HTTPException(status_code=403, detail="Not authorized to access patient records.")

    events: List[Dict[str, Any]] = []

    # 1. Fetch Assessments & Responses with Patient Notes
    ass_res = await db.execute(
        select(Assessment)
        .where(Assessment.patient_id == patient_id)
        .order_by(Assessment.assessment_date.desc())
        .limit(60)
        .options(selectinload(Assessment.responses))
    )
    assessments = ass_res.scalars().all()

    for a in assessments:
        symptoms_by_code: Dict[str, Dict[str, Any]] = {}
        user_notes: List[str] = []
        for r in a.responses:
            if r.notes and r.notes.strip() and not str(r.question_code or "").upper().startswith("MRS_"):
                note_text = r.notes.strip()
                if note_text not in user_notes:
                    user_notes.append(note_text)
            canon_code = _canonicalize_symptom_code(r.question_code)
            if not canon_code or r.intensity is None:
                continue
            lbl, _ = SYMPTOM_META.get(canon_code, (canon_code.replace("_", " ").title(), "Other"))
            symptoms_by_code[canon_code] = {
                "code": canon_code,
                "label": lbl,
                "intensity": r.intensity,
            }

        symptoms = list(symptoms_by_code.values())
        if not symptoms and not user_notes:
            continue

        events.append({
            "id": f"checkin-{a.id}",
            "type": "checkin",
            "date": str(a.assessment_date),
            "timestamp": a.completed_at.isoformat() if a.completed_at else str(a.assessment_date),
            "title": f"Daily Symptom Check-In ({len(symptoms)} items tracked)",
            "symptoms": symptoms,
            "patient_notes": user_notes,
            "max_severity": max([s["intensity"] for s in symptoms], default=0),
        })

    # 2. Fetch Bleeding Records
    bleed_res = await db.execute(
        select(BleedingRecord)
        .where(BleedingRecord.patient_id == patient_id)
        .order_by(BleedingRecord.record_date.desc())
        .limit(40)
    )
    bleeding = bleed_res.scalars().all()
    for b in bleeding:
        if b.status != "none":
            events.append({
                "id": f"bleed-{b.id}",
                "type": "bleeding",
                "date": str(b.record_date),
                "timestamp": str(b.record_date),
                "title": f"Menstrual Flow Update: {b.status.capitalize()}",
                "status": b.status,
                "duration_days": b.duration_days,
                "has_clots": b.has_clots,
                "basal_body_temp": b.basal_body_temp,
                "pelvic_pain_intensity": b.pelvic_pain_intensity,
            })

    # 3. Fetch Anomaly Alerts
    alert_res = await db.execute(
        select(AnomalyAlert)
        .where(AnomalyAlert.patient_id == patient_id)
        .order_by(AnomalyAlert.created_at.desc())
    )
    alerts = alert_res.scalars().all()
    for al in alerts:
        events.append({
            "id": f"alert-{al.id}",
            "type": "alert",
            "date": al.created_at.strftime("%Y-%m-%d") if al.created_at else "",
            "timestamp": al.created_at.isoformat() if al.created_at else "",
            "title": f"Clinical Alert: {al.condition_name}",
            "severity_level": al.severity_level,
            "confidence_score": al.confidence_score,
            "description": al.description,
            "recommended_action": al.recommended_action,
        })

    # 4. Fetch Doctor SOAP Notes
    notes_res = await db.execute(
        select(DoctorClinicalNote)
        .where(DoctorClinicalNote.patient_id == patient_id)
        .order_by(DoctorClinicalNote.created_at.desc())
    )
    notes = notes_res.scalars().all()
    for n in notes:
        events.append({
            "id": f"note-{n.id}",
            "type": "doctor_note",
            "date": n.created_at.strftime("%Y-%m-%d") if n.created_at else "",
            "timestamp": n.created_at.isoformat() if n.created_at else "",
            "title": "Physician SOAP Consultation Record",
            "subjective": n.subjective,
            "objective": n.objective,
            "assessment": n.assessment,
            "plan": n.plan,
        })

    # 5. Fetch Lab Reports & Extracted Analytes
    labs_res = await db.execute(
        select(LabReport)
        .where(LabReport.patient_id == patient_id)
        .order_by(LabReport.created_at.desc())
        .options(selectinload(LabReport.analytes))
    )
    labs = labs_res.scalars().all()
    for lr in labs:
        analytes_summary = [
            {
                "name": a.analyte_name,
                "value": str(a.numeric_value) if a.numeric_value is not None else "",
                "unit": a.unit or "",
                "flag": a.flag or "normal",
            }
            for a in (lr.analytes or [])
        ]
        events.append({
            "id": f"lab-{lr.id}",
            "type": "lab",
            "date": lr.report_date.strftime("%Y-%m-%d") if lr.report_date else (lr.created_at.strftime("%Y-%m-%d") if lr.created_at else ""),
            "timestamp": lr.created_at.isoformat() if lr.created_at else "",
            "title": f"Laboratory Analyte Panel Verified: {lr.file_name}",
            "file_name": lr.file_name,
            "status": lr.status,
            "analytes": analytes_summary,
        })

    # Sort unified feed descending by date/timestamp
    events.sort(key=lambda x: x.get("timestamp", x.get("date", "")), reverse=True)

    return events


@router.get("/feed")
async def get_clinic_activity_ticker(
    doctor: DoctorProfile = Depends(get_current_doctor),
    db: AsyncSession = Depends(get_db),
):
    """Live clinic-wide activity ticker across all authorized patients."""
    links_res = await db.execute(
        select(PatientDoctorAccess)
        .where(PatientDoctorAccess.doctor_id == doctor.id, PatientDoctorAccess.status == "active")
        .options(selectinload(PatientDoctorAccess.patient).selectinload(PatientProfile.user))
    )
    links = links_res.scalars().all()
    patient_ids = [l.patient_id for l in links if l.patient]
    patient_map = {l.patient.id: l.patient.user.full_name for l in links if l.patient and l.patient.user}

    if not patient_ids:
        return []

    ticker: List[tuple[str, Dict[str, Any]]] = []

    # Alerts across clinic
    alerts_res = await db.execute(
        select(AnomalyAlert)
        .where(AnomalyAlert.patient_id.in_(patient_ids))
        .order_by(AnomalyAlert.created_at.desc())
        .limit(10)
    )
    for a in alerts_res.scalars().all():
        sort_iso = _to_iso_sort_key(a.created_at)
        ticker.append((
            sort_iso,
            {
                "id": f"al-{a.id}",
                "patient_id": a.patient_id,
                "patient_name": patient_map.get(a.patient_id, "Patient"),
                "event_type": "alert",
                "severity": a.severity_level,
                "title": a.condition_name,
                "message": f"{a.confidence_score}% confidence: {a.description[:120]}...",
                "timestamp": a.created_at.strftime("%H:%M • %b %d") if a.created_at else "Today",
                "created_at": a.created_at.isoformat() if a.created_at else None,
            },
        ))

    # Recent bleeding events
    bleed_res = await db.execute(
        select(BleedingRecord)
        .where(BleedingRecord.patient_id.in_(patient_ids), BleedingRecord.status != "none")
        .order_by(BleedingRecord.record_date.desc())
        .limit(10)
    )
    for b in bleed_res.scalars().all():
        bleed_ts = b.created_at if (b.created_at and b.created_at.date() == b.record_date) else b.record_date
        sort_iso = _to_iso_sort_key(bleed_ts)
        ticker.append((
            sort_iso,
            {
                "id": f"bl-{b.id}",
                "patient_id": b.patient_id,
                "patient_name": patient_map.get(b.patient_id, "Patient"),
                "event_type": "bleeding",
                "severity": "urgent" if b.status in ["heavy", "spotting"] else "info",
                "title": f"Menstrual Event: {b.status.capitalize()}",
                "message": f"Duration: {b.duration_days}d, Pain: {b.pelvic_pain_intensity}/4, Clots: {'Yes' if b.has_clots else 'No'}",
                "timestamp": str(b.record_date),
                "created_at": bleed_ts.isoformat() if isinstance(bleed_ts, datetime) else str(b.record_date),
            },
        ))

    # Sort ticker chronologically descending by raw ISO datetime timestamp
    ticker.sort(key=lambda pair: pair[0], reverse=True)
    return [item for _, item in ticker[:15]]


class HrtAdvisorRequest(BaseModel):
    has_uterus: bool = True
    straw_stage: str = "early_transition"
    age: int = 49
    vasomotor_severity: int = 2
    has_breast_cancer_history: bool = False
    has_vte_risk: bool = False
    has_active_liver_disease: bool = False
    has_migraine_with_aura: bool = False
    has_unexplained_bleeding: bool = False


@router.post("/hrt-advisor")
async def evaluate_hrt_treatment(
    payload: HrtAdvisorRequest,
    current_doctor: DoctorProfile = Depends(get_current_doctor),
):
    """NAMS/BMS Evidence-Based Clinical Decision Support Protocol Evaluation."""
    from backend.app.clinical.guidelines import evaluate_hrt_eligibility
    return evaluate_hrt_eligibility(
        has_uterus=payload.has_uterus,
        straw_stage=payload.straw_stage,
        age=payload.age,
        vasomotor_severity=payload.vasomotor_severity,
        has_breast_cancer_history=payload.has_breast_cancer_history,
        has_vte_risk=payload.has_vte_risk,
        has_active_liver_disease=payload.has_active_liver_disease,
        has_migraine_with_aura=payload.has_migraine_with_aura,
        has_unexplained_bleeding=payload.has_unexplained_bleeding,
    )


@router.get("/widgets-data")
async def get_doctor_widgets_data(
    days: int = 30,
    doctor: DoctorProfile = Depends(get_current_doctor),
    db: AsyncSession = Depends(get_db),
):
    """Comprehensive, non-fabricated patient-level and observation-level data for Doctor Widgets."""
    window_days = max(7, min(days, 365))
    today = date.today()
    current_year = today.year

    # 1. Linked active patients + profiles + users + linked_at
    links_res = await db.execute(
        select(PatientDoctorAccess, PatientProfile, User)
        .join(PatientProfile, PatientProfile.id == PatientDoctorAccess.patient_id)
        .join(User, User.id == PatientProfile.user_id)
        .where(
            PatientDoctorAccess.doctor_id == doctor.id,
            PatientDoctorAccess.status == "active",
        )
    )
    linked_rows = links_res.all()
    patient_ids = [prof.id for _, prof, _ in linked_rows]
    patient_name_map = {prof.id: usr.full_name for _, prof, usr in linked_rows}

    if not patient_ids:
        return {
            "window_days": window_days,
            "data_window_start": None,
            "data_window_end": None,
            "total_patients": 0,
            "stage_distribution": [],
            "clinical_status_distribution": [],
            "age_distribution": [],
            "patient_growth": [],
            "review_status": [],
            "patients_requiring_attention": [],
            "followup_status": {"supported": False, "items": []},
            "lab_review_status": [],
            "checkin_participation": [],
            "engagement_trend": [],
            "medication_adherence": [],
            "symptom_progress": [],
            "biomarkers": {},
            "bleeding_patterns": [],
            "symptom_severity_profile": [],
            "symptom_heatmap": {"dates": [], "symptoms": [], "cells": []},
            "appointment_distribution": [],
            "consultation_activity": [],
            "outstanding_workload": [],
            "quick_metrics": {
                "total_patients": 0,
                "patients_needing_attention": 0,
                "emergency_priority_patients": 0,
                "todays_appointments": 0,
                "upcoming_appointments": 0,
                "pending_followups": 0,
                "overdue_followups": 0,
                "new_patients_this_month": 0,
                "unread_patient_messages": 0,
                "reports_awaiting_review": 0,
            },
        }

    # Fetch alerts, assessments, labs, meds, messages, appointments, bleeding
    alerts_res = await db.execute(
        select(AnomalyAlert).where(AnomalyAlert.patient_id.in_(patient_ids))
    )
    all_alerts = alerts_res.scalars().all()

    assess_res = await db.execute(
        select(Assessment).where(Assessment.patient_id.in_(patient_ids))
    )
    all_assessments = assess_res.scalars().all()

    max_assess_date = max((a.assessment_date for a in all_assessments), default=today)
    win_start = max_assess_date - timedelta(days=min(window_days, 90) - 1)

    # Assessments per patient (ever & in window)
    assess_count_ever: Dict[str, int] = {pid: 0 for pid in patient_ids}
    assess_count_win: Dict[str, int] = {pid: 0 for pid in patient_ids}
    assess_in_win_map: Dict[str, Any] = {}
    daily_unique_patients: Dict[date, set] = {}

    for a in all_assessments:
        assess_count_ever[a.patient_id] = assess_count_ever.get(a.patient_id, 0) + 1
        if win_start <= a.assessment_date <= max_assess_date:
            assess_count_win[a.patient_id] = assess_count_win.get(a.patient_id, 0) + 1
            assess_in_win_map[a.id] = (a.patient_id, a.assessment_date)
            daily_unique_patients.setdefault(a.assessment_date, set()).add(a.patient_id)

    # A. Menopausal Stage Distribution (patient-level)
    stage_counts: Dict[str, Dict[str, Any]] = {}
    for _, prof, _ in linked_rows:
        raw_stage = prof.straw_stage or "unclassified"
        label = raw_stage.replace("_", " ").title()
        entry = stage_counts.setdefault(raw_stage, {"key": raw_stage, "label": label, "count": 0})
        entry["count"] += 1

    # B. Clinical Status Distribution (patient-level, highest active alert or assessment sufficiency)
    patient_alerts_map: Dict[str, List[AnomalyAlert]] = {pid: [] for pid in patient_ids}
    for al in all_alerts:
        if al.patient_id in patient_alerts_map:
            patient_alerts_map[al.patient_id].append(al)

    sev_rank = {"emergency": 4, "urgent": 3, "high": 3, "warning": 2, "moderate": 2, "low": 1}
    status_buckets: Dict[str, int] = {
        "Stable": 0,
        "Low": 0,
        "Moderate": 0,
        "High": 0,
        "Emergency": 0,
        "Unclassified": 0,
    }
    patients_attention_by_priority: Dict[str, set] = {"Emergency": set(), "Urgent": set(), "Warning": set()}
    emergency_patient_ids = set()
    attention_patient_ids = set()

    for pid in patient_ids:
        active_als = [a for a in patient_alerts_map[pid] if not a.is_acknowledged_by_doctor]
        if active_als:
            attention_patient_ids.add(pid)
            top_rank = max(sev_rank.get(str(a.severity_level).lower(), 1) for a in active_als)
            if top_rank >= 4:
                status_buckets["Emergency"] += 1
                emergency_patient_ids.add(pid)
                patients_attention_by_priority["Emergency"].add(pid)
            elif top_rank == 3:
                status_buckets["High"] += 1
                patients_attention_by_priority["Urgent"].add(pid)
            elif top_rank == 2:
                status_buckets["Moderate"] += 1
                patients_attention_by_priority["Warning"].add(pid)
            else:
                status_buckets["Low"] += 1
                patients_attention_by_priority["Warning"].add(pid)
        else:
            if assess_count_ever.get(pid, 0) >= 3:
                status_buckets["Stable"] += 1
            else:
                status_buckets["Unclassified"] += 1

    # C. Patient Age Distribution
    age_bands = [
        ("Under 40", 0, 39),
        ("40–44", 40, 44),
        ("45–49", 45, 49),
        ("50–54", 50, 54),
        ("55+", 55, 120),
        ("Unknown", -1, -1),
    ]
    age_counts = {b[0]: 0 for b in age_bands}
    for _, prof, _ in linked_rows:
        if prof.birth_year:
            age = current_year - prof.birth_year
            matched = False
            for label, lo, hi in age_bands[:-1]:
                if lo <= age <= hi:
                    age_counts[label] += 1
                    matched = True
                    break
            if not matched:
                age_counts["Unknown"] += 1
        else:
            age_counts["Unknown"] += 1

    # D / S. Patient Growth (Monthly registration / linking)
    growth_by_month: Dict[str, int] = {}
    new_this_month = 0
    this_ym = f"{today.year:04d}-{today.month:02d}"
    for acc, prof, _ in linked_rows:
        dt = acc.linked_at or prof.created_at
        if dt:
            ym = f"{dt.year:04d}-{dt.month:02d}"
            growth_by_month[ym] = growth_by_month.get(ym, 0) + 1
            if ym == this_ym:
                new_this_month += 1
    patient_growth = [{"month": ym, "count": growth_by_month[ym]} for ym in sorted(growth_by_month.keys())]

    # E. Clinical Review Status (observation-level)
    obs_pending = sum(1 for a in all_alerts if not a.is_acknowledged_by_doctor and str(a.severity_level).lower() not in ("urgent", "emergency"))
    obs_urgent = sum(1 for a in all_alerts if not a.is_acknowledged_by_doctor and str(a.severity_level).lower() in ("urgent", "emergency"))
    obs_reviewed = sum(1 for a in all_alerts if a.is_acknowledged_by_doctor)

    # H & M. Lab Reports & Biomarkers
    labs_res = await db.execute(select(LabReport).where(LabReport.patient_id.in_(patient_ids)))
    all_labs = labs_res.scalars().all()
    lab_status_counts: Dict[str, int] = {"Needs Review": 0, "New Reports": 0, "Reviewed": 0}
    lab_map = {lr.id: lr for lr in all_labs}
    for lr in all_labs:
        st = str(lr.status or "").lower()
        if st in ("reviewed", "verified"):
            lab_status_counts["Reviewed"] += 1
        elif st in ("pending", "uploaded", "new"):
            lab_status_counts["New Reports"] += 1
        else:
            lab_status_counts["Needs Review"] += 1

    analytes_res = await db.execute(
        select(LabAnalyte).where(LabAnalyte.lab_report_id.in_(list(lab_map.keys()) or ["__none__"]))
    )
    biomarker_series: Dict[str, List[Dict[str, Any]]] = {}
    for an in analytes_res.scalars().all():
        if an.analyte_name in ("FSH", "Estradiol", "Hemoglobin", "Ferritin"):
            lr = lab_map.get(an.lab_report_id)
            biomarker_series.setdefault(an.analyte_name, []).append(
                {
                    "date": str(lr.report_date) if lr and lr.report_date else (str(lr.created_at.date()) if lr and lr.created_at else ""),
                    "value": an.numeric_value,
                    "unit": an.unit,
                    "ref_low": an.reference_range_low,
                    "ref_high": an.reference_range_high,
                    "flag": an.flag,
                    "patient_id": lr.patient_id if lr else None,
                    "patient_name": patient_name_map.get(lr.patient_id, "Patient") if lr else "Patient",
                }
            )
    for k in biomarker_series:
        biomarker_series[k].sort(key=lambda x: x["date"])

    # I. Check-in Participation (patient-level in window)
    part_counts = {"Active": 0, "Intermittent": 0, "Inactive": 0, "Unclassified": 0}
    for pid in patient_ids:
        cnt_win = assess_count_win.get(pid, 0)
        cnt_ever = assess_count_ever.get(pid, 0)
        if cnt_ever == 0:
            part_counts["Unclassified"] += 1
        elif cnt_win >= 10:
            part_counts["Active"] += 1
        elif cnt_win >= 1:
            part_counts["Intermittent"] += 1
        else:
            part_counts["Inactive"] += 1

    # J. Patient Engagement Over Time
    engagement_trend = [
        {"date": str(d), "unique_patients": len(daily_unique_patients[d])}
        for d in sorted(daily_unique_patients.keys())
    ]

    # K. Medication Adherence (only from real MedicationLog + PatientMedication, never inferred from prescriptions alone)
    meds_res = await db.execute(select(PatientMedication).where(PatientMedication.patient_id.in_(patient_ids)))
    med_patients = {m.patient_id for m in meds_res.scalars().all()}
    med_logs_res = await db.execute(select(MedicationLog).where(MedicationLog.patient_id.in_(patient_ids)))
    logs_by_patient: Dict[str, List[bool]] = {}
    for ml in med_logs_res.scalars().all():
        logs_by_patient.setdefault(ml.patient_id, []).append(bool(ml.taken))
    adh_counts = {"High (≥80%)": 0, "Moderate (50–79%)": 0, "Low (<50%)": 0, "Insufficient Data": 0}
    for pid in patient_ids:
        p_logs = logs_by_patient.get(pid, [])
        if len(p_logs) >= 3:
            pct = sum(1 for t in p_logs if t) / len(p_logs)
            if pct >= 0.8:
                adh_counts["High (≥80%)"] += 1
            elif pct >= 0.5:
                adh_counts["Moderate (50–79%)"] += 1
            else:
                adh_counts["Low (<50%)"] += 1
        elif pid in med_patients or len(p_logs) > 0:
            adh_counts["Insufficient Data"] += 1
        else:
            adh_counts["Insufficient Data"] += 1

    # L, O, P. Symptom Progress, Severity Profile, and Heatmap from real Response rows
    resp_rows = []
    if assess_in_win_map:
        r_res = await db.execute(
            select(Response.assessment_id, Response.question_code, Response.intensity).where(
                Response.assessment_id.in_(list(assess_in_win_map.keys())),
                Response.intensity.isnot(None),
            )
        )
        resp_rows = r_res.all()

    mid_date = win_start + timedelta(days=(max_assess_date - win_start).days // 2)
    patient_halves: Dict[str, Dict[str, List[float]]] = {pid: {"first": [], "second": []} for pid in patient_ids}
    sev_profile: Dict[str, Dict[str, Any]] = {}
    heatmap_dates_set = set()
    heatmap_acc: Dict[tuple, List[float]] = {}

    for aid, qcode, intensity in resp_rows:
        canon_code = _canonicalize_symptom_code(qcode)
        if not canon_code:
            continue
        pid, adate = assess_in_win_map[aid]
        val = float(intensity)
        if adate <= mid_date:
            patient_halves[pid]["first"].append(val)
        else:
            patient_halves[pid]["second"].append(val)

        label, _ = SYMPTOM_META.get(canon_code, (canon_code.replace("_", " ").title(), "Other"))
        sp = sev_profile.setdefault(
            label, {"symptom": label, "none": 0, "mild": 0, "moderate": 0, "severe": 0, "total": 0}
        )
        sp["total"] += 1
        if intensity == 0:
            sp["none"] += 1
        elif intensity == 1:
            sp["mild"] += 1
        elif intensity == 2:
            sp["moderate"] += 1
        else:
            sp["severe"] += 1

        heatmap_dates_set.add(adate)
        heatmap_acc.setdefault((label, str(adate)), []).append(val)

    prog_counts = {"Improved": 0, "No Meaningful Change": 0, "Worsened": 0, "Insufficient Data": 0}
    for pid in patient_ids:
        f_vals = patient_halves[pid]["first"]
        s_vals = patient_halves[pid]["second"]
        if len(f_vals) >= 6 and len(s_vals) >= 6:
            diff = (sum(s_vals) / len(s_vals)) - (sum(f_vals) / len(f_vals))
            if diff <= -0.25:
                prog_counts["Improved"] += 1
            elif diff >= 0.25:
                prog_counts["Worsened"] += 1
            else:
                prog_counts["No Meaningful Change"] += 1
        else:
            prog_counts["Insufficient Data"] += 1

    symptom_severity_profile = sorted(sev_profile.values(), key=lambda x: x["total"], reverse=True)[:6]
    heatmap_dates = [str(d) for d in sorted(heatmap_dates_set)[-14:]]
    heatmap_symptoms = [s["symptom"] for s in symptom_severity_profile[:5]]
    heatmap_cells = [
        {
            "symptom": sym,
            "date": dt_str,
            "avg": round(sum(heatmap_acc[(sym, dt_str)]) / len(heatmap_acc[(sym, dt_str)]), 2)
            if (sym, dt_str) in heatmap_acc
            else None,
        }
        for sym in heatmap_symptoms
        for dt_str in heatmap_dates
    ]

    # N. Bleeding Patterns
    bl_res = await db.execute(select(BleedingRecord.status, func.count(BleedingRecord.id)).where(BleedingRecord.patient_id.in_(patient_ids)).group_by(BleedingRecord.status))
    bleeding_patterns = [
        {"status": (r[0] or "Unknown").replace("_", " ").title(), "count": r[1]}
        for r in bl_res.all()
    ]

    # Q, R. Appointments & Consultations
    appts_res = await db.execute(
        select(AppointmentRequest).where(
            AppointmentRequest.doctor_id == doctor.id,
            AppointmentRequest.patient_id.in_(patient_ids),
        )
    )
    all_appts = appts_res.scalars().all()
    appt_dist = {"Upcoming": 0, "Completed": 0, "Cancelled": 0, "Missed / Past Action": 0}
    today_appts_cnt = 0
    upcoming_appts_cnt = 0
    completed_by_window = {"7d": 0, "30d": 0, "90d": 0}

    for ap in all_appts:
        st = str(ap.status or "").lower()
        if st == "completed":
            appt_dist["Completed"] += 1
            if ap.requested_date is not None:
                delta = (today - ap.requested_date).days
                if 0 <= delta <= 7:
                    completed_by_window["7d"] += 1
                if 0 <= delta <= 30:
                    completed_by_window["30d"] += 1
                if 0 <= delta <= 90:
                    completed_by_window["90d"] += 1
        elif st == "cancelled":
            appt_dist["Cancelled"] += 1
        elif ap.requested_date is not None and ap.requested_date < today:
            appt_dist["Missed / Past Action"] += 1
        else:
            appt_dist["Upcoming"] += 1
            upcoming_appts_cnt += 1
            if ap.requested_date is not None and ap.requested_date == today:
                today_appts_cnt += 1

    # Messages unread count (active linked patients only)
    msg_res = await db.execute(
        select(func.count(PatientDoctorMessage.id)).where(
            PatientDoctorMessage.doctor_id == doctor.id,
            PatientDoctorMessage.patient_id.in_(patient_ids),
            PatientDoctorMessage.sender_role == "patient",
            PatientDoctorMessage.is_read == False,
        )
    )
    unread_messages = msg_res.scalar() or 0

    reports_awaiting = lab_status_counts["Needs Review"] + lab_status_counts["New Reports"]

    return {
        "window_days": window_days,
        "data_window_start": str(win_start),
        "data_window_end": str(max_assess_date),
        "total_patients": len(patient_ids),
        "stage_distribution": list(stage_counts.values()),
        "clinical_status_distribution": [{"status": k, "count": v} for k, v in status_buckets.items()],
        "age_distribution": [{"band": k, "count": v} for k, v in age_counts.items() if v > 0 or k != "Unknown"],
        "patient_growth": patient_growth,
        "review_status": [
            {"status": "Pending", "count": obs_pending},
            {"status": "Urgent", "count": obs_urgent},
            {"status": "Reviewed", "count": obs_reviewed},
        ],
        "patients_requiring_attention": [
            {"priority": k, "count": len(v)} for k, v in patients_attention_by_priority.items()
        ],
        "followup_status": {
            "supported": False,
            "note": "No dedicated follow-up due-date records in backend schema.",
            "items": [
                {"status": "Due Today", "count": 0},
                {"status": "Overdue", "count": 0},
                {"status": "Upcoming", "count": 0},
                {"status": "Completed", "count": 0},
            ],
        },
        "lab_review_status": [{"status": k, "count": v} for k, v in lab_status_counts.items()],
        "checkin_participation": [{"category": k, "count": v} for k, v in part_counts.items()],
        "engagement_trend": engagement_trend,
        "medication_adherence": [{"category": k, "count": v} for k, v in adh_counts.items()],
        "symptom_progress": [{"category": k, "count": v} for k, v in prog_counts.items()],
        "biomarkers": biomarker_series,
        "bleeding_patterns": bleeding_patterns,
        "symptom_severity_profile": symptom_severity_profile,
        "symptom_heatmap": {
            "dates": heatmap_dates,
            "symptoms": heatmap_symptoms,
            "cells": heatmap_cells,
        },
        "appointment_distribution": [{"status": k, "count": v} for k, v in appt_dist.items()],
        "consultation_activity": [
            {"period": "7d", "completed": completed_by_window["7d"]},
            {"period": "30d", "completed": completed_by_window["30d"]},
            {"period": "90d", "completed": completed_by_window["90d"]},
        ],
        "outstanding_workload": [
            {"task": "Pending Reviews", "count": obs_pending + obs_urgent},
            {"task": "Reports Awaiting Review", "count": reports_awaiting},
            {"task": "Unread Patient Messages", "count": unread_messages},
        ],
        "quick_metrics": {
            "total_patients": len(patient_ids),
            "patients_needing_attention": len(attention_patient_ids),
            "emergency_priority_patients": len(emergency_patient_ids),
            "todays_appointments": today_appts_cnt,
            "upcoming_appointments": upcoming_appts_cnt,
            "pending_followups": 0,
            "overdue_followups": 0,
            "new_patients_this_month": new_this_month,
            "unread_patient_messages": unread_messages,
            "reports_awaiting_review": reports_awaiting,
        },
    }
