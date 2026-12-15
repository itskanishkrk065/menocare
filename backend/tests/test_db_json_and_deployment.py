"""Isolated tests for phone PostgreSQL guards, SafeJSON compatibility, Alembic, and personalisation."""

import json
import uuid
from datetime import date, datetime, timezone

import pytest
from httpx import AsyncClient, ASGITransport
from sqlalchemy import text

from backend.app.core.database import (
    Base,
    engine,
    prepare_engine_args,
    validate_phone_database_url,
)
from backend.app.core.json_types import SafeJSON, decode_json_if_serialized
from backend.app.main import app


def test_phone_mode_rejects_sqlite_and_non_local_postgres(monkeypatch):
    monkeypatch.setenv("MENOCARE_ENV", "phone")

    # Valid phone URL succeeds
    url, args = prepare_engine_args(
        "postgresql+asyncpg://menocare:localpass@127.0.0.1:5432/menocare?sslmode=disable"
    )
    assert url == "postgresql+asyncpg://menocare:localpass@127.0.0.1:5432/menocare"
    assert args["ssl"] is False

    # SQLite rejected on phone
    with pytest.raises(RuntimeError, match="SQLite fallback is strictly disabled"):
        prepare_engine_args("sqlite+aiosqlite:///./menopause.db")

    # Remote / Neon / wrong DB rejected on phone
    with pytest.raises(RuntimeError, match="127.0.0.1:5432/menocare"):
        validate_phone_database_url("postgresql+asyncpg://user:pw@example.neon.tech:5432/neondb")

    with pytest.raises(RuntimeError, match="127.0.0.1:5432/menocare"):
        validate_phone_database_url("postgresql+asyncpg://menocare:pw@127.0.0.1:5432/otherdb")


def test_safe_json_handles_dicts_lists_null_and_double_encoded_strings():
    assert decode_json_if_serialized(None, dict) is None
    assert decode_json_if_serialized({"version": 1, "theme": "light"}, dict) == {"version": 1, "theme": "light"}
    assert decode_json_if_serialized(["sleep", "mood"], list) == ["sleep", "mood"]

    # Single-encoded JSON string stored by SQLite->Postgres migration
    assert decode_json_if_serialized('{"version": 1, "theme": "dark"}', dict) == {"version": 1, "theme": "dark"}
    assert decode_json_if_serialized('["a", "b"]', list) == ["a", "b"]

    # Double-encoded JSON string
    double_encoded = json.dumps('{"version": 1, "theme": "dark"}')
    assert decode_json_if_serialized(double_encoded, dict) == {"version": 1, "theme": "dark"}

    # Plain string is not corrupted
    assert decode_json_if_serialized("plain text", None) == "plain text"

    # Bind param never double-encodes
    sj = SafeJSON(dict)
    assert sj.process_bind_param('{"a": 1}', None) == {"a": 1}
    assert sj.process_bind_param({"a": 1}, None) == {"a": 1}
    assert sj.process_bind_param(None, None) is None


def test_iso_date_and_datetime_parsing_for_postgres_compatibility():
    d = date.fromisoformat("2026-12-15")
    dt = datetime.fromisoformat("2026-12-15T14:30:00+00:00")
    assert d == date(2026, 12, 15)
    assert dt == datetime(2026, 12, 15, 14, 30, tzinfo=timezone.utc)


