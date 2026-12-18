# MenoCare Samsung S25 Phone Deployment Guide

This guide covers the **isolated Git-based deployment workflow** for running MenoCare on a **Samsung Galaxy S25 (Termux + Debian 13 Trixie ARM64 via `proot-distro`)** with **native Termux PostgreSQL 18**.

> **Environment Isolation**: This workflow targets only `127.0.0.1:5432/menocare` on your phone. It never touches Render, Neon, or your MacBook's local SQLite database.

---

## 1. One-Time Phone Setup

### A. Start PostgreSQL in Termux (outside Debian)
Open **Termux** and start the native PostgreSQL 18 server:
```bash
pg_ctl -D "$PREFIX/var/lib/postgresql/data" -l "$PREFIX/var/lib/postgresql/logfile" start
```
Verify PostgreSQL is listening on `127.0.0.1:5432`:
```bash
pg_isready -h 127.0.0.1 -p 5432 -d menocare
```

### B. Create `/opt/menocare/.env.phone` (inside Debian)
Enter Debian (`proot-distro login debian`), go to `/opt/menocare`, and create `.env.phone` from the template:
```bash
cd /opt/menocare
cp .env.phone.example .env.phone
nano .env.phone
```
Fill in your local Termux PostgreSQL password and generate a strong `SECRET_KEY`:
```bash
python3 -c "import secrets; print(secrets.token_urlsafe(48))"
```
> **Never commit `.env.phone` to Git.** It is already ignored in `.gitignore`.

### C. Verify Phone Configuration
```bash
cd /opt/menocare
./scripts/check-phone-env.sh
```

---

## 2. Normal Deployment Workflow (One Command)

### On your MacBook (after developing & testing):
```bash
git add .
git commit -m "Describe your changes"
git push origin uiux-pro-max-experiment
```

### On your Samsung S25 (inside Debian):
1. Ensure Termux PostgreSQL is running (`pg_isready -h 127.0.0.1 -p 5432`).
2. Run the single deployment command:
```bash
cd /opt/menocare
./scripts/deploy-phone.sh
```

`deploy-phone.sh` automatically:
1. Verifies `/opt/menocare` and branch `uiux-pro-max-experiment`.
2. Checks for uncommitted local changes (aborts safely rather than overwriting).
3. Pulls latest commits (`git pull --ff-only`).
4. Validates `.env.phone` and confirms `DATABASE_URL` points strictly to `127.0.0.1:5432/menocare`.
5. Updates `.venv` Python packages and `frontend/node_modules` (`npm ci`) only when manifests change.
6. Creates a timestamped PostgreSQL backup in `/opt/menocare/backups/` using Termux `pg_dump`.
7. Stamps `0001_baseline` on first run (if `alembic_version` is absent and core tables exist), then runs `alembic upgrade head`.
8. Rebuilds `frontend/dist` (`npm run build`).
9. Verifies backend imports and restarts Uvicorn if it was already running, or runs pre-start health checks.

---

## 3. Starting & Stopping the Server

### Start MenoCare Server:
```bash
cd /opt/menocare
./scripts/start-phone.sh
```
(Or run `./scripts/start-phone.sh --daemon` to run in the background and log to `logs/uvicorn.log`.)

### Stop MenoCare Server (leaves PostgreSQL running):
```bash
cd /opt/menocare
./scripts/stop-phone.sh
```

### Health Check:
```bash
cd /opt/menocare
./scripts/health-check.sh
```

### Verify Phone is Using PostgreSQL (Not SQLite):
`./scripts/health-check.sh` and `./scripts/check-phone-env.sh` both verify `driver=postgresql+asyncpg` and `SELECT current_database()` returns `menocare`. SQLite fallback is strictly disabled when `MENOCARE_ENV=phone`.

---

## 4. Optional Cloudflare Tunnel (External HTTPS)
In **Termux** (after starting the server on port `8000`):
```bash
cloudflared tunnel --url http://127.0.0.1:8000
```
Only HTTP port `8000` is exposed. PostgreSQL stays bound to `127.0.0.1:5432`. No frontend rebuild is required because the frontend uses relative same-origin API paths (`/api/v1` and `/health`).

---

## 5. Backups & Restore

### Manual Backup:
```bash
cd /opt/menocare
./scripts/backup-phone-db.sh
```
Backups are stored in `/opt/menocare/backups/menocare_YYYYMMDD_HHMMSS.dump` (never deleted automatically).

### Restore from Backup (Termux `pg_restore`):
```bash
./scripts/stop-phone.sh
pg_restore -h 127.0.0.1 -p 5432 -U menocare -d menocare --clean --if-exists /opt/menocare/backups/menocare_YYYYMMDD_HHMMSS.dump
```

---

## 6. Creating Future Schema Migrations (on MacBook)
When you modify SQLAlchemy models in `backend/app/models/__init__.py` on your MacBook:
```bash
.venv/bin/alembic revision --autogenerate -m "describe_schema_change"
```
Review the generated file in `alembic/versions/`, test it locally:
```bash
.venv/bin/alembic upgrade head
```
Then commit and push the new migration file to `uiux-pro-max-experiment`. On the phone, `./scripts/deploy-phone.sh` will automatically back up the database and run `alembic upgrade head`.

---

## 7. Troubleshooting
- **`PostgreSQL on 127.0.0.1:5432/menocare is not reachable`**: Start PostgreSQL in Termux (`pg_ctl -D "$PREFIX/var/lib/postgresql/data" start`).
- **`Uncommitted local changes detected on phone`**: Run `git status` in `/opt/menocare` and inspect/commit/stash local edits before re-running `./scripts/deploy-phone.sh`.
- **`pg_dump binary not found`**: Ensure Termux's `bin` directory (`pg_dump` v18) is in `PATH` or set `TERMUX_PG_BIN=/data/data/com.termux/files/usr/bin`.
