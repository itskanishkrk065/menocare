import os
import pytest

# Ensure all tests run against an isolated test database
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///./test_menopause.db"

# Start every run from an empty test database. Tables are created from the models by the
# tests themselves, so a file left over from an earlier run would be missing any column
# added to a model since (startup migrations only run in the application).
# Engine switches live in a file; tests use their own so they never touch the developer's.
os.environ["MENOCARE_SWITCHES_FILE"] = "./test_engine_switches.json"

for _stale in ("./test_menopause.db", "./test_menopause.db-journal", "./test_menopause.db-wal", "./test_menopause.db-shm",
               "./test_engine_switches.json"):
    try:
        os.remove(_stale)
    except FileNotFoundError:
        pass


@pytest.fixture(autouse=True)
async def _drain_background_refreshes():
    """Lets each test finish before the next one touches the database.

    Some requests schedule the engine's snapshot refresh to run after the response. A test
    that ends with such a task still running would hold a connection while the next test
    recreates the schema.
    """
    yield
    from backend.app.services.clinical_state_service import wait_for_background_refreshes

    await wait_for_background_refreshes()
