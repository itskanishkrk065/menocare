#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

PRE_START=false
if [ "${1:-}" = "--pre-start" ]; then
  PRE_START=true
fi

# 1. Validate phone environment & DATABASE_URL
"$ROOT_DIR/scripts/check-phone-env.sh"

# 2. Verify frontend build exists
if [ ! -f "$ROOT_DIR/frontend/dist/index.html" ]; then
  echo "ERROR: Frontend build missing at frontend/dist/index.html" >&2
  exit 1
fi
echo "OK: Frontend build present at frontend/dist/index.html"

# 3. Verify PostgreSQL connectivity and exact database/driver via Python asyncpg
set -a
# shellcheck disable=SC1090
source "${MENOCARE_ENV_FILE:-$ROOT_DIR/.env.phone}"
set +a
export MENOCARE_ENV="phone"
export ENVIRONMENT="phone"

"$ROOT_DIR/.venv/bin/python" - <<'PY'
import asyncio
from sqlalchemy import text
from backend.app.core.database import engine, normalized_url

if not normalized_url.startswith("postgresql+asyncpg://"):
    raise SystemExit(f"ERROR: Expected postgresql+asyncpg driver, got {normalized_url}")

async def check():
    async with engine.connect() as conn:
        db_name = (await conn.execute(text("SELECT current_database()"))).scalar_one()
        if db_name != "menocare":
            raise SystemExit(f"ERROR: Connected to unexpected database '{db_name}' (expected 'menocare')")
    await engine.dispose()
    print("OK: PostgreSQL connected (database=menocare, driver=postgresql+asyncpg)")

asyncio.run(check())
PY

# 4. Verify FastAPI /health endpoint when server is expected to be running
if [ "$PRE_START" = false ]; then
  HEALTH_JSON="$(curl -fsS http://127.0.0.1:8000/health)" || {
    echo "ERROR: FastAPI /health check failed on http://127.0.0.1:8000/health" >&2
    exit 1
  }
  echo "OK: FastAPI /health responded: $HEALTH_JSON"
fi
