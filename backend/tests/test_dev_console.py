"""The developer console: synthetic data only, mounted by default, guarded where it matters."""

from __future__ import annotations

import importlib
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from backend.app.api.v1 import dev_console
from backend.app.core.config import settings
from backend.app.core.database import Base, async_session_maker, engine
from backend.app.main import app
from unified_cases import TODAY, history, make_bundle
from pathlib import Path


@pytest.fixture
def client():
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


def test_console_is_off_on_vercel_and_follows_an_explicit_setting(monkeypatch):
    monkeypatch.delenv("VERCEL", raising=False)
    monkeypatch.delenv("MENOCARE_DEV_CONSOLE", raising=False)
    assert dev_console.dev_console_enabled() is True
    monkeypatch.setenv("VERCEL", "1")
    assert dev_console.dev_console_enabled() is False
    monkeypatch.setenv("MENOCARE_DEV_CONSOLE", "true")
    assert dev_console.dev_console_enabled() is True
    monkeypatch.delenv("VERCEL")
    monkeypatch.setenv("MENOCARE_DEV_CONSOLE", "false")
    assert dev_console.dev_console_enabled() is False


@pytest.mark.asyncio
async def test_page_and_catalog_are_served():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        page = await client.get("/api/v1/dev/console")
        assert page.status_code == 200 and "Engine console" in page.text and page.text.count("<script") == 1
        catalog = await client.get("/api/v1/dev/console/catalog")
        assert catalog.status_code == 200
        body = catalog.json()
        assert len(body["scenarios"]) == 12 and len(body["cohorts"]) == 7 and len(body["parts"]) == 7


@pytest.mark.asyncio
@pytest.mark.parametrize("spec", [
    {"kind": "scenario", "name": "hypothyroid_high_tsh"},
    {"kind": "cohort", "name": "cohort_4_postmenopausal_bleeding", "days": 180},
    {"kind": "random", "logger": "batch", "seed": 3},
])
async def test_evaluate_returns_every_layer(client, spec):
    response = await client.post("/api/v1/dev/console/evaluate", json={"spec": spec, "parts_off": ["gate", "reliability"]})
    assert response.status_code == 200, response.text[:400]
    data = response.json()
    assert {"patient", "as_of", "baseline", "variants", "stage", "tier_a", "forecast", "question_plan", "full"} <= set(data)
    assert len(data["baseline"]["conditions"]) == 15 and set(data["variants"]) == {"gate", "reliability"}
    assert len(data["question_plan"]["questions"]) == 18 and "history" not in data["forecast"]
    assert data["full"]["schema_version"] == "1.0.0"


@pytest.mark.asyncio
async def test_switching_a_part_off_changes_only_what_that_part_governs(client):
    body = {"spec": {"kind": "scenario", "name": "hypothyroid_normal_tsh"}, "parts_off": ["lab_rule_out", "period_priors", "backfill"]}
    data = (await client.post("/api/v1/dev/console/evaluate", json=body)).json()
    thyroid = next(c for c in data["baseline"]["conditions"] if c["code"] == "THYROID_HYPO")
    assert thyroid["status"] == "ruled_out_for_now"
    without_rule_out = next(c for c in data["variants"]["lab_rule_out"]["conditions"] if c["code"] == "THYROID_HYPO")
    assert without_rule_out["status"] != "ruled_out_for_now" and without_rule_out["p"] > thyroid["p"]
    iron = next(c for c in data["baseline"]["conditions"] if c["code"] == "IRON_DEFICIENCY_ANEMIA")
    flat_prior = next(c for c in data["variants"]["period_priors"]["conditions"] if c["code"] == "IRON_DEFICIENCY_ANEMIA")
    assert iron["prior_basis"] in ("periods ongoing", "periods stopped", "all women aged 40-59")
    assert flat_prior["prior_basis"] == "all women aged 40-59"
    backfill = next(c for c in data["variants"]["backfill"]["conditions"] if c["code"] == "THYROID_HYPO")
    assert backfill["symptom_logit"] == thyroid["symptom_logit"], "no late-typed days here, so this factor has nothing to do"


@pytest.mark.asyncio
async def test_days_later_lets_a_red_flag_age_out(client):
    body = {"spec": {"kind": "scenario", "name": "pmb_recent", "days_later": 0}}
    now = (await client.post("/api/v1/dev/console/evaluate", json=body)).json()
    later = (await client.post("/api/v1/dev/console/evaluate", json={"spec": {**body["spec"], "days_later": 95}})).json()
    assert [f["code"] for f in now["tier_a"]] == ["RED_PMB"]
    assert later["tier_a"] == [], "both legacy bleeding windows (30 and 90 days) have expired"


