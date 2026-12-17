#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# Load & validate phone environment (sets DATABASE_URL without printing secrets)
# shellcheck disable=SC1091
source "$ROOT_DIR/scripts/check-phone-env.sh"

BACKUP_DIR="${MENOCARE_BACKUP_DIR:-$ROOT_DIR/backups}"
mkdir -p "$BACKUP_DIR"

TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP_FILE="$BACKUP_DIR/menocare_${TIMESTAMP}.dump"

# Prefer native Termux PostgreSQL 18 pg_dump over older Debian client tools
PG_DUMP_BIN=""
for candidate in \
  "${TERMUX_PG_BIN:-}/pg_dump" \
  "/data/data/com.termux/files/usr/bin/pg_dump" \
  "$(command -v pg_dump 2>/dev/null || true)"; do
  if [ -n "$candidate" ] && [ -x "$candidate" ]; then
    PG_DUMP_BIN="$candidate"
    break
  fi
done

if [ -z "$PG_DUMP_BIN" ]; then
  echo "ERROR: pg_dump binary not found. Install/expose Termux PostgreSQL 18 tools before migrating." >&2
  exit 1
fi

echo "Creating PostgreSQL backup using $PG_DUMP_BIN -> $BACKUP_FILE"

python3 - "$PG_DUMP_BIN" "$BACKUP_FILE" <<'PY'
import os
import subprocess
import sys
from urllib.parse import urlparse

pg_dump_bin, backup_file = sys.argv[1], sys.argv[2]
parsed = urlparse(os.environ["DATABASE_URL"])

env = os.environ.copy()
if parsed.password:
    env["PGPASSWORD"] = parsed.password

cmd = [
    pg_dump_bin,
    "-h", parsed.hostname or "127.0.0.1",
    "-p", str(parsed.port or 5432),
    "-U", parsed.username or "menocare",
    "-d", (parsed.path or "/menocare").lstrip("/"),
    "-Fc",
    "-f", backup_file,
]
res = subprocess.run(cmd, env=env)
if res.returncode != 0:
    raise SystemExit(f"ERROR: pg_dump failed with exit code {res.returncode}")
PY

if [ ! -s "$BACKUP_FILE" ]; then
  echo "ERROR: Backup file is missing or empty: $BACKUP_FILE" >&2
  exit 1
fi

echo "OK: Verified non-empty backup at $BACKUP_FILE ($(wc -c < "$BACKUP_FILE") bytes)"
