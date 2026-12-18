#!/usr/bin/env bash
set -euo pipefail

EXPECTED_BRANCH="uiux-pro-max-experiment"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

step() {
  echo ""
  echo "==> [$1] $2"
}

fail() {
  echo "DEPLOYMENT ABORTED at [$1]: $2" >&2
  exit 1
}

# 1. Verify project directory
step "1/19" "Verifying MenoCare project directory"
if [ ! -f "$ROOT_DIR/backend/app/main.py" ] || [ ! -f "$ROOT_DIR/frontend/package.json" ]; then
  fail "1/19" "Expected MenoCare backend and frontend files in $ROOT_DIR"
fi

# 2. Verify Git repository and branch
step "2/19" "Verifying Git repository and branch ($EXPECTED_BRANCH)"
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || fail "2/19" "Not a Git repository."
CURRENT_BRANCH="$(git branch --show-current)"
if [ "$CURRENT_BRANCH" != "$EXPECTED_BRANCH" ]; then
  fail "2/19" "Current branch is '$CURRENT_BRANCH', expected '$EXPECTED_BRANCH'. Refusing to switch branches automatically."
fi

# 3. Check working tree for uncommitted local changes
step "3/19" "Checking working tree cleanliness"
if [ -n "$(git status --porcelain)" ]; then
  git status --short
  fail "3/19" "Uncommitted local changes detected on phone. Resolve or stash them manually before deploying."
fi

# 4. Fetch latest remote changes
step "4/19" "Fetching origin/$EXPECTED_BRANCH"
git fetch origin "$EXPECTED_BRANCH" || fail "4/19" "git fetch failed."

# 5. Pull intended branch safely (fast-forward only)
step "5/19" "Pulling origin/$EXPECTED_BRANCH (fast-forward only)"
git pull --ff-only origin "$EXPECTED_BRANCH" || fail "5/19" "Fast-forward pull failed; local history diverges from origin/$EXPECTED_BRANCH."

# 6. Verify resulting commit
step "6/19" "Verifying deployed commit"
DEPLOYED_COMMIT="$(git rev-parse --short HEAD)"
echo "Checked out commit: $DEPLOYED_COMMIT ($EXPECTED_BRANCH)"

# 7 & 8. Check phone environment & verify DATABASE_URL targets 127.0.0.1:5432/menocare
step "7-8/19" "Validating .env.phone and local PostgreSQL target"
"$ROOT_DIR/scripts/check-phone-env.sh" || fail "7-8/19" "Phone environment validation failed."

export MENOCARE_ENV="phone"
export ENVIRONMENT="phone"
export MENOCARE_ENV_FILE="${MENOCARE_ENV_FILE:-$ROOT_DIR/.env.phone}"
set -a
# shellcheck disable=SC1090
source "$MENOCARE_ENV_FILE"
set +a

# 9 & 10. Verify system dependencies and install/update Python & npm packages
step "9-12/19" "Checking system dependencies and updating Python/Node packages"
"$ROOT_DIR/scripts/install-phone-dependencies.sh" || fail "9-12/19" "Dependency verification/installation failed."

# 9b. Verify PostgreSQL is running and accepting connections (no SQLite fallback)
step "9b/19" "Verifying local Termux PostgreSQL connectivity"
"$ROOT_DIR/.venv/bin/python" - <<'PY' || fail "9b/19" "PostgreSQL on 127.0.0.1:5432/menocare is not reachable. Start Termux PostgreSQL first."
import asyncio
from sqlalchemy import text
from backend.app.core.database import engine, normalized_url

if not normalized_url.startswith("postgresql+asyncpg://"):
    raise SystemExit("Phone mode must use postgresql+asyncpg")

async def ping():
    async with engine.connect() as conn:
        await conn.execute(text("SELECT 1"))
    await engine.dispose()

asyncio.run(ping())
print("OK: PostgreSQL is accepting connections on 127.0.0.1:5432/menocare")
PY

# 13. Backup PostgreSQL database, verify Alembic config & baseline, then migrate
step "13/19" "Creating pre-migration PostgreSQL backup & running Alembic migrations"
"$ROOT_DIR/scripts/backup-phone-db.sh" || fail "13/19" "Pre-migration database backup failed; aborting before schema changes."

ALEMBIC_CFG="$ROOT_DIR/alembic.ini"
ALEMBIC_BIN="$ROOT_DIR/.venv/bin/alembic"

