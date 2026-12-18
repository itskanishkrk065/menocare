"""Developer console: a page and endpoints that exercise the engine on synthetic data.

Mounted only when ``dev_console_enabled()`` is true. An explicit ``MENOCARE_DEV_CONSOLE=true``
or ``=false`` wins; otherwise it is on unless the server runs on Vercel. Set
``MENOCARE_DEV_CONSOLE=false`` on any server other people can reach.

Nothing here reads or writes patient data. The page reaches real accounts only through the
normal sign-in and API endpoints, from the browser. Two endpoints change process state rather
than data, the app-wide switches and the small ablation run, and both require a clinician
sign-in so a stranger cannot flip the running server.
"""

from __future__ import annotations

import importlib.util
import json
import os
import random
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field

from backend.app.analytics.forecasting import forecast_patient
from backend.app.analytics.playground import catalog, evaluate, load_patient
from backend.app.analytics.stage_estimator import estimate_stage
from backend.app.analytics.unified_engine import UnifiedClinicalEngine
from backend.app.clinical import evidence_fit
from backend.app.api.deps import get_current_doctor, get_current_user
from backend.app.core.config import settings
from backend.app.models import DoctorProfile, User
from backend.app.services import engine_switches

router = APIRouter()

CONSOLE_HTML = Path(__file__).resolve().parents[2] / "devconsole" / "console.html"
REPO = Path(__file__).resolve().parents[4]
HARNESS = REPO / "backend" / "scripts" / "unified_ablation.py"
EXPERIMENTS = REPO / "docs" / "experiments"
TRUTHY = ("1", "true", "yes", "on")


DEV_SECRET_DEFAULT = "dev-insecure-change-me-in-production"


def dev_console_enabled() -> bool:
    explicit = os.getenv("MENOCARE_DEV_CONSOLE", "").strip().lower()
    if explicit:
        return explicit in TRUTHY
    return not os.getenv("VERCEL")


def looks_like_a_deployment() -> bool:
    """A custom secret key and a non-SQLite database: probably a real server, not a laptop."""
    return settings.SECRET_KEY != DEV_SECRET_DEFAULT and not str(settings.DATABASE_URL).startswith("sqlite")


# ---------------------------------------------------------------------------------------------
# Page and synthetic-data endpoints
# ---------------------------------------------------------------------------------------------

@router.get("/console", response_class=HTMLResponse)
async def console_page() -> HTMLResponse:
    return HTMLResponse(CONSOLE_HTML.read_text())


@router.get("/console/catalog")
async def console_catalog() -> Dict[str, Any]:
    return catalog()


class EvaluateRequest(BaseModel):
    spec: Dict[str, Any] = Field(default_factory=dict)
    parts_off: List[str] = Field(default_factory=list)


@router.post("/console/evaluate")
async def console_evaluate(payload: EvaluateRequest) -> Dict[str, Any]:
    try:
        bundle, meta = load_patient(payload.spec or {})
    except (KeyError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=f"Unknown patient: {exc}")
    return {"patient": meta, **evaluate(bundle, payload.parts_off or [])}


class StageRequest(BaseModel):
    cycle_lengths: List[int] = Field(default_factory=list)
    amenorrhea_days: int = 0
    age: int = 48
    reported_stage: str = ""
    surgical: str = ""          # "", "hysterectomy", "ablation", "oophorectomy"
    hormonal: str = ""          # "", "iud", "progestin", "combined_pill", "cyclical_hrt"
    fsh_values: List[float] = Field(default_factory=list)
    fsh_days_ago: List[int] = Field(default_factory=list)


