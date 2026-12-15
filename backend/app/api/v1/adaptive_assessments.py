"""API endpoints for Adaptive Questionnaire Engine."""

import inspect
from datetime import date
from typing import Dict, Any, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.core.json_types import decode_json_if_serialized
from backend.app.models import User, PatientProfile, QuestionnaireSession
from backend.app.api.deps import get_current_user, get_current_patient
from backend.app.services.adaptive_questionnaire import (
    AdaptiveQuestionnaireScheduler, CORE_QUESTIONS, ROTATING_QUESTION_BANK
)

router = APIRouter()


class DraftSaveRequest(BaseModel):
    answers: Dict[str, Any]
    additional_notes: Optional[str] = None


class SessionCompleteRequest(BaseModel):
    final_answers: Dict[str, Any]
    time_to_complete_seconds: int = Field(default=60, ge=10, le=3600)
    # Optional session-level free text ("anything else to note?"), persisted with the check-in
    additional_notes: Optional[str] = None


def _extract_session_answers_and_notes(session: QuestionnaireSession) -> tuple[Dict[str, Any], Optional[str]]:
    """Separates persisted draft answers from optional session-level additional_notes."""
    raw_answers = decode_json_if_serialized(session.answers, dict)
    clean_answers = dict(raw_answers) if isinstance(raw_answers, dict) else {}
    saved_notes = clean_answers.pop("_additional_notes", None)
    if saved_notes is None:
        saved_notes = getattr(session, "additional_notes", None)
    return clean_answers, saved_notes


@router.get("/questions/bank")
async def get_question_bank():
    """Returns the complete validated question bank with core and rotating tiers."""
    return {
        "core_count": len(CORE_QUESTIONS),
        "rotating_count": len(ROTATING_QUESTION_BANK),
        "core_questions": CORE_QUESTIONS,
        "rotating_questions": ROTATING_QUESTION_BANK,
    }


@router.get("/session/daily")
async def get_or_create_daily_session(
    target_date: Optional[date] = Query(None),
    patient: PatientProfile = Depends(get_current_patient),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieves or initializes a daily adaptive assessment session."""
    assessment_date = target_date or date.today()
    session, questions = await AdaptiveQuestionnaireScheduler.get_or_create_daily_session(
        db, patient.id, assessment_date
    )
    clean_answers, saved_notes = _extract_session_answers_and_notes(session)
    core_codes = decode_json_if_serialized(session.core_question_codes, list)
    rot_codes = decode_json_if_serialized(session.rotating_question_codes, list)
    adapt_codes = decode_json_if_serialized(session.adaptive_question_codes, list)

    return {
        "session_id": session.id,
        "assessment_date": str(session.assessment_date),
        "status": session.status,
        "core_count": len(core_codes) if isinstance(core_codes, list) else 0,
        "rotating_count": len(rot_codes) if isinstance(rot_codes, list) else 0,
        "adaptive_count": len(adapt_codes) if isinstance(adapt_codes, list) else 0,
        "questions": questions,
        "answers": clean_answers,
        "additional_notes": saved_notes,
        "is_completed": session.status == "completed",
    }


@router.post("/session/{session_id}/draft")
async def save_session_draft(
    session_id: str,
    draft_req: DraftSaveRequest,
    patient: PatientProfile = Depends(get_current_patient),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Saves partial answers (and optional additional_notes) and dynamically recalculates adaptive follow-ups."""
    try:
        save_fn = AdaptiveQuestionnaireScheduler.save_session_draft
        if "additional_notes" in inspect.signature(save_fn).parameters:
            session, questions = await save_fn(
                db,
                session_id,
                patient.id,
                draft_req.answers,
                additional_notes=draft_req.additional_notes,
            )
        else:
            answers_to_save = dict(draft_req.answers)
            if draft_req.additional_notes is not None:
                cleaned_notes = draft_req.additional_notes.strip()
                if cleaned_notes:
                    answers_to_save["_additional_notes"] = cleaned_notes
                else:
                    answers_to_save.pop("_additional_notes", None)
            elif "_additional_notes" not in answers_to_save:
                existing_res = await db.execute(
                    select(QuestionnaireSession).where(
                        QuestionnaireSession.id == session_id,
                        QuestionnaireSession.patient_id == patient.id,
                    )
                )
                existing_sess = existing_res.scalars().first()
                if existing_sess and isinstance(existing_sess.answers, dict) and "_additional_notes" in existing_sess.answers:
                    answers_to_save["_additional_notes"] = existing_sess.answers["_additional_notes"]
            session, questions = await save_fn(
                db, session_id, patient.id, answers_to_save
            )

        clean_answers, saved_notes = _extract_session_answers_and_notes(session)
        return {
            "success": True,
            "session_id": session.id,
            "status": session.status,
            "questions": questions,
            "answers": clean_answers,
            "additional_notes": saved_notes,
        }
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/session/{session_id}/complete")
async def complete_session(
    session_id: str,
    complete_req: SessionCompleteRequest,
    patient: PatientProfile = Depends(get_current_patient),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Validates required completion, updates rotation cycle coverage, and records assessment.

    Also runs the deterministic anomaly engine and returns any newly created alerts
    in ``new_alerts_triggered`` (same contract as POST /assessments/daily).
    """
    try:
        final_answers = dict(complete_req.final_answers)
        embedded_notes = final_answers.pop("_additional_notes", None)
        resolved_notes = complete_req.additional_notes if complete_req.additional_notes is not None else embedded_notes
        result = await AdaptiveQuestionnaireScheduler.complete_session(
            db,
            session_id=session_id,
            patient_id=patient.id,
            final_answers=final_answers,
            time_to_complete_seconds=complete_req.time_to_complete_seconds,
            additional_notes=resolved_notes,
        )
        return result
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(e))


@router.get("/rotation/status")
async def get_rotation_status(
    patient: PatientProfile = Depends(get_current_patient),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieves patient rotation cycle progress and guaranteed coverage metrics."""
    tracker = await AdaptiveQuestionnaireScheduler.get_or_create_tracker(
        db, patient.id, date.today()
    )
    total_bank_size = len(ROTATING_QUESTION_BANK)
    raw_completed = decode_json_if_serialized(tracker.completed_pool_history, list)
    completed_codes = raw_completed if isinstance(raw_completed, list) else []
    raw_recovery = decode_json_if_serialized(tracker.unanswered_recovery_pool, list)
    recovery_codes = raw_recovery if isinstance(raw_recovery, list) else []
    coverage_pct = round((len(completed_codes) / total_bank_size) * 100, 1)

    return {
        "cycle_number": tracker.cycle_number,
        "cycle_start_date": str(tracker.cycle_start_date),
        "total_bank_size": total_bank_size,
        "completed_count": len(completed_codes),
        "coverage_percentage": coverage_pct,
        "completed_codes": completed_codes,
        "unanswered_recovery_count": len(recovery_codes),
    }
