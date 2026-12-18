"""Phase 3: Health Journey aggregation, idempotent milestones, and weekly reflection service.

Reuses existing Assessment, BleedingRecord, PatientMedication, MedicationLog,
AppointmentRequest, ClinicalReport, AnomalyAlert, and overview_summary analytics
without duplicating clinical records or calculations.
"""

from datetime import date, datetime, timedelta, timezone
from typing import Optional, List, Dict, Any
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from backend.app.models import (
    Assessment,
    BleedingRecord,
    PatientMedication,
    MedicationLog,
    AppointmentRequest,
    ClinicalReport,
    AnomalyAlert,
    PatientPersonalGoal,
    PatientPersonalisationProfile,
    PatientJournalEntry,
    PatientMilestone,
    PatientConsultationPrep,
)
from backend.app.analytics.overview_summary import build_patient_overview_payload
from backend.app.schemas import (
    TimelineEventItem,
    TimelineResponse,
    WeeklyReflectionResponse,
)


PRIORITY_TIMELINE_KEYWORDS: Dict[str, List[str]] = {
    "sleep": ["sleep", "SL_SQ", "night"],
    "hot_flashes_night_sweats": ["hot flash", "night sweat", "VM_HF", "VM_NS", "vasomotor"],
    "mood_wellbeing": ["mood", "PS_MD"],
    "anxiety_stress": ["anxiety", "irritab", "PS_AX", "PS_IR"],
    "fatigue_energy": ["fatigue", "energy", "PH_FT", "COG_FOG"],
    "joint_muscle": ["joint", "muscle", "PH_JP"],
    "period_cycle": ["bleeding", "period", "cycle", "pelvic"],
    "intimate_pelvic": ["pelvic", "bladder", "dryness", "intimate"],
}


def _infer_priority_tags(text_blob: str, category_hint: Optional[str] = None) -> List[str]:
    lower = text_blob.lower()
    tags: List[str] = []
    if category_hint and category_hint in PRIORITY_TIMELINE_KEYWORDS:
        tags.append(category_hint)
    for prio, keywords in PRIORITY_TIMELINE_KEYWORDS.items():
        if prio in tags:
            continue
        if any(kw.lower() in lower for kw in keywords):
            tags.append(prio)
    return tags


# Sort floor for events without a timestamp (e.g. the estimated next cycle window).
_EARLIEST_UTC = datetime.min.replace(tzinfo=timezone.utc)


def _as_utc_aware(value: Optional[datetime]) -> datetime:
    """Normalizes a timestamp to UTC-aware so mixed values stay mutually comparable.

    SQLite returns naive datetimes for ``DateTime(timezone=True)`` columns while
    PostgreSQL returns aware ones; naive values are stored as UTC by the models.
    Without this, a timestamp-less event sharing a date with a timestamped event
    raises ``TypeError: can't compare offset-naive and offset-aware datetimes``.
    """
    if value is None:
        return _EARLIEST_UTC
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


