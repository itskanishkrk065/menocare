#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

DAEMON=false
if [ "${1:-}" = "--daemon" ]; then
  DAEMON=true
fi

"$ROOT_DIR/scripts/check-phone-env.sh"

if [ ! -f "$ROOT_DIR/frontend/dist/index.html" ]; then
  echo "ERROR: Frontend build missing at frontend/dist/index.html. Run ./scripts/deploy-phone.sh first." >&2
  exit 1
fi

export MENOCARE_ENV="phone"
export ENVIRONMENT="phone"
export MENOCARE_ENV_FILE="${MENOCARE_ENV_FILE:-$ROOT_DIR/.env.phone}"
set -a
# shellcheck disable=SC1090
source "$MENOCARE_ENV_FILE"
set +a

mkdir -p "$ROOT_DIR/logs"
LOG_FILE="$ROOT_DIR/logs/uvicorn.log"
PID_FILE="$ROOT_DIR/logs/uvicorn.pid"

# Verify PostgreSQL is up before starting Uvicorn
"$ROOT_DIR/.venv/bin/python" - <<'PY'
import asyncio
from sqlalchemy import text
from backend.app.core.database import engine

async def check():
    async with engine.connect() as conn:
        await conn.execute(text("SELECT 1"))
    await engine.dispose()

asyncio.run(check())
PY

if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo "MenoCare Uvicorn is already running (PID $(cat "$PID_FILE"))."
  "$ROOT_DIR/scripts/health-check.sh"
  exit 0
fi

echo "Starting MenoCare FastAPI on http://127.0.0.1:8000 (workers=1)..."

if [ "$DAEMON" = true ]; then
  nohup "$ROOT_DIR/.venv/bin/uvicorn" backend.app.main:app \
    --host 127.0.0.1 \
    --port 8000 \
    --workers 1 \
    >"$LOG_FILE" 2>&1 &
  echo $! > "$PID_FILE"

  for _ in $(seq 1 20); do
    if curl -fsS http://127.0.0.1:8000/health >/dev/null 2>&1; then
      "$ROOT_DIR/scripts/health-check.sh"
      exit 0
    fi
    sleep 1
  done
  echo "ERROR: Server did not become healthy within 20s. Last logs:" >&2
  tail -n 30 "$LOG_FILE" >&2 || true
  exit 1
else
  # Foreground mode with background health verification once listening
  (
    for _ in $(seq 1 20); do
      if curl -fsS http://127.0.0.1:8000/health >/dev/null 2>&1; then
        echo ""
        echo "OK: MenoCare is live and healthy on http://127.0.0.1:8000"
        exit 0
      fi
      sleep 1
    done
  ) &
  exec "$ROOT_DIR/.venv/bin/uvicorn" backend.app.main:app \
    --host 127.0.0.1 \
    --port 8000 \
    --workers 1
fi
