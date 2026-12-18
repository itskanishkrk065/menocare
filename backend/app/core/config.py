"""Application configuration settings."""

import os
import shutil
from typing import Optional
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    PROJECT_NAME: str = "AI-Based Menopause Symptom Tracking & Clinical Summary System"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"

    # Database
    # Defaults to local SQLite; set DATABASE_URL env var for PostgreSQL / Neon
    DATABASE_URL: str = "sqlite+aiosqlite:///./menopause.db"

    # Security & JWT
    SECRET_KEY: str = "dev-insecure-change-me-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days
    DOCTOR_REGISTRATION_INVITE_CODE: Optional[str] = None

    # External LLM (used strictly for final narrative summarization)
    GEMINI_API_KEY: Optional[str] = os.getenv("GEMINI_API_KEY", None)

    # Local OCR & Document Extraction
    TESSERACT_CMD: str = os.getenv("TESSERACT_CMD", shutil.which("tesseract") or "/opt/homebrew/bin/tesseract")
    UPLOAD_DIR: str = os.getenv(
        "UPLOAD_DIR",
        "/tmp/menocare_uploads" if os.getenv("VERCEL") else os.path.abspath("./backend/uploads"),
    )

    # Unified clinical engine in triage:
    #   "off"    legacy triage only; no snapshots are written or read
    #   "shadow" snapshots are written and the unified triage view is computed alongside; legacy decides
    #   "on"    the unified view decides (live Tier A safety net, lab-ruled-out alerts stop counting)
    UNIFIED_TRIAGE_MODE: str = os.getenv("UNIFIED_TRIAGE_MODE", "shadow")

    # Ask the questions whose answers are expected to teach the most first (same questions, new order).
    INFORMATION_GAIN_QUESTIONING: bool = os.getenv("INFORMATION_GAIN_QUESTIONING", "false").strip().lower() in ("1", "true", "yes")

    # Path to a fitted-weights file (backend/scripts/fit_evidence_model.py). When set, the unified
    # state reports the fitted probabilities alongside the shipped ones.
    UNIFIED_EVIDENCE_FIT: Optional[str] = os.getenv("UNIFIED_EVIDENCE_FIT", None)

    # CORS
    BACKEND_CORS_ORIGINS: list[str] = [
        "http://localhost:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    model_config = SettingsConfigDict(
        env_file=os.getenv("MENOCARE_ENV_FILE")
        or (".env.phone" if os.getenv("MENOCARE_ENV", "").strip().lower() == "phone" else ".env"),
        extra="allow",
    )


settings = Settings()

# Ensure uploads directory exists (fall back to /tmp on read-only serverless filesystems)
try:
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
except OSError:
    settings.UPLOAD_DIR = "/tmp/menocare_uploads"
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
