#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

ARCH="$(uname -m)"
echo "System architecture: $ARCH"
if [ -f /etc/os-release ]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  echo "OS environment: ${PRETTY_NAME:-unknown}"
fi

# Verify Python 3 and Node.js/npm
command -v python3 >/dev/null 2>&1 || { echo "ERROR: python3 is required." >&2; exit 1; }
command -v node >/dev/null 2>&1 || { echo "ERROR: node is required." >&2; exit 1; }
command -v npm >/dev/null 2>&1 || { echo "ERROR: npm is required." >&2; exit 1; }

# Preserve existing .venv; create only if missing
if [ ! -d "$ROOT_DIR/.venv" ]; then
  echo "Creating Python virtual environment at $ROOT_DIR/.venv..."
  python3 -m venv "$ROOT_DIR/.venv"
fi

REQ_HASH_FILE="$ROOT_DIR/.venv/.requirements.sha256"
CUR_REQ_HASH="$(sha256sum "$ROOT_DIR/backend/requirements.txt" | awk '{print $1}')"
PREV_REQ_HASH=""
if [ -f "$REQ_HASH_FILE" ]; then
  PREV_REQ_HASH="$(cat "$REQ_HASH_FILE")"
fi

if [ "$CUR_REQ_HASH" != "$PREV_REQ_HASH" ]; then
  echo "Installing/updating Python dependencies from backend/requirements.txt..."
  "$ROOT_DIR/.venv/bin/pip" install --upgrade pip
  "$ROOT_DIR/.venv/bin/pip" install -r "$ROOT_DIR/backend/requirements.txt"
  echo "$CUR_REQ_HASH" > "$REQ_HASH_FILE"
else
  echo "Python dependencies up to date (backend/requirements.txt unchanged)."
fi

# Frontend dependencies via npm ci (only when lockfile changes or node_modules missing)
LOCK_HASH_FILE="$ROOT_DIR/frontend/node_modules/.package-lock.sha256"
CUR_LOCK_HASH="$(sha256sum "$ROOT_DIR/frontend/package-lock.json" | awk '{print $1}')"
PREV_LOCK_HASH=""
if [ -f "$LOCK_HASH_FILE" ]; then
  PREV_LOCK_HASH="$(cat "$LOCK_HASH_FILE")"
fi

if [ ! -d "$ROOT_DIR/frontend/node_modules" ] || [ "$CUR_LOCK_HASH" != "$PREV_LOCK_HASH" ]; then
  echo "Installing frontend dependencies with npm ci..."
  (cd "$ROOT_DIR/frontend" && npm ci)
  echo "$CUR_LOCK_HASH" > "$LOCK_HASH_FILE"
else
  echo "Frontend dependencies up to date (package-lock.json unchanged)."
fi