async def sync_patient_milestones(patient_id: str, db: AsyncSession) -> List[PatientMilestone]:
    """Idempotently checks patient activity records and creates missing milestones."""
    existing_res = await db.execute(
        select(PatientMilestone).where(PatientMilestone.patient_id == patient_id)
    )
    existing = {m.milestone_key: m for m in existing_res.scalars().all()}
    created_any = False

    def _add_if_missing(
        key: str,
        title: str,
        description: str,
        category: str,
        achieved_date: date,
        ref_type: Optional[str] = None,
        ref_id: Optional[str] = None,
    ):
        nonlocal created_any
        if key in existing:
            return
        m = PatientMilestone(
            patient_id=patient_id,
            milestone_key=key,
            title=title,
            description=description,
            category=category,
            achieved_date=achieved_date,
            source_ref_type=ref_type,
            source_ref_id=ref_id,
        )
        db.add(m)
        existing[key] = m
        created_any = True

    # 1. Assessment-based milestones
    assess_res = await db.execute(
        select(Assessment)
        .where(Assessment.patient_id == patient_id)
        .order_by(Assessment.assessment_date.asc(), Assessment.completed_at.asc())
    )
    assessments = list(assess_res.scalars().all())
    if assessments:
        first_a = assessments[0]
        _add_if_missing(
            "first_checkin",
            "First check-in recorded",
            "You completed your very first MenoCare symptom check-in.",
            "tracking",
            first_a.assessment_date,
            "assessment",
            first_a.id,
        )

        distinct_dates = sorted({a.assessment_date for a in assessments})
        if len(distinct_dates) >= 7:
            _add_if_missing(
                "seven_recorded_days",
                "7 days of health tracking",
                "You have recorded check-ins across 7 separate days.",
                "tracking",
                distinct_dates[6],
                "assessment",
                None,
            )
        if len(distinct_dates) >= 30:
            _add_if_missing(
                "thirty_recorded_days",
                "30 days of health tracking",
                "You have built a 30-day record of your symptoms and wellbeing.",
                "tracking",
                distinct_dates[29],
                "assessment",
                None,
            )
        if len(assessments) >= 20:
            _add_if_missing(
                "twenty_assessments",
                "20 completed check-ins",
                "You have completed 20 check-ins over time.",
                "tracking",
                assessments[19].assessment_date,
                "assessment",
                assessments[19].id,
            )
        if (distinct_dates[-1] - distinct_dates[0]).days >= 180:
            _add_if_missing(
                "six_months_history",
                "Six months of health history",
                "Your MenoCare records now span six months or more.",
                "tracking",
                distinct_dates[-1],
                "assessment",
                None,
            )

    # 2. First saved personal journal note
    journal_res = await db.execute(
        select(PatientJournalEntry)
        .where(PatientJournalEntry.patient_id == patient_id)
        .order_by(PatientJournalEntry.entry_date.asc(), PatientJournalEntry.created_at.asc())
    )
    first_note = journal_res.scalars().first()
    if first_note:
        _add_if_missing(
            "first_journal_note",
            "First personal note saved",
            "You wrote your first private reflection in My Journal.",
            "journal",
            first_note.entry_date,
            "journal_entry",
            first_note.id,
        )

    # 3. First completed personal goal
    goal_res = await db.execute(
        select(PatientPersonalGoal)
        .where(
            PatientPersonalGoal.patient_id == patient_id,
            PatientPersonalGoal.status == "completed",
        )
        .order_by(PatientPersonalGoal.completed_at.asc(), PatientPersonalGoal.updated_at.asc())
    )
    first_goal = goal_res.scalars().first()
    if first_goal:
        g_date = (first_goal.completed_at or first_goal.updated_at).date()
        _add_if_missing(
            "first_completed_goal",
            "First personal goal completed",
            f"You completed your personal goal: {first_goal.title}.",
            "goals",
            g_date,
            "personal_goal",
            first_goal.id,
        )

    # 4. First consultation preparation (report or appointment)
    appt_res = await db.execute(
        select(AppointmentRequest)
        .where(AppointmentRequest.patient_id == patient_id)
        .order_by(AppointmentRequest.created_at.asc())
    )
    first_appt = appt_res.scalars().first()
    report_res = await db.execute(
        select(ClinicalReport)
        .where(ClinicalReport.patient_id == patient_id)
        .order_by(ClinicalReport.created_at.asc())
    )
    first_report = report_res.scalars().first()
    if first_appt or first_report:
        prep_date = min(
            [d for d in [first_appt.created_at.date() if first_appt else None, first_report.created_at.date() if first_report else None] if d is not None]
        )
        _add_if_missing(
            "first_consultation_prep",
            "First consultation preparation",
            "You prepared for or requested a clinician visit using MenoCare.",
            "care",
            prep_date,
            "appointment" if first_appt else "report",
            first_appt.id if first_appt else (first_report.id if first_report else None),
        )

    if created_any:
        await db.commit()

    refreshed = await db.execute(
        select(PatientMilestone)
        .where(PatientMilestone.patient_id == patient_id)
        .order_by(PatientMilestone.achieved_date.desc(), PatientMilestone.created_at.desc())
    )
    return list(refreshed.scalars().all())


