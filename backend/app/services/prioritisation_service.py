"""Doctor-facing Patient Follow-up Prioritisation Engine.

Ranks patients requiring clinical or administrative follow-up using transparent,
evidence-linked rules, deduplicates tasks, tracks review states, and supports
clinician tier overrides with full audit traceability.
"""

from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Optional, Any
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_
from sqlalchemy.orm import selectinload
from backend.app.models import (
    DoctorPrioritisationTask, PatientDoctorAccess, PatientProfile, User,
    AnomalyAlert, ClinicalTrendAnomaly, Assessment, Response, BleedingRecord,
    DoctorClinicalNote, AppointmentRequest
)
from backend.app.analytics.overview_summary import (
    CODE_ALIASES,
    NON_SYMPTOM_CORE_CODES,
    SYMPTOM_CATALOG,
)


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    """Normalizes naive or tz-aware datetimes to UTC for safe cross-DB comparisons."""
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def _is_non_symptom_code(code: Optional[str]) -> bool:
    """Returns True for non-symptom metadata codes (CORE_BL_STAT, ADAPT_*, MRS_*)."""
    if not code:
        return True
    return code in NON_SYMPTOM_CORE_CODES or code.startswith(("ADAPT_", "MRS_"))


def _symptom_label(raw_code: str) -> str:
    """Maps core/rotating question codes to human-readable clinical symptom labels."""
    canon = CODE_ALIASES.get(raw_code, raw_code)
    meta = SYMPTOM_CATALOG.get(canon)
    if meta:
        return meta["name"]
    return raw_code.replace("CORE_", "").replace("ROT_", "").replace("_", " ").title()


