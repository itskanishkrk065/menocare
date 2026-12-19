"""Authentication dependencies and permission guards."""

from typing import Optional
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy import inspect
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import joinedload
from backend.app.core.database import get_db
from backend.app.core.security import decode_access_token
from backend.app.models import User, PatientProfile, DoctorProfile

security_scheme = HTTPBearer(auto_error=False)

_NOT_LOADED = object()


def _profile_read_with_user(user: User, name: str):
    """The profile ``get_current_user`` read together with the user, or ``_NOT_LOADED``.

    Reading the attribute of a user that did not come from ``get_current_user`` would start a
    lazy load, which is not allowed here, so the inspection comes first.
    """
    if name in inspect(user).unloaded:
        return _NOT_LOADED
    return getattr(user, name)


async def patient_profile_of(db: AsyncSession, current_user: User) -> Optional[PatientProfile]:
    """The patient profile belonging to ``current_user``, or None when there is none."""
    patient = _profile_read_with_user(current_user, "patient_profile")
    if patient is _NOT_LOADED:
        patient = (
            await db.execute(select(PatientProfile).where(PatientProfile.user_id == current_user.id))
        ).scalars().first()
    return patient


async def doctor_profile_of(db: AsyncSession, current_user: User) -> Optional[DoctorProfile]:
    """The doctor profile belonging to ``current_user``, or None when there is none."""
    doctor = _profile_read_with_user(current_user, "doctor_profile")
    if doctor is _NOT_LOADED:
        doctor = (
            await db.execute(select(DoctorProfile).where(DoctorProfile.user_id == current_user.id))
        ).scalars().first()
    return doctor


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
    token: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
) -> User:
    """Validates JWT bearer token (via header or query parameter) and retrieves active user."""
    raw_token = credentials.credentials if credentials else token
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(raw_token)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication credentials.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token subject.")

    # The patient and doctor profiles are read in the same SELECT as the user (two left joins
    # on unique columns, so still one row): nearly every endpoint needs one of them next, and
    # with a remote database a separate read would cost another round trip. The joins must stay
    # outer: an inner join would drop every user that has no profile of that kind.
    result = await db.execute(
        select(User)
        .where(User.id == user_id)
        .options(
            joinedload(User.patient_profile, innerjoin=False),
            joinedload(User.doctor_profile, innerjoin=False),
        )
    )
    user = result.scalar_one_or_none()

    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User account not found.")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Inactive user account.")

    return user


async def get_current_patient(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PatientProfile:
    """Ensures current user is a patient and retrieves their profile."""
    if current_user.role != "patient":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Patient access required.")

    # Read together with the user by get_current_user, so no second round trip.
    patient = await patient_profile_of(db, current_user)
    if not patient:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Patient profile not initialized.")

    return patient


async def get_current_doctor(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DoctorProfile:
    """Ensures current user is a doctor and retrieves their profile."""
    if current_user.role != "doctor":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Doctor access required.")

    # Read together with the user by get_current_user, so no second round trip.
    doctor = await doctor_profile_of(db, current_user)
    if not doctor:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Doctor profile not initialized.")

    return doctor