@pytest.mark.asyncio
async def test_personalisation_endpoint_recovers_stringified_json_and_health():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    uid = uuid.uuid4().hex[:8]
    email = f"json_guard_{uid}@menocare.com"
    pw = "SecurePass123#"

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        h = await client.get("/health")
        assert h.status_code == 200
        assert h.json()["status"] == "healthy"

        reg = await client.post(
            "/api/v1/auth/register",
            json={
                "email": email,
                "password": pw,
                "full_name": "Json Guard Patient",
                "role": "patient",
                "birth_year": 1979,
                "straw_stage": "early_transition",
            },
        )
        assert reg.status_code == 201, reg.text
        headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

        # Create personalisation row via PUT
        put_res = await client.put(
            "/api/v1/patients/personalisation",
            headers=headers,
            json={
                "health_priorities": ["sleep", "hot_flashes_night_sweats"],
                "appearance_mode": "dark",
                "experience_settings": {"theme": "dark", "compact": True},
            },
        )
        assert put_res.status_code == 200, put_res.text
        pid = put_res.json()["patient_id"]

        # Simulate legacy double-encoded string in DB directly via SQL
        async with engine.begin() as conn:
            await conn.execute(
                text(
                    "UPDATE patient_personalisation_profiles "
                    "SET experience_settings = :exp, health_priorities = :hp "
                    "WHERE patient_id = :pid"
                ),
                {
                    "exp": json.dumps('{"theme": "dark"}'),
                    "hp": json.dumps('["sleep"]'),
                    "pid": pid,
                },
            )

        # GET must decode cleanly without HTTP 500
        get_res = await client.get("/api/v1/patients/personalisation", headers=headers)
        assert get_res.status_code == 200, get_res.text
        body = get_res.json()
        assert body["health_priorities"] == ["sleep"]
        assert isinstance(body["experience_settings"], dict)


