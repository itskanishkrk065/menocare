"""Direct clinical messaging between patients and attending physicians."""

import os
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Form
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from sqlalchemy.orm import selectinload
from pydantic import BaseModel

from backend.app.core.config import settings
from backend.app.core.database import gather_sessions, get_db
from backend.app.models import (
    User,
    PatientProfile,
    DoctorProfile,
    PatientDoctorAccess,
    PatientDoctorMessage,
    MessageAttachment,
    DoctorConversationState,
)
from backend.app.api.deps import get_current_user, patient_profile_of, doctor_profile_of
from backend.app.api.v1.panel_reads import (
    active_links,
    alerts_of,
    linked_patients_with_users,
)

router = APIRouter()

UPLOAD_DIR = Path(settings.UPLOAD_DIR) / "messages"
MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024  # 10 MB
ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg", ".webp", ".txt", ".csv", ".doc", ".docx"}


class MessageCreate(BaseModel):
    message_text: str
    patient_id: Optional[str] = None  # Required if sender is doctor


class MarkReadPayload(BaseModel):
    patient_id: Optional[str] = None


class ThreadStateUpdate(BaseModel):
    is_pinned: Optional[bool] = None
    is_archived: Optional[bool] = None
    is_muted: Optional[bool] = None
    marked_unread: Optional[bool] = None


def _serialize_message(m: PatientDoctorMessage) -> dict:
    atts = getattr(m, "attachments", None) or []
    return {
        "id": m.id,
        "sender_role": m.sender_role,
        "message_text": m.message_text,
        "is_read": m.is_read,
        "created_at": m.created_at.isoformat(),
        "attachments": [
            {
                "id": a.id,
                "file_name": a.file_name,
                "content_type": a.content_type,
                "file_size": a.file_size,
                "url": f"/api/v1/messages/attachments/{a.id}",
            }
            for a in atts
        ],
    }


async def _verify_doctor_patient_link(
    db: AsyncSession, doctor_id: str, patient_id: str
) -> PatientDoctorAccess:
    link_res = await db.execute(
        select(PatientDoctorAccess).where(
            PatientDoctorAccess.doctor_id == doctor_id,
            PatientDoctorAccess.patient_id == patient_id,
            PatientDoctorAccess.status == "active",
        )
    )
    link = link_res.scalars().first()
    if not link:
        raise HTTPException(
            status_code=403,
            detail="Active patient-clinician link required for clinical messaging.",
        )
    return link