class PatientPrioritisationService:
    """Triage and follow-up prioritisation engine with transparent criteria."""

    TIER_URGENT: str = "urgent_clinical"
    TIER_ATTENTION: str = "clinical_attention"
    TIER_ADMIN: str = "administrative_followup"
    TIER_ROUTINE: str = "routine"

    TIER_RANK: Dict[str, int] = {
        TIER_URGENT: 0,
        TIER_ATTENTION: 1,
        TIER_ADMIN: 2,
        TIER_ROUTINE: 3,
    }

    @classmethod
    async def evaluate_patient_priority(
        cls,
        db: AsyncSession,
        patient_id: str,
        doctor_id: str,
    ) -> Dict[str, Any]:
        """Evaluates patient records against transparent rules and returns score, tier, and linked reasons."""
        reasons: List[Dict[str, Any]] = []
        score: float = 0.0

        today = date.today()

        # -------------------------------------------------------------------
        # 1. Acute Clinical Red Flags & Pattern Warning Alerts
        # -------------------------------------------------------------------
        alert_res = await db.execute(
            select(AnomalyAlert).where(
                AnomalyAlert.patient_id == patient_id,
                AnomalyAlert.is_acknowledged_by_doctor == False,
            )
        )
        unacked_alerts = alert_res.scalars().all()

        has_emergency_red_flag = False
        has_emergency_or_red_flag_alert = False
        latest_red_flag_at: Optional[datetime] = None
        warning_alert_count = 0

        for alert in unacked_alerts:
            sev = (alert.severity_level or "").lower()
            trig = (alert.trigger_type or "").lower()
            if sev in ("emergency", "urgent") or trig == "red_flag":
                has_emergency_red_flag = True
                if sev == "emergency" or trig == "red_flag":
                    has_emergency_or_red_flag_alert = True
                    created_utc = _as_utc(alert.created_at)
                    if created_utc is not None and (
                        latest_red_flag_at is None or created_utc > latest_red_flag_at
                    ):
                        latest_red_flag_at = created_utc
                reasons.append({
                    "category": "red_flag",
                    "reason_text": f"Unreviewed clinical red flag: {alert.condition_name} ({(alert.severity_level or 'urgent').upper()})",
                    "source_record_type": "anomaly_alert",
                    "source_record_id": alert.id,
                    "timestamp": alert.created_at.isoformat() if alert.created_at else None,
                })
            elif sev == "warning":
                warning_alert_count += 1
                reasons.append({
                    "category": "clinical_warning",
                    "reason_text": f"Unreviewed clinical warning alert: {alert.condition_name} (WARNING)",
                    "source_record_type": "anomaly_alert",
                    "source_record_id": alert.id,
                    "timestamp": alert.created_at.isoformat() if alert.created_at else None,
                })

        if has_emergency_red_flag:
            score += 90.0
        if warning_alert_count > 0:
            # +25 pts per warning alert (capped at +50 so warnings alone do not spoof emergency urgent tier)
            score += min(50.0, 25.0 * warning_alert_count)

        # -------------------------------------------------------------------
        # 2. Unreviewed Clinical Trend Anomalies
        # -------------------------------------------------------------------
        anomaly_res = await db.execute(
            select(ClinicalTrendAnomaly).where(
                ClinicalTrendAnomaly.patient_id == patient_id,
                ClinicalTrendAnomaly.status == "unreviewed",
            )
        )
        unacked_anomalies = anomaly_res.scalars().all()

        for a in unacked_anomalies:
            is_persistent = a.current_observation.get("is_persistent", False) if a.current_observation else False
            score += 35.0 if is_persistent else 20.0
            reasons.append({
                "category": "trend_anomaly",
                "reason_text": f"{'Persistent' if is_persistent else 'Acute'} anomaly: {a.reason_for_flagging}",
                "source_record_type": "clinical_trend_anomaly",
                "source_record_id": a.id,
                "timestamp": a.detection_date.isoformat(),
            })

        # -------------------------------------------------------------------
        # 3. Newly Reported Severe Symptoms (Intensity 4 in last 3 days, <= today)
        # -------------------------------------------------------------------
        three_days_ago = today - timedelta(days=3)
        recent_resp_res = await db.execute(
            select(Response, Assessment.assessment_date, Assessment.id)
            .join(Assessment, Response.assessment_id == Assessment.id)
            .where(
                Assessment.patient_id == patient_id,
                Assessment.assessment_date >= three_days_ago,
                Assessment.assessment_date <= today,
                Response.intensity == 4,
            )
            .order_by(Assessment.assessment_date.desc())
        )
        severe_resps = [
            r for r in recent_resp_res.all()
            if not _is_non_symptom_code(r.Response.question_code)
        ]

        if severe_resps:
            score += 25.0
            for r in severe_resps[:2]:  # limit to top 2 reasons to avoid bloating
                label = _symptom_label(r.Response.question_code)
                reasons.append({
                    "category": "severe_symptom",
                    "reason_text": f"Maximum severity (4/4) reported for {label} on {r.assessment_date}",
                    "source_record_type": "response",
                    "source_record_id": r.Response.id,
                    "timestamp": r.assessment_date.isoformat(),
                })

        # -------------------------------------------------------------------
        # 4. Tracking Gaps / Inactivity (brief-pause tolerant for consistent loggers)
        # -------------------------------------------------------------------
        recent_30d_cutoff = today - timedelta(days=30)
        recent_assess_res = await db.execute(
            select(Assessment)
            .where(
                Assessment.patient_id == patient_id,
                Assessment.assessment_date <= today,
            )
            .order_by(Assessment.assessment_date.desc())
            .limit(35)
        )
        recent_assessments = recent_assess_res.scalars().all()
        latest_assessment = recent_assessments[0] if recent_assessments else None

        if latest_assessment:
            days_since_checkin = (today - latest_assessment.assessment_date).days
            distinct_recent_30d = len({
                a.assessment_date for a in recent_assessments if a.assessment_date >= recent_30d_cutoff
            })
            # Consistent loggers (>=18 days in 30d) get a brief-pause grace window (flag only >=10d)
            gap_threshold = 10 if distinct_recent_30d >= 18 else 7
            if days_since_checkin >= gap_threshold:
                score += 15.0
                reasons.append({
                    "category": "tracking_gap",
                    "reason_text": f"Digital tracking gap: {days_since_checkin} days inactive since {latest_assessment.assessment_date}",
                    "source_record_type": "assessment",
                    "source_record_id": latest_assessment.id,
                    "timestamp": latest_assessment.assessment_date.isoformat(),
                })
        else:
            # Enrolled patient with no check-ins at all
            score += 10.0
            reasons.append({
                "category": "tracking_gap",
                "reason_text": "Newly linked patient has not recorded initial check-in",
                "source_record_type": "patient_profile",
                "source_record_id": patient_id,
                "timestamp": today.isoformat(),
            })

        # -------------------------------------------------------------------
        # 5. Overdue Follow-up (>=30 days without clinical note, or never noted >=30d after link)
        # -------------------------------------------------------------------
        latest_note_res = await db.execute(
            select(DoctorClinicalNote)
            .where(
                DoctorClinicalNote.patient_id == patient_id,
                DoctorClinicalNote.doctor_id == doctor_id,
            )
            .order_by(DoctorClinicalNote.created_at.desc())
        )
        latest_note = latest_note_res.scalars().first()

        if latest_note and latest_note.created_at:
            note_date = latest_note.created_at.date() if hasattr(latest_note.created_at, "date") else today
            days_since_note = (today - note_date).days
            if days_since_note >= 30:
                score += 10.0
                reasons.append({
                    "category": "overdue_review",
                    "reason_text": f"Routine review due: {days_since_note} days since last clinical note",
                    "source_record_type": "doctor_clinical_note",
                    "source_record_id": latest_note.id,
                    "timestamp": latest_note.created_at.isoformat(),
                })
        elif latest_note is None:
            link_res = await db.execute(
                select(PatientDoctorAccess)
                .where(
                    PatientDoctorAccess.patient_id == patient_id,
                    PatientDoctorAccess.doctor_id == doctor_id,
                    PatientDoctorAccess.status == "active",
                )
                .order_by(PatientDoctorAccess.linked_at.asc())
            )
            active_link = link_res.scalars().first()
            if active_link and active_link.linked_at:
                linked_date = active_link.linked_at.date() if hasattr(active_link.linked_at, "date") else today
                days_since_linked = (today - linked_date).days
                if days_since_linked >= 30:
                    score += 10.0
                    reasons.append({
                        "category": "overdue_review",
                        "reason_text": f"Initial clinical review overdue: {days_since_linked} days since linking with no clinical note",
                        "source_record_type": "patient_doctor_access",
                        "source_record_id": active_link.id,
                        "timestamp": active_link.linked_at.isoformat(),
                    })

        # Determine tier from composite score and clinical categories
        clamped_score = min(100.0, score)

        if has_emergency_red_flag or clamped_score >= 80.0:
            tier = cls.TIER_URGENT
        elif clamped_score >= 50.0:
            tier = cls.TIER_ATTENTION
        elif clamped_score >= 20.0:
            tier = cls.TIER_ADMIN
        else:
            tier = cls.TIER_ROUTINE

        return {
            "score": round(clamped_score, 1),
            "tier": tier,
            "reasons": reasons,
            "has_emergency_or_red_flag_alert": has_emergency_or_red_flag_alert,
            "latest_red_flag_at": latest_red_flag_at,
        }

    @classmethod
    async def refresh_doctor_triage_queue(
        cls,
        db: AsyncSession,
        doctor_id: str,
    ) -> List[DoctorPrioritisationTask]:
        """Refreshes or creates priority queue tasks for all active patients linked to doctor."""
        links_res = await db.execute(
            select(PatientDoctorAccess).where(
                PatientDoctorAccess.doctor_id == doctor_id,
                PatientDoctorAccess.status == "active",
            )
        )
        links = links_res.scalars().all()

        tasks: List[DoctorPrioritisationTask] = []
        seen_patient_ids = set()

        for link in links:
            patient_id = link.patient_id
            if patient_id in seen_patient_ids:
                continue
            seen_patient_ids.add(patient_id)

            eval_result = await cls.evaluate_patient_priority(db, patient_id, doctor_id)

            # Check if task already exists (ordered deterministically so legacy duplicates never crash)
            existing_task_res = await db.execute(
                select(DoctorPrioritisationTask)
                .where(
                    DoctorPrioritisationTask.doctor_id == doctor_id,
                    DoctorPrioritisationTask.patient_id == patient_id,
                )
                .order_by(DoctorPrioritisationTask.updated_at.desc())
            )
            task = existing_task_res.scalars().first()

            effective_tier = eval_result["tier"]
            has_emergency_rf = bool(eval_result.get("has_emergency_or_red_flag_alert"))
            latest_rf_at: Optional[datetime] = eval_result.get("latest_red_flag_at")

            if not task:
                task = DoctorPrioritisationTask(
                    doctor_id=doctor_id,
                    patient_id=patient_id,
                    priority_tier=effective_tier,
                    priority_score=eval_result["score"],
                    reasons=eval_result["reasons"],
                    status="pending",
                )
                db.add(task)
            else:
                task_updated_utc = _as_utc(task.updated_at)
                has_new_red_flag = (
                    latest_rf_at is not None
                    and (task_updated_utc is None or latest_rf_at > task_updated_utc)
                )
                has_suppressed_emergency = (
                    has_emergency_rf
                    and (task.override_tier == cls.TIER_ROUTINE or task.status == "resolved")
                )

                if has_new_red_flag or has_suppressed_emergency:
                    # Safety override: never let a stale routine override or resolved status hide an
                    # active/new emergency or red-flag alert.
                    effective_tier = cls.TIER_URGENT
                    task.override_tier = None
                    task.status = "pending"
                elif task.override_tier:
                    effective_tier = task.override_tier

                task.priority_tier = effective_tier
                task.priority_score = eval_result["score"]
                task.reasons = eval_result["reasons"]
                task.updated_at = datetime.now(timezone.utc)

            tasks.append(task)

        await db.commit()
        # Sort queue by effective tier rank first, then highest priority score descending
        tasks.sort(
            key=lambda t: (
                cls.TIER_RANK.get(t.priority_tier, 99),
                -float(t.priority_score or 0.0),
            )
        )
        return tasks

    @classmethod
    async def override_patient_priority(
        cls,
        db: AsyncSession,
        task_id: str,
        doctor_id: str,
        override_tier: str,
        override_notes: str,
    ) -> DoctorPrioritisationTask:
        """Allows clinician to override triage tier with justification."""
        if override_tier not in cls.TIER_RANK:
            raise ValueError(f"Invalid override tier '{override_tier}'.")

        res = await db.execute(
            select(DoctorPrioritisationTask).where(
                DoctorPrioritisationTask.id == task_id,
                DoctorPrioritisationTask.doctor_id == doctor_id,
            )
        )
        task = res.scalars().first()
        if not task:
            raise ValueError(f"Prioritisation task {task_id} not found.")

        task.override_tier = override_tier
        task.priority_tier = override_tier
        task.override_notes = override_notes
        task.updated_at = datetime.now(timezone.utc)

        await db.commit()
        return task
