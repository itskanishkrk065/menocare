"""Alembic configuration and baseline schema compatibility verification."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import inspect
from sqlalchemy.ext.asyncio import AsyncEngine

import backend.app.models  # noqa: F401 - ensure all ORM models are registered
from backend.app.core.database import Base

BaselineStatus = Literal["already_stamped", "fresh_db", "ready_to_stamp", "incompatible"]


@dataclass
class BaselineVerificationResult:
    status: BaselineStatus
    expected_table_count: int
    existing_table_count: int
    missing_tables: list[str] = field(default_factory=list)
    missing_columns: dict[str, list[str]] = field(default_factory=dict)
    missing_indexes: dict[str, list[str]] = field(default_factory=dict)
    current_revisions: list[str] = field(default_factory=list)
    message: str = ""


def verify_alembic_config(alembic_ini_path: Path, baseline_revision: str = "0001_baseline") -> None:
    """Verify alembic.ini, script_location, and baseline revision discovery."""
    if not alembic_ini_path.is_file():
        raise RuntimeError(f"Alembic config not found at {alembic_ini_path}")

    cfg = Config(str(alembic_ini_path))
    script_loc = cfg.get_main_option("script_location")
    if not script_loc:
        raise RuntimeError(f"No 'script_location' key found in {alembic_ini_path}")

    script_dir = Path(script_loc)
    if not script_dir.is_dir():
        raise RuntimeError(f"Alembic script_location directory does not exist: {script_dir}")

    env_py = script_dir / "env.py"
    if not env_py.is_file():
        raise RuntimeError(f"Alembic env.py not found at {env_py}")

    script = ScriptDirectory.from_config(cfg)
    rev = script.get_revision(baseline_revision)
    if rev is None:
        raise RuntimeError(f"Baseline revision '{baseline_revision}' not found in {script_dir}")


def _inspect_sync_schema(sync_conn) -> BaselineVerificationResult:
    inspector = inspect(sync_conn)
    actual_tables = set(inspector.get_table_names())
    expected_tables = Base.metadata.tables

    if "alembic_version" in actual_tables:
        rows = sync_conn.exec_driver_sql("SELECT version_num FROM alembic_version").fetchall()
        revs = [r[0] for r in rows]
        return BaselineVerificationResult(
            status="already_stamped",
            expected_table_count=len(expected_tables),
            existing_table_count=len(actual_tables & set(expected_tables.keys())),
            current_revisions=revs,
            message=f"alembic_version already present (revisions={revs or ['<empty>']})",
        )

    matched_tables = actual_tables & set(expected_tables.keys())
    if not matched_tables:
        return BaselineVerificationResult(
            status="fresh_db",
            expected_table_count=len(expected_tables),
            existing_table_count=0,
            message="No existing MenoCare tables found; fresh Alembic upgrade head is safe.",
        )

    missing_tables: list[str] = []
    missing_columns: dict[str, list[str]] = {}
    missing_indexes: dict[str, list[str]] = {}

    for table_name, table in sorted(expected_tables.items()):
        if table_name not in actual_tables:
            missing_tables.append(table_name)
            continue

        actual_cols = {col["name"] for col in inspector.get_columns(table_name)}
        expected_cols = [col.name for col in table.columns]
        absent_cols = [c for c in expected_cols if c not in actual_cols]
        if absent_cols:
            missing_columns[table_name] = absent_cols

        actual_idx_names = {idx["name"] for idx in inspector.get_indexes(table_name) if idx.get("name")}
        expected_idx_names = [idx.name for idx in table.indexes if idx.name]
        absent_idxs = [name for name in expected_idx_names if name not in actual_idx_names]
        if absent_idxs:
            missing_indexes[table_name] = absent_idxs

    if missing_tables or missing_columns:
        parts: list[str] = []
        if missing_tables:
            parts.append(f"missing tables: {', '.join(missing_tables)}")
        if missing_columns:
            col_desc = "; ".join(f"{t}({', '.join(cols)})" for t, cols in missing_columns.items())
            parts.append(f"missing columns: {col_desc}")
        return BaselineVerificationResult(
            status="incompatible",
            expected_table_count=len(expected_tables),
            existing_table_count=len(matched_tables),
            missing_tables=missing_tables,
            missing_columns=missing_columns,
            missing_indexes=missing_indexes,
            message="Existing schema does not match 0001_baseline: " + " | ".join(parts),
        )

    idx_note = ""
    if missing_indexes:
        idx_note = f" (note: {sum(len(v) for v in missing_indexes.values())} non-blocking index name differences)"
    return BaselineVerificationResult(
        status="ready_to_stamp",
        expected_table_count=len(expected_tables),
        existing_table_count=len(matched_tables),
        missing_indexes=missing_indexes,
        message=(
            f"Verified {len(matched_tables)}/{len(expected_tables)} baseline tables and all columns "
            f"without alembic_version; safe to stamp 0001_baseline.{idx_note}"
        ),
    )


async def verify_baseline_compatibility(
    engine: AsyncEngine,
    alembic_ini_path: Path,
    baseline_revision: str = "0001_baseline",
) -> BaselineVerificationResult:
    """Verify Alembic config/revisions and compare live DB schema against Base.metadata."""
    verify_alembic_config(alembic_ini_path, baseline_revision=baseline_revision)
    async with engine.connect() as conn:
        return await conn.run_sync(_inspect_sync_schema)


def _cli() -> int:
    import argparse
    from backend.app.core.database import engine

    parser = argparse.ArgumentParser(description="Verify Alembic config and baseline schema compatibility.")
    parser.add_argument("--config", required=True, help="Path to alembic.ini")
    parser.add_argument("--baseline", default="0001_baseline", help="Expected baseline revision ID")
    args = parser.parse_args()

    async def _run() -> BaselineVerificationResult:
        try:
            return await verify_baseline_compatibility(
                engine=engine,
                alembic_ini_path=Path(args.config).resolve(),
                baseline_revision=args.baseline,
            )
        finally:
            await engine.dispose()

    result = asyncio.run(_run())
    print(f"STATUS={result.status}")
    print(f"DETAIL={result.message}")
    if result.status == "incompatible":
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(_cli())
