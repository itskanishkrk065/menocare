"""Baseline schema matching existing MenoCare ORM models.

Revision ID: 0001_baseline
Revises: None
Create Date: 2026-12-15
"""
from typing import Sequence, Union

from alembic import op
from backend.app.core.database import Base
import backend.app.models  # noqa: F401

revision: str = "0001_baseline"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind, checkfirst=True)


def downgrade() -> None:
    raise NotImplementedError(
        "Refusing to drop baseline clinical tables automatically."
    )