async def build_patient_timeline(
    patient_id: str,
    db: AsyncSession,
    category: Optional[str] = None,
    priority: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    limit: int = 30,
    offset: int = 0,
) -> TimelineResponse:
    """Builds a paginated chronological timeline from existing patient-owned records."""
    events: List[TimelineEventItem] = []

    def _in_range(d: date) -> bool:
        if start_date and d < start_date:
            return False
        if end_date and d > end_date:
            return False
        return True

    # 1. Tracking: Assessments + System Observations (alerts)
    if not category or category in ("all", "tracking"):
        a_res = await db.execute(
            select(Assessment)
            .where(Assessment.patient_id == patient_id)
            .options(selectinload(Assessment.responses))
        )
        for a in a_res.scalars().all():
            if not _in_range(a.assessment_date):
                continue
            reported_codes = [r.question_code for r in a.responses if (r.intensity or 0) > 0]
            count = len(a.responses)
            events.append(
                TimelineEventItem(
                    id=f"assess:{a.id}",
                    event_date=a.assessment_date,
                    event_timestamp=a.completed_at,
                    title="Daily symptom check-in",
                    description=f"Recorded {count} symptom items ({len(reported_codes)} active).",
                    category="tracking",
                    source_type="patient_recorded",
                    source_label="Recorded by you",
                    record_id=a.id,
                    link_tab="analytics",
                    priority_tags=_infer_priority_tags(" ".join(reported_codes)),
                )
            )

        alert_res = await db.execute(
            select(AnomalyAlert).where(AnomalyAlert.patient_id == patient_id)
        )
        for al in alert_res.scalars().all():
            al_date = al.created_at.date()
            if not _in_range(al_date):
                continue
            # AnomalyAlert stores its narrative in `description` (there is no `explanation` column).
            al_description = getattr(al, "description", None) or ""
            events.append(
                TimelineEventItem(
                    id=f"alert:{al.id}",
                    event_date=al_date,
                    event_timestamp=al.created_at,
                    title=f"Health observation: {al.condition_name}",
                    description=al_description,
                    category="tracking",
                    source_type="system_generated",
                    source_label="System observation",
                    record_id=al.id,
                    link_tab="insights",
                    priority_tags=_infer_priority_tags(
                        f"{al.condition_code} {al.condition_name} {al_description}"
                    ),
                )
            )

    # 2. Personal Journal Notes (private)
    if not category or category in ("all", "journal"):
        j_res = await db.execute(
            select(PatientJournalEntry).where(PatientJournalEntry.patient_id == patient_id)
        )
        for j in j_res.scalars().all():
            if not _in_range(j.entry_date):
                continue
            preview = j.body[:140] + ("..." if len(j.body) > 140 else "")
            events.append(
                TimelineEventItem(
                    id=f"journal:{j.id}",
                    event_date=j.entry_date,
                    event_timestamp=j.created_at,
                    title=j.title,
                    description=preview,
                    category="journal",
                    source_type="patient_recorded",
                    source_label="Personal journal (private)",
                    record_id=j.id,
                    link_tab="journey",
                    priority_tags=_infer_priority_tags(f"{j.title} {j.body}", j.category),
                )
            )

    # 3. Medications & Logs
    if not category or category in ("all", "medication"):
        m_res = await db.execute(
            select(PatientMedication).where(PatientMedication.patient_id == patient_id)
        )
        meds = {m.id: m for m in m_res.scalars().all()}
        for m in meds.values():
            m_date = m.created_at.date()
            if _in_range(m_date):
                events.append(
                    TimelineEventItem(
                        id=f"med:{m.id}",
                        event_date=m_date,
                        event_timestamp=m.created_at,
                        title=f"Medication added: {m.name}",
                        description=f"{m.dosage} · {m.frequency}",
                        category="medication",
                        source_type="patient_recorded",
                        source_label="Recorded by you",
                        record_id=m.id,
                        link_tab="medications",
                        priority_tags=[],
                    )
                )

        log_res = await db.execute(
            select(MedicationLog).where(MedicationLog.patient_id == patient_id)
        )
        for ml in log_res.scalars().all():
            if not _in_range(ml.log_date):
                continue
            med = meds.get(ml.medication_id)
            med_name = med.name if med else "Medication"
            events.append(
                TimelineEventItem(
                    id=f"medlog:{ml.id}",
                    event_date=ml.log_date,
                    event_timestamp=ml.logged_at,
                    title=f"{med_name}: {'Taken' if ml.taken else 'Missed'}",
                    description=f"Medication log for {ml.log_date.isoformat()}.",
                    category="medication",
                    source_type="patient_recorded",
                    source_label="Recorded by you",
                    record_id=ml.id,
                    link_tab="medications",
                    priority_tags=[],
                )
            )

    # 4. Appointments & Clinical Reports
    if not category or category in ("all", "appointments"):
        ap_res = await db.execute(
            select(AppointmentRequest).where(AppointmentRequest.patient_id == patient_id)
        )
        for ap in ap_res.scalars().all():
            ap_date = ap.requested_date or ap.created_at.date()
            if not _in_range(ap_date):
                continue
            is_clinician = ap.status in ("confirmed", "scheduled", "completed")
            events.append(
                TimelineEventItem(
                    id=f"appt:{ap.id}",
                    event_date=ap_date,
                    event_timestamp=ap.created_at,
                    title=f"Consultation ({ap.status})",
                    description=ap.reason,
                    category="appointments",
                    source_type="clinician_recorded" if is_clinician else "patient_recorded",
                    source_label="Clinician schedule" if is_clinician else "Requested by you",
                    record_id=ap.id,
                    link_tab="telehealth",
                    priority_tags=_infer_priority_tags(ap.reason),
                )
            )

        rep_res = await db.execute(
            select(ClinicalReport).where(ClinicalReport.patient_id == patient_id)
        )
        for rep in rep_res.scalars().all():
            r_date = rep.created_at.date()
            if not _in_range(r_date):
                continue
            events.append(
                TimelineEventItem(
                    id=f"report:{rep.id}",
                    event_date=r_date,
                    event_timestamp=rep.created_at,
                    title="Clinician summary report generated",
                    description=f"Covers {rep.start_date.isoformat()} to {rep.end_date.isoformat()}.",
                    category="appointments",
                    source_type="system_generated",
                    source_label="Generated health report",
                    record_id=rep.id,
                    link_tab="telehealth",
                    priority_tags=[],
                )
            )

        prep_res = await db.execute(
            select(PatientConsultationPrep).where(PatientConsultationPrep.patient_id == patient_id)
        )
        for prep in prep_res.scalars().all():
            p_date = prep.created_at.date()
            if not _in_range(p_date):
                continue
            events.append(
                TimelineEventItem(
                    id=f"prep:{prep.id}",
                    event_date=p_date,
                    event_timestamp=prep.created_at,
                    title="Consultation preparation saved",
                    description=(
                        f"{prep.reporting_period_days}-day prep report"
                        f"{' · Shared with doctor' if prep.shared_with_doctor else ' · Private draft'}."
                    ),
                    category="appointments",
                    source_type="patient_recorded",
                    source_label="Care Companion prep",
                    record_id=prep.id,
                    link_tab="care_companion",
                    priority_tags=[],
                )
            )

    # 5. Cycle History (Recorded + clearly labeled estimated next window)
    if not category or category in ("all", "cycle"):
        b_res = await db.execute(
            select(BleedingRecord)
            .where(BleedingRecord.patient_id == patient_id)
            .order_by(BleedingRecord.record_date.desc())
        )
        bleed_records = [b for b in b_res.scalars().all() if b.status and b.status != "none"]
        for b in bleed_records:
            if not _in_range(b.record_date):
                continue
            pain_txt = (
                f" · Pelvic discomfort {b.pelvic_pain_intensity}/4"
                if (b.pelvic_pain_intensity or 0) > 0
                else ""
            )
            events.append(
                TimelineEventItem(
                    id=f"cycle:{b.id}",
                    event_date=b.record_date,
                    event_timestamp=b.created_at,
                    title=f"Cycle log: {b.status} flow",
                    description=f"Recorded bleeding on {b.record_date.isoformat()}{pain_txt}.",
                    category="cycle",
                    source_type="patient_recorded",
                    source_label="Recorded by you",
                    record_id=b.id,
                    link_tab="calendar",
                    priority_tags=["period_cycle", "intimate_pelvic"] if (b.pelvic_pain_intensity or 0) > 0 else ["period_cycle"],
                )
            )
        if bleed_records:
            latest_cycle = bleed_records[0]
            est_date = latest_cycle.record_date + timedelta(days=28)
            if _in_range(est_date):
                events.append(
                    TimelineEventItem(
                        id=f"cycle_est:{latest_cycle.id}",
                        event_date=est_date,
                        event_timestamp=None,
                        title="Estimated next cycle window (approx.)",
                        description=f"Approximate 28-day reference from your recorded log on {latest_cycle.record_date.isoformat()}.",
                        category="cycle",
                        source_type="system_generated",
                        source_label="Estimated cycle reference",
                        record_id=latest_cycle.id,
                        link_tab="calendar",
                        priority_tags=["period_cycle"],
                        is_estimated=True,
                    )
                )

    # 6. Milestones
    if not category or category in ("all", "milestones"):
        milestones = await sync_patient_milestones(patient_id, db)
        for ms in milestones:
            if not _in_range(ms.achieved_date):
                continue
            events.append(
                TimelineEventItem(
                    id=f"milestone:{ms.id}",
                    event_date=ms.achieved_date,
                    event_timestamp=ms.created_at,
                    title=ms.title,
                    description=ms.description,
                    category="milestones",
                    source_type="system_generated",
                    source_label="Tracking milestone",
                    record_id=ms.id,
                    link_tab="journey",
                    priority_tags=[],
                )
            )

    if priority:
        events = [ev for ev in events if priority in ev.priority_tags]

    # Newest first; every sort key is normalized to (date, UTC-aware timestamp) so
    # same-day events never compare a naive timestamp against an aware one.
    events.sort(
        key=lambda ev: (ev.event_date, _as_utc_aware(ev.event_timestamp)),
        reverse=True,
    )

    total = len(events)
    sliced = events[offset : offset + limit]
    return TimelineResponse(
        total=total,
        limit=limit,
        offset=offset,
        has_more=(offset + len(sliced)) < total,
        items=sliced,
    )