@pytest.mark.asyncio
async def test_stage_forecast_and_feedback_lab(client):
    stage = await client.post("/api/v1/dev/console/stage", json={"cycle_lengths": [28, 28, 36, 30, 38, 29, 37], "reported_stage": "early_transition"})
    assert stage.status_code == 200 and stage.json()["data_stage"] == "early_transition" and stage.json()["agreement"] == "agree"
    forecast = await client.post("/api/v1/dev/console/forecast", json={"pattern": "rising", "horizon": 7})
    assert forecast.status_code == 200
    assert len(forecast.json()["history"]) == 45 and len(forecast.json()["symptoms"]["PH_FT"]["mean_by_day"]) == 7
    lab = await client.post("/api/v1/dev/console/feedback-lab", json={"verdicts": 160, "confirmed_rate": 0.6, "symptom_effect": 0.6})
    assert lab.status_code == 200 and lab.json()["fit"]["fitted"] is True and lab.json()["fit"]["metrics"]["auroc"] > 0.6
    assert (await client.post("/api/v1/dev/console/forecast", json={"pattern": "rising", "horizon": 30})).status_code == 422


@pytest.mark.asyncio
async def test_switches_can_be_read_by_anyone_but_changed_only_by_a_clinician(tmp_path, monkeypatch):
    anyone = AsyncClient(transport=ASGITransport(app=app), base_url="http://test")
    from backend.app.services import engine_switches

    # Keep the test away from the developer's real switch file.
    monkeypatch.setenv("MENOCARE_SWITCHES_FILE", str(tmp_path / "switches.json"))
    engine_switches.forget()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    before = (await anyone.get("/api/v1/dev/console/switches")).json()
    assert before["switches"]["engine"] is True and before["switches"]["triage_mode"] == "shadow"
    assert before["changed_from_default"] == [] and before["website"]["panels"]["patient_note"] is True
    assert (await anyone.post("/api/v1/dev/console/switches", json={"changes": {"engine": False}})).status_code in (401, 403)
    assert (await anyone.post("/api/v1/dev/console/ablation", json={"n": 10})).status_code in (401, 403)

    tag = uuid4().hex[:10]
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as doctor_client:
        reg = await doctor_client.post("/api/v1/auth/register", json={
            "email": f"dev_doc_{tag}@menocare.com", "password": "Password123#Secure", "full_name": "Dev Doctor",
            "role": "doctor", "birth_year": 1975, "specialty": "Gynecology"})
        assert reg.status_code in (200, 201), reg.text
        headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

        off = (await doctor_client.post("/api/v1/dev/console/switches", json={"changes": {"engine": False}}, headers=headers)).json()
        assert off["switches"]["engine"] is False and off["website"]["engine"] is False
        assert off["website"]["panels"] == {"patient_note": False, "patient_outlook": False, "doctor_evidence": False}
        assert off["changed_from_default"] == ["engine"] and Path(off["file"]) == tmp_path / "switches.json"
        assert (tmp_path / "switches.json").exists(), "switches survive a restart"

        # The website asks a public endpoint what it may show.
        assert (await anyone.get("/api/v1/features")).json()["engine"] is False

        bad = await doctor_client.post("/api/v1/dev/console/switches", json={"changes": {"triage_mode": "yolo"}}, headers=headers)
        assert bad.status_code == 422
        unknown = await doctor_client.post("/api/v1/dev/console/switches", json={"changes": {"nonsense": True}}, headers=headers)
        assert unknown.status_code == 422
        ran = await doctor_client.post("/api/v1/dev/console/ablation", json={"n": 10, "seed": 1}, headers=headers)
        assert ran.status_code == 200 and set(ran.json()["variants"]) == {"unified", "no_reliability", "no_gate", "no_lab_rule_out", "legacy", "logistic"}

        everything = (await doctor_client.post("/api/v1/dev/console/switches", json={"preset": "everything_on"}, headers=headers)).json()
        assert everything["switches"]["engine"] is True and everything["switches"]["triage_mode"] == "on"
        assert everything["website"]["question_ranking"] is True
        website_only = (await doctor_client.post("/api/v1/dev/console/switches", json={"preset": "website_only"}, headers=headers)).json()
        assert website_only["switches"]["triage_mode"] == "shadow" and website_only["website"]["panels"]["doctor_evidence"] is True
        back = (await doctor_client.post("/api/v1/dev/console/switches", json={"preset": "defaults"}, headers=headers)).json()
        assert back["changed_from_default"] == [] and not (tmp_path / "switches.json").exists()


