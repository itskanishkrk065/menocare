"""Database engine and async session configuration."""

import logging
import time
import os
import socket
import asyncio
from typing import AsyncGenerator, Optional
from urllib.parse import urlparse, urlunparse, parse_qs
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import event, text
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
    # With a remote database a new connection costs hundreds of milliseconds, so the pool is
    # larger than the default and the tasks below keep the connections alive and checked.
    #
    # The pool's own connection check is off on purpose. It runs before every single use and
    # costs three round trips (about 140 ms) on a remote database, which every request paid.
    # Connections are instead checked when they have been sitting idle (``ensure_pool_fresh``),
    # which is the only time one can have been dropped.
    pool_pre_ping=False,
    pool_size=10,
    max_overflow=20,
)

async_session_maker = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def gather_sessions(*queries):
    """Runs independent read queries at the same time, each on its own connection.

    With a remote database one round trip costs about 50 ms, so six queries run one after the
    other take over 700 ms. Run together they take about 55 ms. Each argument is an async
    function that takes a session and returns a result; results come back in the same order.

    These sessions only read. Each runs on a connection that does not open a transaction, which
    saves the two round trips a transaction costs. Write nothing through them: callers keep
    their own session for writes.
    """
    import asyncio

    async def run_one(query):
        async with engine.connect() as connection:
            await connection.execution_options(isolation_level="AUTOCOMMIT")
            async with AsyncSession(bind=connection) as session:
                return await query(session)

    if not queries:
        return []
    await ensure_pool_fresh()
    return list(await asyncio.gather(*(run_one(query) for query in queries)))


# -------------------------------------------------------------------------------------------
# Connection health: checked after idle, not before every use
# -------------------------------------------------------------------------------------------

POOL_IDLE_CHECK_SECONDS = 30.0

# The wall clock, not the monotonic one: on some systems the monotonic clock stands still
# while the machine sleeps, and a sleep is exactly when connections get dropped.
_last_activity = time.time()
_pool_checked_at = time.time()
_pool_check_task: Optional["asyncio.Task[None]"] = None


def mark_activity() -> None:
    """Called whenever a request needs the database; the warm-up only runs while the app is in use."""
    global _last_activity
    _last_activity = time.time()


def _note_disconnect(context) -> None:
    """A connection found dead while in use: make the next request check all the others."""
    if getattr(context, "is_disconnect", False):
        global _pool_checked_at
        _pool_checked_at = 0.0


event.listen(engine.sync_engine, "handle_error", _note_disconnect)


async def _check_one_pooled_connection() -> None:
    """Borrows one idle connection and asks it something.

    A connection that was dropped while idle fails here, where nobody is waiting on it, and is
    thrown away. The next request that needs a connection gets a fresh one instead of that one.
    """
    connection = await engine.connect()
    try:
        await connection.execute(text("SELECT 1"))
    except Exception:  # noqa: BLE001 - any failure means the connection is not usable
        await connection.invalidate()
        logging.getLogger("menocare.database").debug("Dropped an unusable database connection", exc_info=True)
    finally:
        await connection.close()


async def _touch_pool() -> None:
    pool = engine.pool
    idle = max(0, pool.size() - pool.checkedout())
    if idle:
        await asyncio.gather(*(_check_one_pooled_connection() for _ in range(idle)), return_exceptions=True)


async def ensure_pool_fresh(*, force: bool = False) -> None:
    """Checks the pooled connections if they have been idle for a while.

    The first request after a quiet period, and the keep-warm task while the app is in use,
    make every idle connection prove it is alive. Requests that arrive during normal activity
    pay nothing: a connection can only have been dropped while nobody was using it.
    """
    global _pool_checked_at, _pool_check_task
    if engine.dialect.name != "postgresql":
        return  # a local SQLite file has no connections to drop
    now = time.time()
    if not force and now - _pool_checked_at < POOL_IDLE_CHECK_SECONDS:
        return
    if _pool_check_task is None or _pool_check_task.done():
        _pool_check_task = asyncio.get_running_loop().create_task(_touch_pool())
    await asyncio.shield(_pool_check_task)
    _pool_checked_at = time.time()


async def keep_pool_warm(interval_seconds: float = 25.0) -> None:
    """Keeps connections open to the database while the app is in use, so no request pays for a cold one.

    The first query on a cold connection to a remote database can take about two seconds (TLS,
    pooler, authentication). This runs forever; start it as a background task. It stops touching
    the database after ten minutes without a request, so a database that sleeps when idle can.
    """
    import asyncio

    while True:
        await asyncio.sleep(interval_seconds)
        if time.time() - _last_activity > ACTIVE_WINDOW_SECONDS:
            continue
        try:
            await ensure_pool_fresh(force=True)
        except Exception:  # noqa: BLE001 - a failed warm-up is logged and tried again later
            logging.getLogger("menocare.database").debug("Pool warm-up failed", exc_info=True)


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
    mark_activity()
    await ensure_pool_fresh()
    async with async_session_maker() as session:
        try:
            yield session
        finally:
            await session.close()