@router.post("/console/stage")
async def console_stage(payload: StageRequest) -> Dict[str, Any]:
    today = date.today()
    first = today - timedelta(days=sum(payload.cycle_lengths)) if payload.cycle_lengths else today
    bleeding: List[Dict[str, Any]] = []
    for index, _length in enumerate(payload.cycle_lengths):
        start = first + timedelta(days=sum(payload.cycle_lengths[: index + 1]))
        for offset in range(4):
            day = start + timedelta(days=offset)
            if day <= today:
                bleeding.append({"record_date": day.isoformat(), "status": "normal", "duration_days": 4,
                                 "has_clots": False, "basal_body_temp": 36.5, "pelvic_pain_intensity": 1})
    surgical = {
        "hysterectomy": {"hysterectomy": True}, "ablation": {"endometrial_ablation": True},
        "oophorectomy": {"bilateral_oophorectomy": True},
    }.get(payload.surgical, {})
    medications = {
        "iud": [{"name": "Mirena IUD 52mg", "is_active": True}],
        "progestin": [{"name": "Nexplanon implant", "is_active": True}],
        "combined_pill": [{"name": "Combined oral contraceptive", "is_active": True}],
        "cyclical_hrt": [{"name": "Cyclical HRT (sequential)", "is_active": True}],
    }.get(payload.hormonal, [])
    labs = [
        {"analyte_name": "FSH", "numeric_value": value, "unit": "mIU/mL",
         "report_date": (today - timedelta(days=payload.fsh_days_ago[i] if i < len(payload.fsh_days_ago) else 30)).isoformat()}
        for i, value in enumerate(payload.fsh_values)
    ]
    return estimate_stage(
        bleeding_records=bleeding, patient_age=payload.age, surgical_history=surgical,
        active_medications=medications, lab_observations=labs, reported_stage=payload.reported_stage,
        amenorrhea_days=payload.amenorrhea_days, today=today,
    )


class ForecastRequest(BaseModel):
    pattern: str = "flat"      # flat | rising | falling | noisy | cyclical
    horizon: int = Field(default=7, ge=1, le=14)
    days: int = Field(default=45, ge=10, le=120)
    noise: float = Field(default=0.0, ge=0.0, le=2.0)
    symptom: str = "PH_FT"


@router.post("/console/forecast")
async def console_forecast(payload: ForecastRequest) -> Dict[str, Any]:
    rng = random.Random(5)
    today = date.today()
    symptom = payload.symptom if payload.symptom in ("VM_HF", "VM_NS", "SL_SQ", "PS_MD", "PS_AX", "PH_FT") else "PH_FT"
    records: List[Dict[str, Any]] = []
    for index in range(payload.days):
        day = today - timedelta(days=payload.days - 1 - index)
        t = index / max(1, payload.days - 1)
        if payload.pattern == "rising":
            value = 0.5 + 3.2 * t
        elif payload.pattern == "falling":
            value = 3.7 - 3.2 * t
        elif payload.pattern == "cyclical":
            value = 2.0 + 1.6 * (1 if index % 14 < 5 else -1) * 0.5 + 0.8 * (1 if index % 14 < 5 else 0)
        else:
            value = 1.2
        if payload.pattern == "noisy":
            value = 2.0
        value += rng.gauss(0, 0.35 + payload.noise)
        value = max(0, min(4, round(value)))
        row = {"date": day.isoformat(), "question_code": symptom, "intensity": value}
        records.append(row)
    result = forecast_patient(records, today, horizon=payload.horizon)
    result["history"] = [r["intensity"] for r in records]
    return result


class FeedbackLabRequest(BaseModel):
    verdicts: int = Field(default=120, ge=40, le=600)
    confirmed_rate: float = Field(default=0.5, ge=0.1, le=0.9)
    symptom_effect: float = Field(default=0.5, ge=0.0, le=0.8, description="how much symptoms truly drive the outcome")
    model_p_low: float = Field(default=0.2, ge=0.01, le=0.99)
    model_p_high: float = Field(default=0.6, ge=0.01, le=0.99)


@router.post("/console/feedback-lab")
async def console_feedback_lab(payload: FeedbackLabRequest) -> Dict[str, Any]:
    """A sandbox for the feedback loop: synthetic verdicts with a known truth, then a fit."""
    rng = random.Random(11)
    base = payload.confirmed_rate - payload.symptom_effect * 0.5
    examples = []
    for _ in range(payload.verdicts):
        symptom = rng.uniform(0, 80)
        chance = max(0.02, min(0.98, base + payload.symptom_effect * (symptom / 80.0)))
        examples.append({
            "condition_code": "SANDBOX_CONDITION", "x": evidence_fit.features_of(symptom, 0.0, 1.0),
            "y": int(rng.random() < chance), "prior_logit": evidence_fit.logit(payload.confirmed_rate),
            "model_p": payload.model_p_low + (payload.model_p_high - payload.model_p_low) * (symptom / 80.0),
        })
    report = evidence_fit.fit_evidence_model(examples, source="console_sandbox")
    return {"truth": {"confirmed_rate": payload.confirmed_rate, "symptom_effect": payload.symptom_effect},
            "model_said": {"low": payload.model_p_low, "high": payload.model_p_high},
            "fit": report["per_condition"].get("SANDBOX_CONDITION", {"fitted": False}),
            "version": report["version"]}