@router.get("/")
async def get_messages(
    patient_id: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieves conversation thread between patient and attending doctor."""
    target_patient_id: Optional[str] = None
    target_doctor_id: Optional[str] = None

    if current_user.role == "patient":
        # The profile was read together with the user; the thread's doctor link and messages follow on the same session.
        patient = await patient_profile_of(db, current_user)
        if not patient:
            raise HTTPException(status_code=404, detail="Patient profile not found.")
        target_patient_id = patient.id

        link_res = await db.execute(
            select(PatientDoctorAccess).where(
                PatientDoctorAccess.patient_id == patient.id,
                PatientDoctorAccess.status == "active",
            )
        )
        link = link_res.scalars().first()
        if not link:
            return []
        target_doctor_id = link.doctor_id

    elif current_user.role == "doctor":
        # The profile was read together with the user; the link check and messages follow on the same session.
        doctor = await doctor_profile_of(db, current_user)
        if not doctor:
            raise HTTPException(status_code=404, detail="Doctor profile not found.")
        if not patient_id:
            return []
        await _verify_doctor_patient_link(db, doctor.id, patient_id)
        target_doctor_id = doctor.id
        target_patient_id = patient_id
    else:
        raise HTTPException(status_code=403, detail="Unauthorized role.")

    if not target_patient_id or not target_doctor_id:
        return []

    msgs_res = await db.execute(
        select(PatientDoctorMessage)
        .where(
            PatientDoctorMessage.patient_id == target_patient_id,
            PatientDoctorMessage.doctor_id == target_doctor_id,
        )
        .options(selectinload(PatientDoctorMessage.attachments))
        .order_by(PatientDoctorMessage.created_at.asc())
    )
    messages = msgs_res.scalars().all()
    return [_serialize_message(m) for m in messages]


@router.post("/")
async def send_message(
    payload: MessageCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Sends a clinical message in the patient-doctor conversation thread."""
    if not payload.message_text.strip():
        raise HTTPException(status_code=400, detail="Message text cannot be empty.")

    target_patient_id: Optional[str] = None
    target_doctor_id: Optional[str] = None
    sender_role = current_user.role

    if current_user.role == "patient":
        p_res = await db.execute(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
        patient = p_res.scalars().first()
        if not patient:
            raise HTTPException(status_code=404, detail="Patient profile not found.")
        target_patient_id = patient.id

        link_res = await db.execute(
            select(PatientDoctorAccess).where(
                PatientDoctorAccess.patient_id == patient.id,
                PatientDoctorAccess.status == "active",
            )
        )
        link = link_res.scalars().first()
        if not link:
            raise HTTPException(
                status_code=400,
                detail="You must pair with your doctor via their practice code before sending messages.",
            )
        target_doctor_id = link.doctor_id

    elif current_user.role == "doctor":
        d_res = await db.execute(select(DoctorProfile).where(DoctorProfile.user_id == current_user.id))
        doctor = d_res.scalars().first()
        if not doctor:
            raise HTTPException(status_code=404, detail="Doctor profile not found.")
        target_doctor_id = doctor.id
        if not payload.patient_id:
            raise HTTPException(status_code=400, detail="patient_id is required when physician sends message.")
        await _verify_doctor_patient_link(db, doctor.id, payload.patient_id)
        target_patient_id = payload.patient_id
    else:
        raise HTTPException(status_code=403, detail="Unauthorized role.")

    msg = PatientDoctorMessage(
        patient_id=target_patient_id,
        doctor_id=target_doctor_id,
        sender_role=sender_role,
        message_text=payload.message_text.strip(),
        is_read=False,
    )
    db.add(msg)
    await db.commit()

    res = await db.execute(
        select(PatientDoctorMessage)
        .where(PatientDoctorMessage.id == msg.id)
        .options(selectinload(PatientDoctorMessage.attachments))
    )
    full_msg = res.scalar_one()
    return _serialize_message(full_msg)


@router.get("/threads")
async def list_doctor_threads(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Returns inbox conversation summaries for all linked patients of the current doctor."""
    if current_user.role != "doctor":
        raise HTTPException(status_code=403, detail="Only physicians can list clinical inbox threads.")

    # The profile was read together with the user; the links, messages and states follow on the same session.
    doctor = await doctor_profile_of(db, current_user)
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor profile not found.")

    # The links (followed by the alerts of their patients on the same connection), the patients
    # behind them (each with its user, in one SELECT), the doctor's messages (with their
    # attachments) and the conversation states do not depend on each other, so they are asked at
    # the same time instead of one after the other. The alerts are selected by the links'
    # patient ids, which is the statement the alerts relationship was loaded with.
    async def read_links_and_alerts(session: AsyncSession):
        links = await active_links(session, doctor.id)
        return links, await alerts_of(session, list(dict.fromkeys(link.patient_id for link in links)))

    async def read_messages(session: AsyncSession):
        return (await session.execute(
            select(PatientDoctorMessage)
            .where(PatientDoctorMessage.doctor_id == doctor.id)
            .options(selectinload(PatientDoctorMessage.attachments))
            .order_by(PatientDoctorMessage.created_at.desc())
        )).scalars().all()

    async def read_states(session: AsyncSession):
        return (await session.execute(
            select(DoctorConversationState).where(DoctorConversationState.doctor_id == doctor.id)
        )).scalars().all()

    (links, alerts_by_patient), patients, all_msgs, states = await gather_sessions(
        read_links_and_alerts,
        lambda session: linked_patients_with_users(session, doctor.id),
        read_messages,
        read_states,
    )
    state_map = {s.patient_id: s for s in states}

    last_msg_by_patient = {}
    unread_by_patient = {}
    for m in all_msgs:
        if m.patient_id not in last_msg_by_patient:
            last_msg_by_patient[m.patient_id] = m
        if m.sender_role == "patient" and not m.is_read:
            unread_by_patient[m.patient_id] = unread_by_patient.get(m.patient_id, 0) + 1

    threads = []
    for link in links:
        patient = patients.get(link.patient_id)
        if patient is None or patient.user is None:
            continue
        pid = patient.id
        last_m = last_msg_by_patient.get(pid)
        st = state_map.get(pid)
        unack_alerts = [a for a in alerts_by_patient.get(pid, []) if not a.is_acknowledged_by_doctor]
        has_priority = any(
            str(a.severity_level or "").lower() in ("urgent", "emergency", "high")
            for a in unack_alerts
        )
        unread_count = unread_by_patient.get(pid, 0)
        marked_unread = bool(st.marked_unread) if st else False

        threads.append({
            "patient_id": pid,
            "full_name": patient.user.full_name,
            "age": (date.today().year - patient.birth_year) if patient.birth_year else None,
            "straw_stage": patient.straw_stage.replace("_", " ").title() if patient.straw_stage else "Unspecified",
            "has_priority": has_priority,
            "unacknowledged_alerts_count": len(unack_alerts),
            "unread_count": unread_count,
            "marked_unread": marked_unread,
            "is_pinned": bool(st.is_pinned) if st else False,
            "is_archived": bool(st.is_archived) if st else False,
            "is_muted": bool(st.is_muted) if st else False,
            "last_message": _serialize_message(last_m) if last_m else None,
        })

    def _sort_key(t: dict):
        pinned_rank = 0 if t["is_pinned"] else 1
        ts = t["last_message"]["created_at"] if t["last_message"] else ""
        has_msg_rank = 0 if ts else 1
        return (pinned_rank, has_msg_rank, ts)

    threads.sort(key=lambda t: (0 if t["is_pinned"] else 1, 0 if t["last_message"] else 1))
    # Sort within groups by latest timestamp descending, then name ascending
    threads.sort(
        key=lambda t: (
            0 if t["is_pinned"] else 1,
            -(datetime.fromisoformat(t["last_message"]["created_at"]).timestamp()) if t["last_message"] else 0,
            (t["full_name"] or "").lower(),
        )
    )
    return threads


@router.post("/read")
async def mark_thread_read(
    payload: Optional[MarkReadPayload] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Marks incoming messages in a clinical thread as read for either doctor or patient."""
    if current_user.role == "patient":
        p_res = await db.execute(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
        patient = p_res.scalar_one_or_none()
        if not patient:
            raise HTTPException(status_code=404, detail="Patient profile not found.")
        await db.execute(
            update(PatientDoctorMessage)
            .where(
                PatientDoctorMessage.patient_id == patient.id,
                PatientDoctorMessage.sender_role == "doctor",
                PatientDoctorMessage.is_read == False,
            )
            .values(is_read=True)
        )
        await db.commit()
        return {"status": "ok", "patient_id": patient.id}

    if current_user.role != "doctor":
        raise HTTPException(status_code=403, detail="Unauthorized role.")
    if not payload or not payload.patient_id:
        raise HTTPException(status_code=422, detail="patient_id is required for physicians.")

    d_res = await db.execute(select(DoctorProfile).where(DoctorProfile.user_id == current_user.id))
    doctor = d_res.scalar_one_or_none()
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor profile not found.")

    await _verify_doctor_patient_link(db, doctor.id, payload.patient_id)

    await db.execute(
        update(PatientDoctorMessage)
        .where(
            PatientDoctorMessage.doctor_id == doctor.id,
            PatientDoctorMessage.patient_id == payload.patient_id,
            PatientDoctorMessage.sender_role == "patient",
            PatientDoctorMessage.is_read == False,
        )
        .values(is_read=True)
    )

    st_res = await db.execute(
        select(DoctorConversationState).where(
            DoctorConversationState.doctor_id == doctor.id,
            DoctorConversationState.patient_id == payload.patient_id,
        )
    )
    st = st_res.scalar_one_or_none()
    if st and st.marked_unread:
        st.marked_unread = False

    await db.commit()
    return {"status": "ok", "patient_id": payload.patient_id}


@router.patch("/threads/{patient_id}")
async def update_thread_state(
    patient_id: str,
    payload: ThreadStateUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Updates pin, archive, mute, or manual unread state for a patient conversation."""
    if current_user.role != "doctor":
        raise HTTPException(status_code=403, detail="Only physicians can update conversation settings.")

    d_res = await db.execute(select(DoctorProfile).where(DoctorProfile.user_id == current_user.id))
    doctor = d_res.scalar_one_or_none()
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor profile not found.")

    await _verify_doctor_patient_link(db, doctor.id, patient_id)

    st_res = await db.execute(
        select(DoctorConversationState).where(
            DoctorConversationState.doctor_id == doctor.id,
            DoctorConversationState.patient_id == patient_id,
        )
    )
    st = st_res.scalar_one_or_none()
    if not st:
        st = DoctorConversationState(doctor_id=doctor.id, patient_id=patient_id)
        db.add(st)

    if payload.is_pinned is not None:
        st.is_pinned = payload.is_pinned
    if payload.is_archived is not None:
        st.is_archived = payload.is_archived
    if payload.is_muted is not None:
        st.is_muted = payload.is_muted
    if payload.marked_unread is not None:
        st.marked_unread = payload.marked_unread

    await db.commit()
    await db.refresh(st)
    return {
        "patient_id": patient_id,
        "is_pinned": st.is_pinned,
        "is_archived": st.is_archived,
        "is_muted": st.is_muted,
        "marked_unread": st.marked_unread,
    }


@router.post("/upload")
async def send_message_with_attachment(
    patient_id: Optional[str] = Form(None),
    message_text: str = Form(""),
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Sends a clinical message with an image or document attachment (doctor or linked patient)."""
    resolved_patient_id: str
    resolved_doctor_id: str
    sender_role: str

    if current_user.role == "doctor":
        if not patient_id:
            raise HTTPException(status_code=422, detail="patient_id is required when uploading as a physician.")
        d_res = await db.execute(select(DoctorProfile).where(DoctorProfile.user_id == current_user.id))
        doctor = d_res.scalar_one_or_none()
        if not doctor:
            raise HTTPException(status_code=404, detail="Doctor profile not found.")
        await _verify_doctor_patient_link(db, doctor.id, patient_id)
        resolved_patient_id = patient_id
        resolved_doctor_id = doctor.id
        sender_role = "doctor"
    elif current_user.role == "patient":
        p_res = await db.execute(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
        patient = p_res.scalar_one_or_none()
        if not patient:
            raise HTTPException(status_code=404, detail="Patient profile not found.")
        link_res = await db.execute(
            select(PatientDoctorAccess).where(
                PatientDoctorAccess.patient_id == patient.id,
                PatientDoctorAccess.status == "active",
            )
        )
        link = link_res.scalars().first()
        if not link:
            raise HTTPException(
                status_code=400,
                detail="Please link with your attending clinician before sending attachments.",
            )
        resolved_patient_id = patient.id
        resolved_doctor_id = link.doctor_id
        sender_role = "patient"
    else:
        raise HTTPException(status_code=403, detail="Unauthorized role for attachments.")

    orig_name = Path(file.filename or "attachment").name
    ext = Path(orig_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Allowed: PDF, PNG, JPG, WEBP, TXT, CSV, DOC, DOCX.",
        )

    content = await file.read()
    if len(content) > MAX_ATTACHMENT_BYTES:
        raise HTTPException(status_code=400, detail="Attachment exceeds 10 MB limit.")

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    safe_name = f"{uuid.uuid4().hex}_{orig_name}"
    dest_path = UPLOAD_DIR / safe_name
    dest_path.write_bytes(content)

    body_text = message_text.strip() or f"Shared attachment: {orig_name}"
    msg = PatientDoctorMessage(
        patient_id=resolved_patient_id,
        doctor_id=resolved_doctor_id,
        sender_role=sender_role,
        message_text=body_text,
        is_read=False,
    )
    db.add(msg)
    await db.flush()

    att = MessageAttachment(
        message_id=msg.id,
        file_name=orig_name,
        content_type=file.content_type or "application/octet-stream",
        file_size=len(content),
        file_path=str(dest_path),
    )
    db.add(att)
    await db.commit()

    res = await db.execute(
        select(PatientDoctorMessage)
        .where(PatientDoctorMessage.id == msg.id)
        .options(selectinload(PatientDoctorMessage.attachments))
    )
    full_msg = res.scalar_one()
    return _serialize_message(full_msg)


@router.get("/attachments/{attachment_id}")
async def download_attachment(
    attachment_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Serves a message attachment after verifying sender/recipient authorization."""
    res = await db.execute(
        select(MessageAttachment)
        .where(MessageAttachment.id == attachment_id)
        .options(selectinload(MessageAttachment.message))
    )
    att = res.scalar_one_or_none()
    if not att or not att.message:
        raise HTTPException(status_code=404, detail="Attachment not found.")

    msg = att.message
    authorized = False
    if current_user.role == "doctor":
        d_res = await db.execute(select(DoctorProfile).where(DoctorProfile.user_id == current_user.id))
        doc = d_res.scalars().first()
        if not doc or doc.id != msg.doctor_id:
            raise HTTPException(status_code=403, detail="You are not authorized to access this attachment.")
        await _verify_doctor_patient_link(db, doc.id, msg.patient_id)
        authorized = True
    elif current_user.role == "patient":
        p_res = await db.execute(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
        pat = p_res.scalars().first()
        authorized = bool(pat and pat.id == msg.patient_id)

    if not authorized:
        raise HTTPException(status_code=403, detail="You are not authorized to access this attachment.")

    file_path = Path(att.file_path)
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Attachment file no longer exists on disk.")

    return FileResponse(
        path=str(file_path),
        media_type=att.content_type,
        filename=att.file_name,
    )