@pytest.mark.asyncio
async def test_switching_the_engine_off_returns_the_application_to_its_former_behaviour(tmp_path, monkeypatch):
    """The promise of the master switch, end to end: off, every trace of the engine disappears."""
    from backend.app.services import engine_switches

    monkeypatch.setenv("MENOCARE_SWITCHES_FILE", str(tmp_path / "switches.json"))
    engine_switches.forget()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    tag = uuid4().hex[:10]
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        reg = await c.post("/api/v1/auth/register", json={
            "email": f"sw_pat_{tag}@menocare.com", "password": "Password123#Secure", "full_name": "Switch Patient",
            "role": "patient", "birth_year": 1981, "straw_stage": "early_transition"})
        headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
        differential = (await c.get("/api/v1/analytics/differential", headers=headers)).json()
        assert "unified_state" in differential
        for path in ("unified-state", "stage", "forecast", "question-plan"):
            assert (await c.get(f"/api/v1/analytics/{path}", headers=headers)).status_code == 200, path

        engine_switches.update({"engine": False})
        differential = (await c.get("/api/v1/analytics/differential", headers=headers)).json()
        assert "unified_state" not in differential, "the legacy response, exactly as before the engine"
        for path in ("unified-state", "stage", "forecast", "question-plan"):
            assert (await c.get(f"/api/v1/analytics/{path}", headers=headers)).status_code == 404, path
        assert (await c.get("/api/v1/features")).json()["engine"] is False
        queue = await c.get("/api/v1/triage/queue", headers=headers)
        assert queue.status_code in (401, 403)

        engine_switches.update({"engine": True, "panel_patient_note": False, "forecast": False})
        features = (await c.get("/api/v1/features")).json()
        assert features["engine"] is True and features["panels"]["patient_note"] is False
        assert features["panels"]["patient_outlook"] is False, "the outlook card cannot show without the forecast"
        assert (await c.get("/api/v1/analytics/forecast", headers=headers)).status_code == 404
        assert (await c.get("/api/v1/analytics/unified-state", headers=headers)).status_code == 200


@pytest.mark.asyncio
async def test_component_switches_change_how_the_engine_processes_data(tmp_path, monkeypatch):
    from backend.app.analytics.unified_engine import EngineOptions, UnifiedClinicalEngine
    from backend.app.services import engine_switches

    monkeypatch.setenv("MENOCARE_SWITCHES_FILE", str(tmp_path / "switches.json"))
    engine_switches.forget()
    records = history(125, value=lambda o, d: 1 + (o % 2), skip=lambda o, d: o < 25)   # screening paused
    labs = [{"analyte_name": "TSH", "numeric_value": 2.0, "unit": "", "report_date": TODAY.isoformat()}]
    bundle = make_bundle(records, lab_observations=labs, amenorrhea_days=400, straw_stage="early_postmenopause")

    full = UnifiedClinicalEngine.evaluate_patient(bundle, options=EngineOptions(**engine_switches.option_values()))
    thyroid = next(c for c in full.conditions if c.code == "THYROID_HYPO")
    iron = next(c for c in full.conditions if c.code == "IRON_DEFICIENCY_ANEMIA")
    assert full.reliability.gate in ("paused", "locked") and thyroid.status == "ruled_out_for_now"
    assert iron.prior_basis == "periods stopped" and full.stage["data_stage"] is not None

    engine_switches.update({"gate": False, "lab_rule_out": False, "lab_facts_while_paused": False, "period_priors": False, "stage_estimation": False})
    stripped = UnifiedClinicalEngine.evaluate_patient(bundle, options=EngineOptions(**engine_switches.option_values()))
    assert stripped.reliability.gate == "open" and stripped.reliability.r > 0, "with the gate off, evidence carries weight"
    assert next(c for c in stripped.conditions if c.code == "THYROID_HYPO").status != "ruled_out_for_now"
    assert next(c for c in stripped.conditions if c.code == "IRON_DEFICIENCY_ANEMIA").prior_basis == "all women aged 40-59"
    assert stripped.stage["data_stage"] is None and stripped.stage["applicability"] == "switched_off"
    assert stripped.to_dict()["options"] == {"gate": False, "lab_rule_out": False, "lab_facts_while_paused": False,
                                             "period_priors": False, "stage_estimation": False, "feedback_summary": True,
                                             "fitted_weights": True, "reliability_factors_off": []}

    engine_switches.update({"factor_backfill": False, "factor_straight_lining": False, "factor_flare_only": False})
    assert EngineOptions(**engine_switches.option_values()).disabled_factors == ("flare_only", "backfill", "straight_lining")
    assert UnifiedClinicalEngine.evaluate_patient(bundle).to_dict()["options"]["gate"] is True, "no options: the full model"


@pytest.mark.asyncio
async def test_unknown_patient_is_a_clear_error(client):
    bad = await client.post("/api/v1/dev/console/evaluate", json={"spec": {"kind": "scenario", "name": "nope"}})
    assert bad.status_code == 422 and "Unknown patient" in bad.json()["detail"]
    stray = await client.post("/api/v1/dev/console/evaluate", json={"spec": {"kind": "scenario", "name": "healthy_daily"}, "parts_off": ["nonsense"]})
    assert stray.status_code == 200 and stray.json()["variants"] == {}
