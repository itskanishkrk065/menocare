"""Database engine and async session configuration."""

import logging
import os
import socket
from typing import AsyncGenerator
from urllib.parse import urlparse, urlunparse, parse_qs
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import text
from backend.app.core.config import settings

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    """Base model class with automatic naming conventions."""
    pass


def _is_pg_host_resolvable(db_url: str) -> bool:
    """Returns True if the PostgreSQL hostname resolves via DNS."""
    try:
        parsed = urlparse(db_url)
        host = parsed.hostname
        port = parsed.port or 5432
        if not host:
            return False
        socket.getaddrinfo(host, port)
        return True
    except OSError:
        return False


def is_phone_mode() -> bool:
    return (
        os.getenv("MENOCARE_ENV", "").strip().lower() == "phone"
        or os.getenv("ENVIRONMENT", "").strip().lower() == "phone"
    )


def validate_phone_database_url(raw_url: str) -> None:
    """Strictly verifies that phone mode targets only local Termux PostgreSQL (127.0.0.1:5432/menocare)."""
    parsed = urlparse(raw_url.strip())
    scheme = (parsed.scheme or "").lower()
    if "sqlite" in scheme or not scheme.startswith("postgres"):
        raise RuntimeError(
            "Phone deployment requires PostgreSQL (postgresql+asyncpg://menocare:***@127.0.0.1:5432/menocare). "
            "SQLite fallback is strictly disabled on the phone."
        )
    host = (parsed.hostname or "").strip()
    port = parsed.port or 5432
    db_name = (parsed.path or "").lstrip("/")
    if host != "127.0.0.1" or port != 5432 or db_name != "menocare":
        raise RuntimeError(
            f"Refusing phone startup: DATABASE_URL must target 127.0.0.1:5432/menocare "
            f"(got host={host!r}, port={port}, db={db_name!r})."
        )


def prepare_engine_args(raw_url: str):
    """Normalizes database URL and connection arguments for SQLite, PostgreSQL, and Neon."""
    db_url = raw_url.strip()
    connect_args = {}

    if is_phone_mode():
        validate_phone_database_url(db_url)

    if db_url.startswith("postgres://"):
        db_url = "postgresql+asyncpg://" + db_url[len("postgres://"):]
    elif db_url.startswith("postgresql://"):
        db_url = "postgresql+asyncpg://" + db_url[len("postgresql://"):]

    is_production = bool(
        os.getenv("VERCEL")
        or os.getenv("RENDER")
        or os.getenv("ENVIRONMENT", "").strip().lower() == "production"
    )

    if "asyncpg" in db_url and not _is_pg_host_resolvable(db_url):
        if is_production or is_phone_mode():
            raise RuntimeError(
                "PostgreSQL host could not be resolved in phone/production mode; "
                "refusing to fall back to local SQLite."
            )
        else:
            logger.warning(
                "PostgreSQL host could not be resolved (offline or DNS unavailable); "
                "falling back to local SQLite './menopause.db'."
            )
            db_url = "sqlite+aiosqlite:///./menopause.db"

    if "sqlite" in db_url:
        connect_args["check_same_thread"] = False
    elif "asyncpg" in db_url:
        parsed = urlparse(db_url)
        query_params = parse_qs(parsed.query)
        ssl_modes = [m.strip().lower() for m in query_params.get("sslmode", [])]
        # asyncpg handles SSL via connect_args; strip incompatible query parameters
        db_url = urlunparse(parsed._replace(query=""))
        if "disable" in ssl_modes:
            connect_args["ssl"] = False
        else:
            connect_args["ssl"] = True

    return db_url, connect_args


normalized_url, engine_connect_args = prepare_engine_args(settings.DATABASE_URL)

engine = create_async_engine(
    normalized_url,
    echo=False,
    connect_args=engine_connect_args,
    pool_pre_ping=True,
    # With a remote database a new connection costs hundreds of milliseconds, so the pool is
    # larger than the default and connections are recycled before a pooler drops them.
    pool_size=10,
    max_overflow=20,
    pool_recycle=1800,
)

