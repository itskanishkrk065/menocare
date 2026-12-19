"""Doctor-facing Patient Follow-up Prioritisation Engine.

Ranks patients requiring clinical or administrative follow-up using transparent,
evidence-linked rules, deduplicates tasks, tracks review states, and supports
clinician tier overrides with full audit traceability.
"""

import asyncio
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Optional, Any, Tuple
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import func, select, and_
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
from backend.app.core.database import gather_sessions
from backend.app.services.clinical_state_service import (
    load_triage_evidence,
    refresh_snapshot_isolated,
    schedule_snapshot_refresh,
    triage_mode,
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


@dataclass
class _SevereResponse:
    question_code: Optional[str]
    id: str
    assessment_date: date


@dataclass
class _Evidence:
    """Everything the score for one patient is computed from (see ``_load_evidence``)."""

    alerts: List[Any] = field(default_factory=list)
    anomalies: List[Any] = field(default_factory=list)
    severe: List[_SevereResponse] = field(default_factory=list)
    assessments: List[Tuple[date, str]] = field(default_factory=list)   # most recent first, at most 35
    latest_note: Optional[Any] = None
    link: Optional[Any] = None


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

    # ---------------------------------------------------------------------------------------------
    # Evidence: six reads for the whole panel, run together
    # ---------------------------------------------------------------------------------------------

    @classmethod
    async def _load_evidence(
        cls, db: AsyncSession, patient_ids: List[str], doctor_id: str, today: date
    ) -> Dict[str, "_Evidence"]:
        """Loads everything the scoring needs for every patient in six queries, not six per patient.

        The old queue ran about six queries per patient, one after the other: with a remote
        database at roughly 200 ms a query, nine patients took nine seconds. The queries are the
        same; they are now asked once for all patients and at the same time.
        """
        ids = list(dict.fromkeys(patient_ids))
        if not ids:
            return {}
        three_days_ago = today - timedelta(days=3)
        recent = func.row_number().over(
            partition_by=Assessment.patient_id,
            order_by=(Assessment.assessment_date.desc(), Assessment.id.desc()),
        ).label("rn")
        window = (
            select(Assessment.patient_id, Assessment.assessment_date, Assessment.id, recent)
            .where(Assessment.patient_id.in_(ids), Assessment.assessment_date <= today)
            .subquery()
        )

        async def read_alerts(session: AsyncSession):
            return (await session.execute(
                select(AnomalyAlert).where(
                    AnomalyAlert.patient_id.in_(ids),
                    AnomalyAlert.is_acknowledged_by_doctor == False,  # noqa: E712
                    AnomalyAlert.resolved_at.is_(None),
                )
            )).scalars().all()

        async def read_anomalies(session: AsyncSession):
            return (await session.execute(
                select(ClinicalTrendAnomaly).where(
                    ClinicalTrendAnomaly.patient_id.in_(ids),
                    ClinicalTrendAnomaly.status == "unreviewed",
                )
            )).scalars().all()

        async def read_severe(session: AsyncSession):
            return (await session.execute(
                select(Response.question_code, Response.id, Assessment.patient_id, Assessment.assessment_date)
                .join(Assessment, Response.assessment_id == Assessment.id)
                .where(
                    Assessment.patient_id.in_(ids),
                    Assessment.assessment_date >= three_days_ago,
                    Assessment.assessment_date <= today,
                    Response.intensity == 4,
                )
                .order_by(Assessment.assessment_date.desc())
            )).all()

        async def read_assessments(session: AsyncSession):
            return (await session.execute(
                select(window.c.patient_id, window.c.assessment_date, window.c.id)
                .where(window.c.rn <= 35)
                .order_by(window.c.patient_id, window.c.assessment_date.desc(), window.c.id.desc())
            )).all()

        async def read_notes(session: AsyncSession):
            return (await session.execute(
                select(DoctorClinicalNote)
                .where(DoctorClinicalNote.doctor_id == doctor_id, DoctorClinicalNote.patient_id.in_(ids))
                .order_by(DoctorClinicalNote.created_at.desc())
            )).scalars().all()

        async def read_links(session: AsyncSession):
            return (await session.execute(
                select(PatientDoctorAccess)
                .where(
                    PatientDoctorAccess.doctor_id == doctor_id,
                    PatientDoctorAccess.patient_id.in_(ids),
                    PatientDoctorAccess.status == "active",
                )
                .order_by(PatientDoctorAccess.linked_at.asc())
            )).scalars().all()

        alerts, anomalies, severe, assessments, notes, links = await gather_sessions(
            read_alerts, read_anomalies, read_severe, read_assessments, read_notes, read_links
        )
        evidence = {patient_id: _Evidence() for patient_id in ids}
        for alert in alerts:
            if alert.patient_id in evidence:
                evidence[alert.patient_id].alerts.append(alert)
        for anomaly in anomalies:
            if anomaly.patient_id in evidence:
                evidence[anomaly.patient_id].anomalies.append(anomaly)
        for question_code, response_id, patient_id, assessment_date in severe:
            if patient_id in evidence:
                evidence[patient_id].severe.append(_SevereResponse(question_code, response_id, assessment_date))
        for patient_id, assessment_date, assessment_id in assessments:
            if patient_id in evidence:
                evidence[patient_id].assessments.append((assessment_date, assessment_id))
        for note in notes:
            if note.patient_id in evidence and evidence[note.patient_id].latest_note is None:
                evidence[note.patient_id].latest_note = note
        for link in links:
            if link.patient_id in evidence and evidence[link.patient_id].link is None:
                evidence[link.patient_id].link = link
        return evidence

    @classmethod
    async def evaluate_patient_priority(
        cls,
        db: AsyncSession,
        patient_id: str,
        doctor_id: str,
        *,
        unified_evidence: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Evaluates patient records against transparent rules and returns score, tier, and linked reasons.

        The legacy evaluation is unchanged. When ``unified_evidence`` (the triage evidence of a
        stored clinical state snapshot) is supplied, a second evaluation is returned under
        ``"unified"`` that differs in exactly two ways: a live Tier A red flag that no alert
        covers makes the patient urgent, and chronic alerts whose condition a fresh lab has
        ruled out stop counting. Which evaluation decides is set by the switches.
        """
        item = (await cls._load_evidence(db, [patient_id], doctor_id, date.today())).get(patient_id, _Evidence())
        return await cls._score(db, patient_id, doctor_id, item, date.today(), unified_evidence)

    @classmethod
    async def _score(
        cls,
        db: AsyncSession,
        patient_id: str,
        doctor_id: str,
        item: "_Evidence",
        today: date,
        unified_evidence: Optional[Dict[str, Any]],
    ) -> Dict[str, Any]:
        reasons: List[Dict[str, Any]] = []
        score: float = 0.0

        # -------------------------------------------------------------------
        # 1. Acute Clinical Red Flags & Pattern Warning Alerts
        # -------------------------------------------------------------------
        has_emergency_red_flag = False
        has_emergency_or_red_flag_alert = False
        latest_red_flag_at: Optional[datetime] = None
        warning_alert_count = 0
        warning_alerts: List[Tuple[str, str]] = []  # (alert id, condition code)

        for alert in item.alerts:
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
                warning_alerts.append((str(alert.id), str(alert.condition_code or "")))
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
        for a in item.anomalies:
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
        severe_resps = [r for r in item.severe if not _is_non_symptom_code(r.question_code)]
        if severe_resps:
            score += 25.0
            for r in severe_resps[:2]:  # limit to top 2 reasons to avoid bloating
                label = _symptom_label(r.question_code)
                reasons.append({
                    "category": "severe_symptom",
                    "reason_text": f"Maximum severity (4/4) reported for {label} on {r.assessment_date}",
                    "source_record_type": "response",
                    "source_record_id": r.id,
                    "timestamp": r.assessment_date.isoformat(),
                })

        # -------------------------------------------------------------------
        # 4. Tracking Gaps / Inactivity (brief-pause tolerant for consistent loggers)
        # -------------------------------------------------------------------
        recent_30d_cutoff = today - timedelta(days=30)
        if item.assessments:
            latest_assessment_date, latest_assessment_id = item.assessments[0]
            days_since_checkin = (today - latest_assessment_date).days
            distinct_recent_30d = len({d for d, _ in item.assessments if d >= recent_30d_cutoff})
            # Consistent loggers (>=18 days in 30d) get a brief-pause grace window (flag only >=10d)
            gap_threshold = 10 if distinct_recent_30d >= 18 else 7
            if days_since_checkin >= gap_threshold:
                score += 15.0
                reasons.append({
                    "category": "tracking_gap",
                    "reason_text": f"Digital tracking gap: {days_since_checkin} days inactive since {latest_assessment_date}",
                    "source_record_type": "assessment",
                    "source_record_id": latest_assessment_id,
                    "timestamp": latest_assessment_date.isoformat(),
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
        latest_note = item.latest_note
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
            active_link = item.link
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

        result = {
            "score": round(clamped_score, 1),
            "tier": tier,
            "reasons": reasons,
            "has_emergency_or_red_flag_alert": has_emergency_or_red_flag_alert,
            "latest_red_flag_at": latest_red_flag_at,
        }
        if unified_evidence is not None:
            unhandled = set()
            if unified_evidence.get("tier_a_present") and not has_emergency_or_red_flag_alert:
                unhandled = await cls._unhandled_tier_a(db, patient_id, unified_evidence)
            result["unified"] = cls.apply_unified_evidence(
                result, unified_evidence, warning_alerts=warning_alerts, unhandled_tier_a=unhandled
            )
        return result

    @staticmethod
    async def _unhandled_tier_a(
        db: AsyncSession, patient_id: str, unified_evidence: Dict[str, Any]
    ) -> set:
        """Live Tier A codes that no alert covers.

        An alert of the same code created inside the finding's own window counts as handled,
        whichever clinician has seen it: the live check is a safety net for findings the alert
        pipeline never turned into an alert, not a way to re-raise something already reviewed.
        """
        windows = unified_evidence.get("tier_a_recency_days") or {}
        now = datetime.now(timezone.utc)
        unhandled: set = set()
        for code in unified_evidence.get("tier_a_codes") or []:
            window_days = int(windows.get(code) or 3)
            covered = await db.execute(
                select(AnomalyAlert.id).where(
                    AnomalyAlert.patient_id == patient_id,
                    AnomalyAlert.condition_code == code,
                    AnomalyAlert.created_at >= now - timedelta(days=window_days),
                )
            )
            if covered.scalars().first() is None:
                unhandled.add(code)
        return unhandled

    @staticmethod
    def apply_unified_evidence(
        legacy: Dict[str, Any],
        unified_evidence: Dict[str, Any],
        *,
        warning_alerts: List[Tuple[str, str]],
        unhandled_tier_a: set,
    ) -> Dict[str, Any]:
        """The unified view of one patient's priority (pure; ``legacy`` is not modified).

        Identical to ``legacy`` unless something changed, and ``changes`` lists every
        difference in words. Tier A can only raise a patient to urgent; a lab rule-out can
        only remove the warning points of the alert it supersedes.
        """
        score = float(legacy["score"])
        reasons = [dict(r) for r in legacy["reasons"]]
        has_red_flag = bool(legacy["has_emergency_or_red_flag_alert"])
        latest_red_flag_at = legacy["latest_red_flag_at"]
        changes: List[str] = []

        ruled_out = set(unified_evidence.get("ruled_out_codes") or [])
        removed = {alert_id for alert_id, code in warning_alerts if code in ruled_out}
        if removed:
            kept = [item for item in warning_alerts if item[0] not in removed]
            score -= min(50.0, 25.0 * len(warning_alerts)) - min(50.0, 25.0 * len(kept))
            reasons = [
                r for r in reasons
                if not (r.get("category") == "clinical_warning" and r.get("source_record_id") in removed)
            ]
            codes = sorted({code for _, code in warning_alerts if code in ruled_out})
            changes.append(
                "No longer counted (ruled out by a fresh lab): " + ", ".join(codes)
            )

        if unhandled_tier_a:
            now = datetime.now(timezone.utc)
            if not has_red_flag:
                score += 90.0
            has_red_flag = True
            latest_red_flag_at = now
            for code in sorted(unhandled_tier_a):
                reasons.append({
                    "category": "tier_a_live",
                    "reason_text": f"Live safety check: {code.replace('RED_', '').replace('_', ' ').title()} is present and no alert covers it",
                    "source_record_type": "clinical_state_snapshot",
                    "source_record_id": None,
                    "timestamp": now.isoformat(),
                })
            changes.append("Raised to urgent by the live safety check: " + ", ".join(sorted(unhandled_tier_a)))

        score = min(100.0, max(0.0, score))
        if has_red_flag or score >= 80.0:
            tier = PatientPrioritisationService.TIER_URGENT
        elif score >= 50.0:
            tier = PatientPrioritisationService.TIER_ATTENTION
        elif score >= 20.0:
            tier = PatientPrioritisationService.TIER_ADMIN
        else:
            tier = PatientPrioritisationService.TIER_ROUTINE
        return {
            "score": round(score, 1),
            "tier": tier,
            "reasons": reasons,
            "has_emergency_or_red_flag_alert": has_red_flag,
            "latest_red_flag_at": latest_red_flag_at,
            "changes": changes,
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
        mode = triage_mode()
        today = date.today()
        patient_ids = [link.patient_id for link in links]
        # Six reads for the whole panel, at the same time, instead of six per patient. The stored
        # triage evidence is one more read of the same kind, so it is asked next to them on its
        # own connection and shares their round trip. The existing tasks are asked at the same
        # time too, but on the request's own session: they are updated and committed below, and a
        # row from another session would not be.
        async def read_stored_evidence():
            return (await gather_sessions(
                lambda session: load_triage_evidence(session, patient_ids, today)
            ))[0]

        async def read_existing_tasks():
            # One query for every task of this doctor instead of one per patient. When a patient
            # has legacy duplicate tasks, the first row per patient in descending updated_at order
            # is kept, which is the row the per-patient lookup returned.
            task_rows = (await db.execute(
                select(DoctorPrioritisationTask)
                .where(
                    DoctorPrioritisationTask.doctor_id == doctor_id,
                    DoctorPrioritisationTask.patient_id.in_(patient_ids),
                )
                .order_by(DoctorPrioritisationTask.updated_at.desc())
            )).scalars().all()
            task_by_patient: Dict[str, DoctorPrioritisationTask] = {}
            for task_row in task_rows:
                task_by_patient.setdefault(task_row.patient_id, task_row)
            return task_by_patient

        evidence, evidence_map, task_by_patient = await asyncio.gather(
            cls._load_evidence(db, patient_ids, doctor_id, today), read_stored_evidence(), read_existing_tasks()
        )
        missing_snapshot: List[str] = []

        for link in links:
            patient_id = link.patient_id
            if patient_id in seen_patient_ids:
                continue
            seen_patient_ids.add(patient_id)

            unified_evidence = evidence_map.get(patient_id)
            if mode != "off" and unified_evidence is None:
                if mode == "on":
                    # The unified view decides, so its evidence has to exist before scoring.
                    snapshot = await refresh_snapshot_isolated(
                        patient_id=patient_id, as_of=today, source="triage_refresh"
                    )
                    unified_evidence = dict(snapshot.triage_evidence) if snapshot is not None else None
                else:
                    # Shadow only compares, so the queue does not wait for it: the snapshot is
                    # refreshed after this response and the comparison appears on the next load.
                    missing_snapshot.append(patient_id)

            eval_result = await cls._score(
                db, patient_id, doctor_id, evidence.get(patient_id, _Evidence()), today, unified_evidence
            )
            unified_evaluation = eval_result.pop("unified", None)
            if mode == "on" and unified_evaluation is not None:
                eval_result = unified_evaluation

            # Check if task already exists (ordered deterministically so legacy duplicates never crash)
            task = task_by_patient.get(patient_id)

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

            # Transient: reported by the queue endpoint for comparison, never stored on the task.
            task._unified_evaluation = unified_evaluation
            tasks.append(task)

        await db.commit()
        for patient_id in missing_snapshot:
            schedule_snapshot_refresh(patient_id=patient_id, as_of=today, source="triage_refresh")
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
