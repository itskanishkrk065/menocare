"""Phase 3: Patient-owned Health Journey, Journal, Milestones, Saved Insights & Reflection endpoints."""

from datetime import date, datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.database import gather_sessions, get_db
from backend.app.api.deps import get_current_user, get_current_patient
from backend.app.models import (
    User,
    PatientProfile,
    PatientJournalEntry,
    PatientSavedInsight,
    AnomalyAlert,
    ClinicalReport,
    AuditLog,
)
from backend.app.schemas import (
    JournalEntryCreate,
    JournalEntryUpdate,
    JournalEntryResponse,
    MilestoneResponse,
    SavedInsightCreate,
    SavedInsightUpdate,
    SavedInsightResponse,
    TimelineCategory,
    HealthPriorityCode,
    TimelineResponse,
    WeeklyReflectionResponse,
)
from backend.app.services.health_journey_service import (
    sync_patient_milestones,
    build_patient_timeline,
    build_weekly_reflection,
)

router = APIRouter()


@router.get("/timeline", response_model=TimelineResponse)
async def get_health_timeline(
    category: Optional[TimelineCategory] = Query(default=None),
    priority: Optional[HealthPriorityCode] = Query(default=None),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Returns a paginated chronological timeline grounded in the patient's existing records."""
    return await build_patient_timeline(
        patient_id=patient.id,
        db=db,
        category=category,
        priority=priority,
        start_date=start_date,
        end_date=end_date,
        limit=limit,
        offset=offset,
    )


@router.get("/journal", response_model=list[JournalEntryResponse])
async def list_journal_entries(
    q: Optional[str] = Query(default=None, max_length=100),
    category: Optional[str] = Query(default=None, max_length=64),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Lists the authenticated patient's private journal entries."""
    stmt = select(PatientJournalEntry).where(PatientJournalEntry.patient_id == patient.id)
    if category:
        stmt = stmt.where(PatientJournalEntry.category == category)
    if q:
        like_term = f"%{q.strip()}%"
        stmt = stmt.where(
            PatientJournalEntry.title.ilike(like_term)
            | PatientJournalEntry.body.ilike(like_term)
        )
    stmt = (
        stmt.order_by(PatientJournalEntry.entry_date.desc(), PatientJournalEntry.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    res = await db.execute(stmt)
    return list(res.scalars().all())


@router.post("/journal", response_model=JournalEntryResponse, status_code=status.HTTP_201_CREATED)
async def create_journal_entry(
    payload: JournalEntryCreate,
    patient: PatientProfile = Depends(get_current_patient),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Creates a private personal journal entry owned by the authenticated patient."""
    entry = PatientJournalEntry(
        patient_id=patient.id,
        title=payload.title,
        body=payload.body,
        entry_date=payload.entry_date,
        category=payload.category,
    )
    db.add(entry)
    db.add(
        AuditLog(
            actor_id=current_user.id,
            patient_id=patient.id,
            action="CREATE_JOURNAL_ENTRY",
            details="Patient created a private personal journal entry.",
        )
    )
    await db.commit()
    await db.refresh(entry)
    return entry


@router.patch("/journal/{entry_id}", response_model=JournalEntryResponse)
async def update_journal_entry(
    entry_id: str,
    payload: JournalEntryUpdate,
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Updates a private journal entry owned by the authenticated patient."""
    res = await db.execute(
        select(PatientJournalEntry).where(
            PatientJournalEntry.id == entry_id,
            PatientJournalEntry.patient_id == patient.id,
        )
    )
    entry = res.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Journal entry not found.")

    fields_set = payload.model_fields_set
    if "title" in fields_set and payload.title is not None:
        entry.title = payload.title
    if "body" in fields_set and payload.body is not None:
        entry.body = payload.body
    if "entry_date" in fields_set and payload.entry_date is not None:
        entry.entry_date = payload.entry_date
    if "category" in fields_set:
        entry.category = payload.category

    entry.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(entry)
    return entry


@router.delete("/journal/{entry_id}")
async def delete_journal_entry(
    entry_id: str,
    patient: PatientProfile = Depends(get_current_patient),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Deletes a private journal entry owned by the authenticated patient."""
    res = await db.execute(
        select(PatientJournalEntry).where(
            PatientJournalEntry.id == entry_id,
            PatientJournalEntry.patient_id == patient.id,
        )
    )
    entry = res.scalar_one_or_none()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Journal entry not found.")

    await db.delete(entry)
    db.add(
        AuditLog(
            actor_id=current_user.id,
            patient_id=patient.id,
            action="DELETE_JOURNAL_ENTRY",
            details="Patient deleted a private personal journal entry.",
        )
    )
    await db.commit()
    return {"success": True, "id": entry_id}


@router.get("/milestones", response_model=list[MilestoneResponse])
async def list_milestones(
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Idempotently syncs and returns the authenticated patient's tracking milestones."""
    return await sync_patient_milestones(patient.id, db)


@router.get("/saved-insights", response_model=list[SavedInsightResponse])
async def list_saved_insights(
    item_type: Optional[str] = Query(default=None, max_length=32),
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Lists the authenticated patient's saved insights and bookmarks."""
    stmt = select(PatientSavedInsight).where(PatientSavedInsight.patient_id == patient.id)
    if item_type:
        stmt = stmt.where(PatientSavedInsight.item_type == item_type)
    stmt = stmt.order_by(PatientSavedInsight.saved_at.desc())
    # The saved items and the alert and report ids they are checked against do not depend on
    # each other, so they are asked at the same time instead of one after the other.
    async def read_items(session: AsyncSession):
        return (await session.execute(stmt)).scalars().all()

    async def read_alert_ids(session: AsyncSession):
        return (await session.execute(
            select(AnomalyAlert.id).where(AnomalyAlert.patient_id == patient.id)
        )).scalars().all()

    async def read_report_ids(session: AsyncSession):
        return (await session.execute(
            select(ClinicalReport.id).where(ClinicalReport.patient_id == patient.id)
        )).scalars().all()

    item_rows, alert_id_rows, report_id_rows = await gather_sessions(
        read_items, read_alert_ids, read_report_ids
    )
    items = list(item_rows)

    # Verify availability of referenced clinical records gracefully without duplicating data
    valid_alerts = set(alert_id_rows)
    valid_reports = set(report_id_rows)

    out: list[SavedInsightResponse] = []
    for item in items:
        available = True
        if item.item_type == "observation" and item.ref_id not in valid_alerts:
            available = False
        elif item.item_type == "report" and item.ref_id not in valid_reports:
            available = False
        out.append(
            SavedInsightResponse(
                id=item.id,
                item_type=item.item_type,
                ref_id=item.ref_id,
                title=item.title,
                category=item.category,
                personal_note=item.personal_note,
                is_available=available,
                saved_at=item.saved_at,
                updated_at=item.updated_at,
            )
        )
    return out


@router.post("/saved-insights", response_model=SavedInsightResponse, status_code=status.HTTP_201_CREATED)
async def save_insight_bookmark(
    payload: SavedInsightCreate,
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Saves or updates a bookmark to an observation, pattern, report, article, or question."""
    res = await db.execute(
        select(PatientSavedInsight).where(
            PatientSavedInsight.patient_id == patient.id,
            PatientSavedInsight.item_type == payload.item_type,
            PatientSavedInsight.ref_id == payload.ref_id,
        )
    )
    existing = res.scalar_one_or_none()
    if existing:
        existing.title = payload.title
        if payload.category is not None:
            existing.category = payload.category
        if payload.personal_note is not None:
            existing.personal_note = payload.personal_note
        existing.updated_at = datetime.now(timezone.utc)
        await db.commit()
        await db.refresh(existing)
        return SavedInsightResponse(
            id=existing.id,
            item_type=existing.item_type,
            ref_id=existing.ref_id,
            title=existing.title,
            category=existing.category,
            personal_note=existing.personal_note,
            is_available=True,
            saved_at=existing.saved_at,
            updated_at=existing.updated_at,
        )

    item = PatientSavedInsight(
        patient_id=patient.id,
        item_type=payload.item_type,
        ref_id=payload.ref_id,
        title=payload.title,
        category=payload.category,
        personal_note=payload.personal_note,
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return SavedInsightResponse(
        id=item.id,
        item_type=item.item_type,
        ref_id=item.ref_id,
        title=item.title,
        category=item.category,
        personal_note=item.personal_note,
        is_available=True,
        saved_at=item.saved_at,
        updated_at=item.updated_at,
    )


@router.patch("/saved-insights/{bookmark_id}", response_model=SavedInsightResponse)
async def update_saved_insight_note(
    bookmark_id: str,
    payload: SavedInsightUpdate,
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Updates the personal note on a saved insight owned by the authenticated patient."""
    res = await db.execute(
        select(PatientSavedInsight).where(
            PatientSavedInsight.id == bookmark_id,
            PatientSavedInsight.patient_id == patient.id,
        )
    )
    item = res.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Saved insight not found.")

    item.personal_note = payload.personal_note
    item.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(item)
    return SavedInsightResponse(
        id=item.id,
        item_type=item.item_type,
        ref_id=item.ref_id,
        title=item.title,
        category=item.category,
        personal_note=item.personal_note,
        is_available=True,
        saved_at=item.saved_at,
        updated_at=item.updated_at,
    )


@router.delete("/saved-insights/{bookmark_id}")
async def delete_saved_insight(
    bookmark_id: str,
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Removes a saved insight bookmark owned by the authenticated patient."""
    res = await db.execute(
        select(PatientSavedInsight).where(
            PatientSavedInsight.id == bookmark_id,
            PatientSavedInsight.patient_id == patient.id,
        )
    )
    item = res.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Saved insight not found.")

    await db.delete(item)
    await db.commit()
    return {"success": True, "id": bookmark_id}


@router.get("/reflection", response_model=WeeklyReflectionResponse)
async def get_weekly_reflection(
    days: int = Query(default=7, ge=7, le=30),
    patient: PatientProfile = Depends(get_current_patient),
    db: AsyncSession = Depends(get_db),
):
    """Returns a deterministic weekly/period reflection grounded in the patient's records."""
    return await build_weekly_reflection(patient_id=patient.id, db=db, days=days)
