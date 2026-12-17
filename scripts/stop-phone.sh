#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PID_FILE="$ROOT_DIR/logs/uvicorn.pid"
STOPPED=false

if [ -f "$PID_FILE" ]; then
  PID="$(cat "$PID_FILE")"
  if [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null; then
    echo "Stopping MenoCare Uvicorn process (PID $PID)..."
    kill "$PID"
    for _ in $(seq 1 10); do
      if ! kill -0 "$PID" 2>/dev/null; then
        break
      fi
      sleep 1
    done
    if kill -0 "$PID" 2>/dev/null; then
      kill -9 "$PID" || true
    fi
    STOPPED=true
  fi
  rm -f "$PID_FILE"
fi

# Fallback: stop only MenoCare Uvicorn processes matching exact app module
if pkill -f "uvicorn backend\.app\.main:app" 2>/dev/null; then
  STOPPED=true
fi

if [ "$STOPPED" = true ]; then
  echo "OK: MenoCare Uvicorn stopped (PostgreSQL left untouched)."
else
  echo "No running MenoCare Uvicorn process found."
fi