class AblationRequest(BaseModel):
    n: int = Field(default=60, ge=10, le=120)
    seed: int = 7


@router.post("/console/ablation")
async def console_ablation(
    payload: AblationRequest,
    doctor: DoctorProfile = Depends(get_current_doctor),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """Runs the ablation harness (CPU only, about ten seconds). Clinician sign-in required."""
    spec = importlib.util.spec_from_file_location("unified_ablation", HARNESS)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.run(n=payload.n, seed=payload.seed, quiet=True)


@router.get("/console/data")
async def console_data() -> Dict[str, Any]:
    out: Dict[str, Any] = {"files": {}}
    for name in ("nhanes-priors.json", "unified-ablation-synthetic-2026-12-17.json"):
        path = EXPERIMENTS / name
        out["files"][name] = json.loads(path.read_text()) if path.exists() else None
    return out


# ---------------------------------------------------------------------------------------------
# App-wide switches (saved to a file; they change the running application)
# ---------------------------------------------------------------------------------------------

class SwitchesRequest(BaseModel):
    changes: Dict[str, Any] = Field(default_factory=dict)
    preset: Optional[str] = None


def _switches_payload() -> Dict[str, Any]:
    switches = engine_switches.current()
    baseline = engine_switches.defaults()
    return {
        "switches": switches,
        "defaults": baseline,
        "labels": engine_switches.BOOL_SWITCHES,
        "presets": engine_switches.PRESETS,
        "triage_modes": list(engine_switches.TRIAGE_MODES),
        "changed_from_default": sorted(key for key, value in switches.items() if value != baseline.get(key)),
        "website": engine_switches.website(),
        "file": str(engine_switches.switches_file()),
        "looks_like_a_deployment": looks_like_a_deployment(),
        "note": "Changes apply at once to everyone using this server and are kept when it restarts.",
    }


@router.get("/console/switches")
async def console_switches() -> Dict[str, Any]:
    """Every switch with its effective value, and what the website shows as a result."""
    return _switches_payload()


@router.get("/console/website")
async def console_website() -> Dict[str, Any]:
    """What the website shows right now, as a plain list."""
    site = engine_switches.website()
    shown = [name for name, key in (("Where you stand", "patient_note"), ("Week ahead", "patient_outlook"),
                                    ("Clinical evidence", "doctor_evidence")) if site["panels"][key]]
    hidden = [name for name, key in (("Where you stand", "patient_note"), ("Week ahead", "patient_outlook"),
                                     ("Clinical evidence", "doctor_evidence")) if not site["panels"][key]]
    return {
        **site,
        "shown": shown,
        "hidden": hidden,
        "summary": ("The engine is off: the website is exactly as it was before it existed." if not site["engine"] else
                    f"Engine on. Website panels shown: {', '.join(shown) if shown else 'none'}." +
                    (f" Hidden: {', '.join(hidden)}." if hidden else "") +
                    f" Triage queue: {site['triage_mode']}." +
                    (" Questions ordered by information gain." if site["question_ranking"] else " Daily questions in their original order.")),
    }


@router.post("/console/switches")
async def console_update_switches(
    payload: SwitchesRequest,
    doctor: DoctorProfile = Depends(get_current_doctor),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """Changes the switches for the running application. Clinician sign-in required.

    With ``engine`` off every engine endpoint answers 404, the website shows no engine panel,
    no snapshot is written and triage is the legacy triage.
    """
    try:
        if payload.preset:
            engine_switches.apply_preset(payload.preset)
        elif payload.changes:
            engine_switches.update(payload.changes)
        else:
            raise ValueError("Send 'changes' (a switch and its new value) or 'preset'.")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    UnifiedClinicalEngine._FIT_CACHE.clear()
    return _switches_payload()