if [ ! -f "$ALEMBIC_CFG" ] || [ ! -f "$ROOT_DIR/alembic/env.py" ]; then
  fail "13/19" "Alembic configuration missing ($ALEMBIC_CFG or alembic/env.py)."
fi
if [ ! -x "$ALEMBIC_BIN" ]; then
  fail "13/19" "Alembic executable not found at $ALEMBIC_BIN."
fi

"$ALEMBIC_BIN" -c "$ALEMBIC_CFG" heads >/dev/null || fail "13/19" "Alembic failed to load configuration or discover revisions."

set +e
VERIFY_OUTPUT="$("$ROOT_DIR/.venv/bin/python" -m backend.app.core.alembic_verify --config "$ALEMBIC_CFG" --baseline 0001_baseline 2>&1)"
VERIFY_RC=$?
set -e

if [ "$VERIFY_RC" -ne 0 ]; then
  echo "$VERIFY_OUTPUT" >&2
  fail "13/19" "Baseline schema verification failed; refusing to stamp or migrate."
fi

VERIFY_STATUS="$(printf '%s\n' "$VERIFY_OUTPUT" | awk -F= '/^STATUS=/{print $2}' | tail -n1)"
VERIFY_DETAIL="$(printf '%s\n' "$VERIFY_OUTPUT" | awk -F= '/^DETAIL=/{sub(/^DETAIL=/,""); print}' | tail -n1)"
echo "$VERIFY_DETAIL"

if [ "$VERIFY_STATUS" = "ready_to_stamp" ]; then
  echo "Stamping baseline revision 0001_baseline..."
  "$ALEMBIC_BIN" -c "$ALEMBIC_CFG" stamp 0001_baseline || fail "13/19" "Failed to stamp baseline Alembic revision."
elif [ "$VERIFY_STATUS" != "already_stamped" ] && [ "$VERIFY_STATUS" != "fresh_db" ]; then
  fail "13/19" "Unexpected Alembic verification status: '$VERIFY_STATUS'"
fi

"$ALEMBIC_BIN" -c "$ALEMBIC_CFG" upgrade head || fail "13/19" "Alembic migration failed."

# 14 & 15. Build frontend and verify output
step "14-15/19" "Building frontend production bundle"
(cd "$ROOT_DIR/frontend" && npm run build) || fail "14-15/19" "Frontend build failed."
if [ ! -f "$ROOT_DIR/frontend/dist/index.html" ]; then
  fail "14-15/19" "frontend/dist/index.html was not generated."
fi

# 16. Run backend import & configuration checks
step "16/19" "Verifying backend application imports and configuration"
"$ROOT_DIR/.venv/bin/python" - <<'PY' || fail "16/19" "Backend import/configuration check failed."
import backend.app.main  # noqa: F401
from backend.app.core.database import normalized_url, is_phone_mode
assert is_phone_mode(), "Phone mode not active"
assert normalized_url.startswith("postgresql+asyncpg://"), "Unexpected DB driver"
print("OK: FastAPI app & phone PostgreSQL configuration verified")
PY

# 17 & 18. Restart FastAPI only if already running; run health checks
PID_FILE="$ROOT_DIR/logs/uvicorn.pid"
WAS_RUNNING=false
if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  WAS_RUNNING=true
elif pgrep -f "uvicorn backend.app.main:app" >/dev/null 2>&1; then
  WAS_RUNNING=true
fi

if [ "$WAS_RUNNING" = true ]; then
  step "17-18/19" "Restarting running Uvicorn server and verifying health"
  "$ROOT_DIR/scripts/stop-phone.sh"
  "$ROOT_DIR/scripts/start-phone.sh" --daemon
  "$ROOT_DIR/scripts/health-check.sh" || fail "17-18/19" "Post-restart health check failed."
else
  step "17-18/19" "Running pre-start health checks (server not currently running)"
  "$ROOT_DIR/scripts/health-check.sh" --pre-start || fail "17-18/19" "Pre-start health check failed."
fi

# 19. Summary
step "19/19" "Deployment Summary"
echo "  Branch:   $EXPECTED_BRANCH"
echo "  Commit:   $DEPLOYED_COMMIT"
echo "  Database: PostgreSQL (127.0.0.1:5432/menocare)"
echo "  Frontend: frontend/dist/index.html ready"
if [ "$WAS_RUNNING" = true ]; then
  echo "  Server:   Restarted and healthy on http://127.0.0.1:8000"
else
  echo "  Server:   Ready. Start with: ./scripts/start-phone.sh"
fi
