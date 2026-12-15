#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

ENV_FILE="${MENOCARE_ENV_FILE:-$ROOT_DIR/.env.phone}"
if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: Phone environment file not found at $ENV_FILE" >&2
  echo "Copy .env.phone.example to .env.phone and set your local PostgreSQL password and SECRET_KEY." >&2
  exit 1
fi

export MENOCARE_ENV="phone"
export ENVIRONMENT="phone"
export MENOCARE_ENV_FILE="$ENV_FILE"

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

if [ -z "${DATABASE_URL:-}" ]; then
  echo "ERROR: DATABASE_URL is not set in $ENV_FILE" >&2
  exit 1
fi

if [ -z "${SECRET_KEY:-}" ] || [[ "$SECRET_KEY" == REPLACE_WITH_* ]]; then
  echo "ERROR: SECRET_KEY in $ENV_FILE is missing or still uses the placeholder." >&2
  exit 1
fi

python3 - <<'PY'
import os
from urllib.parse import urlparse

raw = os.environ.get("DATABASE_URL", "").strip()
parsed = urlparse(raw)
scheme = (parsed.scheme or "").lower()
host = (parsed.hostname or "").strip()
port = parsed.port or 5432
db = (parsed.path or "").lstrip("/")

if "sqlite" in scheme or not scheme.startswith("postgres"):
    raise SystemExit(f"ERROR: Phone DATABASE_URL must use PostgreSQL, got scheme '{scheme}'.")
if host != "127.0.0.1" or port != 5432 or db != "menocare":
    raise SystemExit(
        f"ERROR: Refusing phone operation — DATABASE_URL must target 127.0.0.1:5432/menocare "
        f"(got {host}:{port}/{db})."
    )
if "REPLACE_WITH_" in (parsed.password or ""):
    raise SystemExit("ERROR: DATABASE_URL password still uses the placeholder.")
print("OK: Verified phone environment (target=127.0.0.1:5432/menocare, driver=postgresql+asyncpg)")
PY