async_session_maker = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def gather_sessions(*queries):
    """Runs independent read queries at the same time, each on its own connection.

    With a remote database one round trip costs about 200 ms, so five queries run one after the
    other take a second. Run together they take one round trip. Each argument is an async
    function that takes a session and returns a result; results come back in the same order.
    Write nothing through these sessions: callers keep their own session for writes.
    """
    import asyncio

    async def run_one(query):
        async with async_session_maker() as session:
            return await query(session)

    if not queries:
        return []
    return list(await asyncio.gather(*(run_one(query) for query in queries)))


async def keep_pool_warm(interval_seconds: float = 25.0, connections: int = 4) -> None:
    """Keeps a few connections open to the database so no request pays for a cold one.

    The first query on a cold connection to a remote database can take about two seconds
    (TLS, pooler, authentication). This runs forever; start it as a background task.
    """
    import asyncio

    while True:
        try:
            await asyncio.gather(*(
                (lambda: _touch())() for _ in range(connections)
            ))
        except Exception:  # noqa: BLE001 - a failed warm-up is logged and tried again later
            logging.getLogger("menocare.database").debug("Pool warm-up failed", exc_info=True)
        await asyncio.sleep(interval_seconds)


async def _touch() -> None:
    async with async_session_maker() as session:
        await session.execute(text("SELECT 1"))


async def ensure_schema_migrations(conn) -> None:
    """Safely applies additive column migrations for existing SQLite/Postgres databases."""
    is_pg = conn.dialect.name == "postgresql"
    statements = (
        "ALTER TABLE patient_personalisation_profiles ADD COLUMN hidden_secondary_sections JSON DEFAULT '[]'",
        "ALTER TABLE patient_personalisation_profiles ADD COLUMN weekly_reflections_enabled BOOLEAN DEFAULT true",
        "ALTER TABLE patient_personalisation_profiles ADD COLUMN reminder_appointments_enabled BOOLEAN DEFAULT true",
        "ALTER TABLE patient_personalisation_profiles ADD COLUMN reminder_medication_time VARCHAR(8)",
        "ALTER TABLE patient_personalisation_profiles ADD COLUMN reminder_checkin_enabled BOOLEAN DEFAULT false",
        "ALTER TABLE patient_personalisation_profiles ADD COLUMN medication_personal_notes TEXT",
        "ALTER TABLE patient_personalisation_profiles ADD COLUMN appearance_mode VARCHAR(16) DEFAULT 'light'",
        "ALTER TABLE patient_personalisation_profiles ADD COLUMN accent_palette VARCHAR(16) DEFAULT 'sage'",
        "ALTER TABLE patient_personalisation_profiles ADD COLUMN text_scale VARCHAR(16) DEFAULT 'standard'",
        "ALTER TABLE patient_personalisation_profiles ADD COLUMN display_density VARCHAR(16) DEFAULT 'comfortable'",
        "ALTER TABLE patient_personalisation_profiles ADD COLUMN motion_preference VARCHAR(16) DEFAULT 'standard'",
        "ALTER TABLE patient_personalisation_profiles ADD COLUMN dashboard_layout JSON",
        "ALTER TABLE patient_personalisation_profiles ADD COLUMN experience_settings JSON",
        "ALTER TABLE anomaly_alerts ADD COLUMN resolved_at TIMESTAMP",
        "ALTER TABLE anomaly_alerts ADD COLUMN resolution_reason TEXT",
    )
    if is_pg:
        statements = tuple(
            s.replace("ADD COLUMN ", "ADD COLUMN IF NOT EXISTS ") for s in statements
        )
    for col_sql in statements:
        try:
            async with conn.begin_nested():
                await conn.execute(text(col_sql))
        except Exception:
            pass


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Dependency that yields an async database session."""
    async with async_session_maker() as session:
        try:
            yield session
        finally:
            await session.close()
