"""Main FastAPI application entry point."""

import asyncio
import logging
import os
import uuid
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import SQLAlchemyError

logger = logging.getLogger(__name__)
from backend.app.core.config import settings
from backend.app.core.database import engine, Base, ensure_schema_migrations, keep_pool_warm
from backend.app.models import QuestionnaireVersion, Question
from backend.app.clinical.instruments import MRS_QUESTIONS, DAILY_SENTINEL_ITEMS
from backend.app.services.ai_summarizer import AISummarizationGateway
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession
from fastapi.responses import JSONResponse
from fastapi.middleware.gzip import GZipMiddleware

# Routers
from backend.app.api.v1.auth import router as auth_router
from backend.app.api.v1.patients import router as patients_router
from backend.app.api.v1.doctors import router as doctors_router
from backend.app.api.v1.assessments import router as assessments_router
from backend.app.api.v1.labs import router as labs_router
from backend.app.api.v1.alerts import router as alerts_router
from backend.app.api.v1.analytics import router as analytics_router
from backend.app.api.v1.reports import router as reports_router
from backend.app.api.v1.medications import router as medications_router
from backend.app.api.v1.messages import router as messages_router
from backend.app.api.v1.adaptive_assessments import router as adaptive_assessments_router
from backend.app.api.v1.symptom_intake import router as symptom_intake_router
from backend.app.api.v1.clinical_anomalies import router as clinical_anomalies_router
from backend.app.api.v1.doctor_triage import router as doctor_triage_router
from backend.app.api.v1.journey import router as journey_router
from backend.app.api.v1.care_companion import router as care_companion_router
from backend.app.api.v1.page_layouts import router as page_layouts_router
from backend.app.api.v1.dev_console import dev_console_enabled
from backend.app.api.v1.features import router as features_router
from backend.app.api.v1.dev_console import router as dev_console_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initializes database schema and default questionnaire definitions on startup."""
    # 1. Create tables if they do not exist
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await ensure_schema_migrations(conn)

    # 1b. Keep database connections warm on a long-running server (not on serverless).
    warmer = None
    if not os.getenv("VERCEL"):
        warmer = asyncio.create_task(keep_pool_warm())

    # 2. Seed initial questionnaire versions safely
    async with AsyncSession(engine) as session:
        try:
            # Check if daily sentinel version exists
            daily_v = await session.execute(
                select(QuestionnaireVersion).where(QuestionnaireVersion.version_code == "v1.0.0-daily-sentinel")
            )
            if not daily_v.scalar_one_or_none():
                sentinel_version = QuestionnaireVersion(
                    version_code="v1.0.0-daily-sentinel",
                    tier_type="daily_sentinel",
                    description="Daily 6-item micro-check-in assessing core vasomotor, sleep, and mood symptoms in <90s.",
                    is_active=True,
                )
                session.add(sentinel_version)
                await session.flush()

                for i, q in enumerate(DAILY_SENTINEL_ITEMS):
                    q_obj = Question(
                        version_id=sentinel_version.id,
                        code=q["code"],
                        domain=q["domain"],
                        prompt_text=q["question"],
                        input_type="likert_0_4",
                        display_order=i,
                    )
                    session.add(q_obj)

            # Check if MRS baseline version exists
            mrs_v = await session.execute(
                select(QuestionnaireVersion).where(QuestionnaireVersion.version_code == "v1.0.0-mrs-baseline")
            )
            if not mrs_v.scalar_one_or_none():
                mrs_version = QuestionnaireVersion(
                    version_code="v1.0.0-mrs-baseline",
                    tier_type="baseline_mrs",
                    description="Validated 11-item Menopause Rating Scale (MRS) across Somato-vegetative, Psychological, and Urogenital domains.",
                    is_active=True,
                )
                session.add(mrs_version)
                await session.flush()

                for i, q in enumerate(MRS_QUESTIONS):
                    q_obj = Question(
                        version_id=mrs_version.id,
                        code=q["code"],
                        domain=q["domain"],
                        prompt_text=q["text"],
                        input_type="likert_0_4",
                        display_order=i,
                    )
                    session.add(q_obj)

            await session.commit()
        except Exception as e:
            await session.rollback()
            logger.warning("Lifespan questionnaire seeding skipped: %s", e)

    yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Deterministic Menopause Symptom Tracking, Local Lab Report Extraction, and Clinical Decision Support.",
    lifespan=lifespan,
)


@app.middleware("http")
async def attach_request_id(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
    request.state.request_id = request_id
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    return response


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    request_id = getattr(request.state, "request_id", uuid.uuid4().hex[:12])
    logger.warning(
        "Request validation error [%s] %s %s: %s",
        request_id,
        request.method,
        request.url.path,
        exc.errors(),
    )
    return JSONResponse(
        status_code=422,
        content={
            "success": False,
            "detail": jsonable_encoder(exc.errors()),
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "Invalid request payload or query parameters.",
                "request_id": request_id,
            },
        },
        headers={"X-Request-ID": request_id},
    )


@app.exception_handler(SQLAlchemyError)
async def sqlalchemy_exception_handler(request: Request, exc: SQLAlchemyError):
    request_id = getattr(request.state, "request_id", uuid.uuid4().hex[:12])
    logger.exception(
        "Database error [%s] %s %s: %s",
        request_id,
        request.method,
        request.url.path,
        type(exc).__name__,
    )
    return JSONResponse(
        status_code=500,
        content={
            "success": False,
            "detail": "A database error occurred. Please try again.",
            "error": {
                "code": "DATABASE_ERROR",
                "message": "A database error occurred. Please try again.",
                "request_id": request_id,
            },
        },
        headers={"X-Request-ID": request_id},
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    request_id = getattr(request.state, "request_id", uuid.uuid4().hex[:12])
    logger.exception(
        "Unhandled error [%s] %s %s: %s",
        request_id,
        request.method,
        request.url.path,
        type(exc).__name__,
    )
    return JSONResponse(
        status_code=500,
        content={
            "success": False,
            "detail": "Something went wrong. Please try again.",
            "error": {
                "code": "INTERNAL_SERVER_ERROR",
                "message": "Something went wrong. Please try again.",
                "request_id": request_id,
            },
        },
        headers={"X-Request-ID": request_id},
    )

# CORS Configuration (filter out wildcard when credentials are enabled)
_allowed_cors_origins = [origin for origin in settings.BACKEND_CORS_ORIGINS if origin != "*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Compress responses. The analytics payloads are tens of kilobytes of JSON.
app.add_middleware(GZipMiddleware, minimum_size=900)

# Register API v1 endpoints
app.include_router(auth_router, prefix=f"{settings.API_V1_STR}/auth", tags=["Authentication"])
app.include_router(patients_router, prefix=f"{settings.API_V1_STR}/patients", tags=["Patient Management"])
app.include_router(doctors_router, prefix=f"{settings.API_V1_STR}/doctors", tags=["Doctor Management"])
app.include_router(assessments_router, prefix=f"{settings.API_V1_STR}/assessments", tags=["Assessments & Check-ins"])
app.include_router(labs_router, prefix=f"{settings.API_V1_STR}/labs", tags=["Local Lab Report Extraction"])
app.include_router(alerts_router, prefix=f"{settings.API_V1_STR}/alerts", tags=["Anomaly Alerts & Appointments"])
app.include_router(analytics_router, prefix=f"{settings.API_V1_STR}/analytics", tags=["Deterministic Analytics"])
app.include_router(reports_router, prefix=f"{settings.API_V1_STR}/reports", tags=["Clinical Reports & PDF"])
app.include_router(medications_router, prefix=f"{settings.API_V1_STR}/medications", tags=["Medications & Adherence"])
app.include_router(messages_router, prefix=f"{settings.API_V1_STR}/messages", tags=["Clinical Messaging"])
app.include_router(adaptive_assessments_router, prefix=f"{settings.API_V1_STR}/adaptive", tags=["Adaptive Questionnaire Engine"])
app.include_router(symptom_intake_router, prefix=f"{settings.API_V1_STR}/symptoms", tags=["Intelligent Symptom Classification"])
app.include_router(clinical_anomalies_router, prefix=f"{settings.API_V1_STR}/anomalies", tags=["Clinical Trend Anomaly Detection"])
app.include_router(doctor_triage_router, prefix=f"{settings.API_V1_STR}/triage", tags=["Doctor Follow-up Prioritisation"])

# Which parts of the unified engine the website may show (public, names features only).
app.include_router(features_router, prefix=settings.API_V1_STR, tags=["Features"])

# Developer console (synthetic data only): on by default for a local SQLite database, never for
# another database unless MENOCARE_DEV_CONSOLE=true.
if dev_console_enabled():
    app.include_router(dev_console_router, prefix=f"{settings.API_V1_STR}/dev", tags=["Developer console"])
    logging.getLogger("menocare").warning(
        "Developer console enabled at %s/dev/console. Set MENOCARE_DEV_CONSOLE=false on any shared server.",
        settings.API_V1_STR,
    )
app.include_router(journey_router, prefix=f"{settings.API_V1_STR}/journey", tags=["Patient Health Journey & Journal"])
app.include_router(care_companion_router, prefix=f"{settings.API_V1_STR}/care-companion", tags=["Care Companion & Doctor Prep"])
app.include_router(page_layouts_router, prefix=f"{settings.API_V1_STR}/page-layouts", tags=["Application-Wide Page Personalisation"])


@app.get("/health", tags=["System"])
async def health_check():
    """System health check endpoint verifying live database connectivity and AI capability."""
    is_configured = getattr(AISummarizationGateway, "is_configured", None)
    ai_summary_enabled = (
        bool(is_configured())
        if callable(is_configured)
        else bool((settings.GEMINI_API_KEY or "").strip())
    )
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return {
            "status": "healthy",
            "database": "connected",
            "ai_summary_enabled": ai_summary_enabled,
            "service": settings.PROJECT_NAME,
            "version": settings.VERSION,
        }
    except Exception as exc:
        logger.error("Health check database connectivity failed: %s", exc)
        return JSONResponse(
            status_code=503,
            content={
                "status": "unhealthy",
                "database": "disconnected",
                "ai_summary_enabled": ai_summary_enabled,
                "service": settings.PROJECT_NAME,
                "version": settings.VERSION,
            },
        )


# Static Frontend & Single-Service Render Serving
import os
from pathlib import Path
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

# Check for built frontend in project structure
_possible_dist_dirs = [
    Path("frontend/dist"),
    Path(__file__).resolve().parent.parent.parent / "frontend" / "dist",
    Path("dist"),
]

dist_dir: Path | None = None
for p in _possible_dist_dirs:
    if p.exists() and (p / "index.html").exists():
        dist_dir = p
        break

if dist_dir:
    dist_dir_resolved = dist_dir.resolve()
    assets_dir = dist_dir / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def serve_spa(full_path: str):
        # Don't intercept API routes, docs, or OpenAPI schema
        if (
            full_path == "api"
            or full_path.startswith("api/")
            or full_path == "docs"
            or full_path.startswith("docs/")
            or full_path == "redoc"
            or full_path.startswith("redoc/")
            or full_path.startswith("openapi.json")
        ):
            raise HTTPException(status_code=404, detail="API route not found")
        try:
            file_path = (dist_dir / full_path).resolve()
        except (ValueError, OSError):
            raise HTTPException(status_code=400, detail="Invalid path")
        if not file_path.is_relative_to(dist_dir_resolved):
            raise HTTPException(status_code=404, detail="Not found")
        if file_path.is_file():
            return FileResponse(file_path)
        return FileResponse(dist_dir_resolved / "index.html")
else:
    @app.get("/", tags=["System"])
    async def root():
        """API root."""
        return {
            "message": "Welcome to the AI-Based Menopause Symptom Tracking and Clinical Summary API.",
            "documentation": "/docs",
            "version": settings.VERSION,
        }