async def build_weekly_reflection(
    patient_id: str,
    db: AsyncSession,
    days: int = 7,
) -> WeeklyReflectionResponse:
    """Builds a deterministic reflection summary using the existing overview_summary engine."""
    pref_res = await db.execute(
        select(PatientPersonalisationProfile).where(
            PatientPersonalisationProfile.patient_id == patient_id
        )
    )
    pref = pref_res.scalar_one_or_none()
    enabled = True if (pref is None or pref.weekly_reflections_enabled is None) else bool(pref.weekly_reflections_enabled)
    priorities = list(pref.health_priorities or []) if pref else []

    today = date.today()
    start_d = today - timedelta(days=days - 1)

    if not enabled:
        return WeeklyReflectionResponse(
            enabled=False,
            period_days=days,
            start_date=start_d,
            end_date=today,
            sufficient_data=False,
            completed_days=0,
            incomplete_days=0,
            missing_days=days,
            summary_text="Personal reflections are currently turned off in your preferences.",
        )

    a_res = await db.execute(
        select(Assessment)
        .where(Assessment.patient_id == patient_id)
        .options(selectinload(Assessment.responses))
    )
    assessments = list(a_res.scalars().all())
    m_res = await db.execute(
        select(PatientMedication).where(PatientMedication.patient_id == patient_id)
    )
    meds = list(m_res.scalars().all())
    ml_res = await db.execute(
        select(MedicationLog).where(MedicationLog.patient_id == patient_id)
    )
    med_logs = list(ml_res.scalars().all())

    overview = build_patient_overview_payload(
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

    period_info = overview["period"]
    completed = period_info["complete_days"]
    incomplete = period_info["incomplete_days"]
    missing = max(0, days - period_info["logged_days"])
    sufficient = completed >= 3

    ranking = overview["symptom_ranking"]
    top_symptoms = [
        {
            "name": s["name"],
            "reported_days": s["reported_days"],
            "assessed_days": s["assessed_days"],
            "severity_label": s["severity_label"],
        }
        for s in ranking
        if s["reported_days"] > 0
    ][:3]

    if not sufficient:
        summary_text = (
            f"In the last {days} days ({period_info['start_date']} to {period_info['end_date']}), "
            f"you completed {completed} full check-in{'s' if completed != 1 else ''}. "
            "At least 3 completed check-in days are needed before summarising symptom trends."
        )
    else:
        top_part = (
            f" {top_symptoms[0]['name']} was one of your most frequently reported concerns "
            f"({top_symptoms[0]['reported_days']} of {top_symptoms[0]['assessed_days']} assessed days)."
            if top_symptoms
            else ""
        )
        summary_text = (
            f"You completed check-ins on {completed} of the last {days} days "
            f"({period_info['start_date']} to {period_info['end_date']}).{top_part}"
        )

    intensity_freq_notes: List[str] = []
    if sufficient:
        for s in ranking[:4]:
            if s["reported_days"] > 0:
                intensity_freq_notes.append(
                    f"{s['name']}: reported on {s['reported_days']} of {s['assessed_days']} days "
                    f"(average severity when reported: {s['avg_severity_when_reported']:.1f}/4, {s['severity_label']})."
                )

    priority_notes: List[str] = []
    for p in priorities:
        if p == "sleep":
            sl = overview["daily_life"]["sleep"]
            if sl["assessed_days"] > 0:
                priority_notes.append(
                    f"Sleep priority: disrupted on {sl['reported_days']} of {sl['assessed_days']} assessed days."
                )
        elif p == "hot_flashes_night_sweats":
            hf = next((s for s in ranking if s["code"] == "VM_HF"), None)
            if hf and hf["assessed_days"] > 0:
                priority_notes.append(
                    f"Hot flashes priority: logged on {hf['reported_days']} of {hf['assessed_days']} days."
                )

    questions: List[str] = []
    if top_symptoms:
        questions.append(
            f"What options or everyday adjustments might help with {top_symptoms[0]['name'].lower()}?"
        )
    if priorities:
        questions.append(
            "How do my recent logs align with the health areas I am focusing on right now?"
        )

    caveat = None
    if incomplete > 0 or missing > 0:
        caveat = (
            f"{incomplete} incomplete and {missing} unlogged days in this {days}-day window "
            "are not treated as symptom-free days and may limit trend interpretation."
        )

    return WeeklyReflectionResponse(
        enabled=True,
        period_days=days,
        start_date=date.fromisoformat(period_info["start_date"]),
        end_date=date.fromisoformat(period_info["end_date"]),
        sufficient_data=sufficient,
        completed_days=completed,
        incomplete_days=incomplete,
        missing_days=missing,
        summary_text=summary_text,
        most_frequent_symptoms=top_symptoms,
        intensity_frequency_notes=intensity_freq_notes,
        priority_notes=priority_notes,
        questions_for_doctor=questions,
        data_caveat=caveat,
    )