def test_alembic_config_works_from_arbitrary_cwd(tmp_path):
    """Verify alembic -c <repo>/alembic.ini works even when invoked outside repo root."""
    import os
    import subprocess
    import sys
    from pathlib import Path
    from backend.app.core.alembic_verify import verify_alembic_config

    repo_root = Path(__file__).resolve().parents[2]
    alembic_ini = repo_root / "alembic.ini"
    verify_alembic_config(alembic_ini, baseline_revision="0001_baseline")

    alembic_bin = Path(sys.executable).parent / "alembic"
    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite+aiosqlite:///{tmp_path / 'cwd_test.db'}"

    proc = subprocess.run(
        [str(alembic_bin), "-c", str(alembic_ini), "heads"],
        cwd=str(tmp_path),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    assert "0001_baseline" in proc.stdout


@pytest.mark.asyncio
async def test_alembic_baseline_verification_stamp_upgrade_and_idempotency(tmp_path):
    """Verify fresh_db, ready_to_stamp, incompatible diff detection, and idempotent upgrades."""
    import os
    import subprocess
    import sys
    from pathlib import Path
    from sqlalchemy.ext.asyncio import create_async_engine
    from backend.app.core.alembic_verify import verify_baseline_compatibility

    repo_root = Path(__file__).resolve().parents[2]
    alembic_ini = repo_root / "alembic.ini"
    alembic_bin = Path(sys.executable).parent / "alembic"

    # 1. Fresh empty DB -> fresh_db -> upgrade head succeeds
    fresh_db = tmp_path / "fresh.db"
    fresh_url = f"sqlite+aiosqlite:///{fresh_db}"
    fresh_engine = create_async_engine(fresh_url)
    try:
        res_fresh = await verify_baseline_compatibility(fresh_engine, alembic_ini)
        assert res_fresh.status == "fresh_db"
    finally:
        await fresh_engine.dispose()

    env = os.environ.copy()
    env["DATABASE_URL"] = fresh_url
    up1 = subprocess.run(
        [str(alembic_bin), "-c", str(alembic_ini), "upgrade", "head"],
        cwd=str(tmp_path),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert up1.returncode == 0, up1.stderr

    # 2. Existing matching schema without alembic_version -> ready_to_stamp + preserves data
    legacy_db = tmp_path / "legacy_matching.db"
    legacy_url = f"sqlite+aiosqlite:///{legacy_db}"
    legacy_engine = create_async_engine(legacy_url)
    try:
        async with legacy_engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
            await conn.execute(
                text(
                    "INSERT INTO users (id, email, hashed_password, full_name, role, is_active, created_at, updated_at) "
                    "VALUES (:id, :email, :pw, :name, :role, 1, '2026-12-15 00:00:00', '2026-12-15 00:00:00')"
                ),
                {
                    "id": str(uuid.uuid4()),
                    "email": "preserve@menocare.com",
                    "pw": "hashed",
                    "name": "Preserved User",
                    "role": "patient",
                },
            )

        res_ready = await verify_baseline_compatibility(legacy_engine, alembic_ini)
        assert res_ready.status == "ready_to_stamp"
        assert res_ready.existing_table_count == res_ready.expected_table_count
    finally:
        await legacy_engine.dispose()

    env["DATABASE_URL"] = legacy_url
    stamp_proc = subprocess.run(
        [str(alembic_bin), "-c", str(alembic_ini), "stamp", "0001_baseline"],
        cwd=str(tmp_path),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert stamp_proc.returncode == 0, stamp_proc.stderr

    # Repeated upgrade head is idempotent and preserves existing row
    for _ in range(2):
        up_repeat = subprocess.run(
            [str(alembic_bin), "-c", str(alembic_ini), "upgrade", "head"],
            cwd=str(tmp_path),
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
        assert up_repeat.returncode == 0, up_repeat.stderr

    check_engine = create_async_engine(legacy_url)
    try:
        res_after = await verify_baseline_compatibility(check_engine, alembic_ini)
        assert res_after.status == "already_stamped"
        assert res_after.current_revisions == ["0001_baseline"]
        async with check_engine.connect() as conn:
            count = (
                await conn.execute(text("SELECT COUNT(*) FROM users WHERE email = 'preserve@menocare.com'"))
            ).scalar_one()
            assert count == 1
    finally:
        await check_engine.dispose()

    # 3. Mismatched schema (missing tables/columns) -> incompatible, refuses stamp
    bad_db = tmp_path / "incompatible.db"
    bad_engine = create_async_engine(f"sqlite+aiosqlite:///{bad_db}")
    try:
        async with bad_engine.begin() as conn:
            await conn.execute(text("CREATE TABLE users (id TEXT PRIMARY KEY)"))
        res_bad = await verify_baseline_compatibility(bad_engine, alembic_ini)
        assert res_bad.status == "incompatible"
        assert len(res_bad.missing_tables) > 0
        assert "users" in res_bad.missing_columns
    finally:
        await bad_engine.dispose()


def test_safe_json_normalizes_dates_decimals_enums_unicode_and_malformed():
    from decimal import Decimal
    from enum import Enum
    from backend.app.core.json_types import normalize_json_value

    class Stage(Enum):
        EARLY = "early_transition"

    payload = {
        "d": date(2026, 12, 15),
        "dt": datetime(2026, 12, 15, 20, 30, tzinfo=timezone.utc),
        "stage": Stage.EARLY,
        "score": Decimal("11.5"),
        "nested": [1, 2.5, True, False, None, {"text": "café ☕ — naïve"}],
        "empty_obj": {},
        "empty_arr": [],
    }
    normalized = normalize_json_value(payload)
    assert normalized == {
        "d": "2026-12-15",
        "dt": "2026-12-15T20:30:00+00:00",
        "stage": "early_transition",
        "score": 11.5,
        "nested": [1, 2.5, True, False, None, {"text": "café ☕ — naïve"}],
        "empty_obj": {},
        "empty_arr": [],
    }

    # Malformed JSON string is safely returned as-is without raising
    assert decode_json_if_serialized("{broken json", dict) == "{broken json"
    assert decode_json_if_serialized("[1, 2,", list) == "[1, 2,"
    # Empty dict/list preserved
    assert decode_json_if_serialized({}, dict) == {}
    assert decode_json_if_serialized([], list) == []

    # Bind param normalizes nested dates/enums/decimals and never double-encodes
    sj = SafeJSON(dict)
    bound = sj.process_bind_param(payload, None)
    assert bound["d"] == "2026-12-15"
    assert bound["stage"] == "early_transition"
    assert sj.process_bind_param(json.dumps({"ok": True}), None) == {"ok": True}


@pytest.mark.asyncio
async def test_daily_checkin_recovers_stringified_json_end_to_end():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    uid = uuid.uuid4().hex[:8]
    email = f"checkin_json_{uid}@menocare.com"
    pw = "SecurePass123#"

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        reg = await client.post(
            "/api/v1/auth/register",
            json={
                "email": email,
                "password": pw,
                "full_name": "Checkin Recovery Patient",
                "role": "patient",
                "birth_year": 1978,
                "straw_stage": "late_transition",
            },
        )
        assert reg.status_code == 201, reg.text
        headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

        # 1. Initialize daily check-in session
        init_res = await client.get(
            "/api/v1/adaptive/session/daily?target_date=2026-12-15",
            headers=headers,
        )
        assert init_res.status_code == 200, init_res.text
        data = init_res.json()
        session_id = data["session_id"]
        assert data["core_count"] == 7
        assert data["rotating_count"] == 6
        assert len(data["questions"]) == 13

        # 2. Simulate double-encoded JSON strings in questionnaire_sessions & rotation tracker
        async with engine.begin() as conn:
            row = (
                await conn.execute(
                    text(
                        "SELECT patient_id, core_question_codes, rotating_question_codes "
                        "FROM questionnaire_sessions WHERE id = :sid"
                    ),
                    {"sid": session_id},
                )
            ).first()
            pid, core_raw, rot_raw = row[0], row[1], row[2]
            core_str = core_raw if isinstance(core_raw, str) else json.dumps(core_raw)
            rot_str = rot_raw if isinstance(rot_raw, str) else json.dumps(rot_raw)
            await conn.execute(
                text(
                    "UPDATE questionnaire_sessions "
                    "SET core_question_codes = :core, rotating_question_codes = :rot, "
                    "adaptive_question_codes = :adapt, answers = :ans "
                    "WHERE id = :sid"
                ),
                {
                    "core": json.dumps(core_str),
                    "rot": json.dumps(rot_str),
                    "adapt": json.dumps("[]"),
                    "ans": json.dumps('{"HOT_FLASHES": 2}'),
                    "sid": session_id,
                },
            )
            await conn.execute(
                text(
                    "UPDATE patient_rotation_trackers "
                    "SET assigned_pool_history = :rot, completed_pool_history = :empty, "
                    "unanswered_recovery_pool = :empty "
                    "WHERE patient_id = :pid"
                ),
                {
                    "rot": json.dumps(rot_str),
                    "empty": json.dumps("[]"),
                    "pid": pid,
                },
            )

        # 3. Reloading daily check-in must recover cleanly with 200 (not 500)
        reload_res = await client.get(
            "/api/v1/adaptive/session/daily?target_date=2026-12-15",
            headers=headers,
        )
        assert reload_res.status_code == 200, reload_res.text
        reloaded = reload_res.json()
        assert reloaded["core_count"] == 7
        assert reloaded["rotating_count"] == 6
        assert len(reloaded["questions"]) == 13
        assert reloaded["answers"]["HOT_FLASHES"] == 2

        # 4. Saving draft & checking rotation status must succeed
        draft_res = await client.post(
            f"/api/v1/adaptive/session/{session_id}/draft",
            headers=headers,
            json={"answers": {"NIGHT_SWEATS": 3}},
        )
        assert draft_res.status_code == 200, draft_res.text
        assert draft_res.json()["answers"]["NIGHT_SWEATS"] == 3

        rot_res = await client.get("/api/v1/adaptive/rotation/status", headers=headers)
        assert rot_res.status_code == 200, rot_res.text


@pytest.mark.asyncio
async def test_global_error_handler_returns_structured_json_with_request_id():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/health")
        assert res.status_code == 200
        assert "x-request-id" in res.headers

        bad_val = await client.post("/api/v1/auth/login", json={})
        assert bad_val.status_code == 422
        body = bad_val.json()
        assert body["success"] is False
        assert body["error"]["code"] == "VALIDATION_ERROR"
        assert "request_id" in body["error"]
