"""API integration for the unified state: additive exposure, one clock across entry points,
and read-only reconciliation of open alerts."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.database import Base, engine
from backend.app.main import app
from backend.app.models import AnomalyAlert, PatientProfile, User

CORE_CODES = ("VM_HF", "VM_NS", "SL_SQ", "PS_MD", "PS_AX", "PH_FT")
LEGACY_DIFFERENTIAL_KEYS = {
    "patient_id", "straw_stage", "screenings", "verified_labs_used", "eligibility", "continuity",
    "clinical_context", "suggested_workups", "suppressed_rules", "confounder_notes", "lab_audit",
    "total_recorded_days", "required_observation_days", "is_eligible_for_differential",
}


@pytest.mark.asyncio
async def test_unified_state_is_additive_consistent_across_endpoints_and_reconciles_alerts():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    email = f"unified_{uuid4().hex[:10]}@menocare.com"
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        reg = await client.post(
            "/api/v1/auth/register",
            json={
                "email": email,
                "password": "Password123#Secure",
                "full_name": "Unified State Patient",
                "role": "patient",
                "birth_year": 1981,
                "straw_stage": "early_transition",
            },
        )
        assert reg.status_code == 201, reg.text
        headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

        # 35 check-ins typed in today for the past 35 days. Everything older than 72 hours is a
        # backfill, so only four days count plus the three-day allowance: the gate stays shut.
        today = date.today()
        for offset in range(34, -1, -1):
            day = today - timedelta(days=offset)
            values = {"VM_HF": 1, "VM_NS": 1, "SL_SQ": 1, "PS_MD": 1, "PS_AX": 1, "PH_FT": 3 if offset >= 5 else 1}
            resp = await client.post(
                "/api/v1/assessments/daily",
                headers=headers,
                json={
                    "assessment_date": day.isoformat(),
                    "responses": [
                        {"question_code": code, "intensity": values[code], "frequency_count": 0}
                        for code in CORE_CODES
                    ],
                    "bleeding_status": "none",
                    "duration_days": 0,
                    "has_clots": False,
                    "pelvic_pain_intensity": 0,
                },
            )
            assert resp.status_code in (200, 201), resp.text

        # The backfill guard uses the real clock, so the expectation is derived from it rather
        # than hard-coded (a check-in is "on time" when submitted within 72 hours of its day).
        now_utc = datetime.now(timezone.utc)
        prospective = sum(
            1 for offset in range(35)
            if now_utc - datetime.combine(today - timedelta(days=offset), datetime.min.time(), tzinfo=timezone.utc)
            <= timedelta(hours=72)
        )
        expected_gate = prospective + min(35 - prospective, 3)

        client_date = today.isoformat()
        differential = await client.get(
            f"/api/v1/analytics/differential?client_date={client_date}", headers=headers
        )
        assert differential.status_code == 200, differential.text
        body = differential.json()
        assert LEGACY_DIFFERENTIAL_KEYS <= set(body), "no legacy key may disappear"
        assert set(body) - LEGACY_DIFFERENTIAL_KEYS == {"unified_state"}, "exactly one key is added"
        assert "rule_evaluations" in body["clinical_context"]

        unified = await client.get(
            f"/api/v1/analytics/unified-state?client_date={client_date}", headers=headers
        )
        assert unified.status_code == 200, unified.text
        payload = unified.json()
        assert payload["as_of"] == client_date and payload["as_of_source"] == "client_date"
        assert payload["unified_state"] == body["unified_state"], (
            "the same patient on the same date must get the same state from both entry points"
        )

        state = payload["unified_state"]
        assert state["schema_version"] == "1.0.0" and state["as_of"] == client_date
        assert state["probability_status"] == "uncalibrated_evidence_score"
        assert state["degraded"] is False and state["stage_errors"] == {}
        assert [c["code"] for c in state["conditions"]] and len(state["conditions"]) == 15
        for c in state["conditions"]:
            assert {"prior_logit", "symptom_logit", "objective_logit", "lab_logit", "posterior_logit",
                    "band_low", "band_high", "status", "attribution", "prior_source"} <= set(c)

        reliability = state["reliability"]
        assert reliability["gate"] == "locked" and reliability["r"] == 0.0
        assert reliability["gate_count_days"] == expected_gate, "the on-time days plus the three-day allowance"
        assert reliability["factors"]["backfill"] == 0.5, "almost entirely recalled: the half-weight floor"
        assert reliability["legacy_multiplier"] == 0.922
        # The legacy continuity check alone reads "open" here (it counts raw days); the capped
        # count is the real gate, which is why the legacy engines and the unified engine agree.
        assert reliability["legacy_continuity_gate"] == "open"
        assert body["continuity"]["screening_gate"] == "open"
        assert body["eligibility"]["is_eligible"] is False and body["is_eligible_for_differential"] is False
        assert state["patient_summary"]["key"] == "keep_logging"
        assert state["alert_reconciliation"] == {"open_alerts_considered": 0, "recommended_resolutions": []}

        # Two alerts a clinician has not closed: a chronic one that current evidence no longer
        # supports, and a red flag. Only the chronic one may be recommended for closure.
        async with AsyncSession(engine, expire_on_commit=False) as session:
            patient_id = (
                await session.execute(
                    select(PatientProfile.id).join(User, PatientProfile.user_id == User.id).where(User.email == email)
                )
            ).scalar_one()
            session.add_all([
                AnomalyAlert(
                    patient_id=patient_id, trigger_type="disease_pattern", condition_code="THYROID_HYPO",
                    condition_name="Potential Hypothyroidism", confidence_score=70.0, severity_level="warning",
                    description="Clinical pattern detected.", recommended_action="Schedule an appointment.",
                ),
                AnomalyAlert(
                    patient_id=patient_id, trigger_type="red_flag", condition_code="RED_CHEST",
                    condition_name="Severe Palpitations with Chest Pain or Dyspnea", confidence_score=95.0,
                    severity_level="emergency", description="Chest pain reported.",
                    recommended_action="Seek emergency care.",
                ),
            ])
            await session.commit()

        again = await client.get(
            f"/api/v1/analytics/unified-state?client_date={client_date}", headers=headers
        )
        reconciliation = again.json()["unified_state"]["alert_reconciliation"]
        assert reconciliation["open_alerts_considered"] == 2
        assert [r["condition_code"] for r in reconciliation["recommended_resolutions"]] == ["THYROID_HYPO"]
        assert again.json()["unified_state"]["tier_a"] == [], "a stored alert is history; Tier A is judged live"

        # The reports endpoint returns the unified state to the caller only: the stored report
        # and the AI narrative keep the payload they had before.
        report = await client.post("/api/v1/reports/generate?days=30", headers=headers)
        assert report.status_code == 200, report.text
        report_body = report.json()
        assert report_body["unified_state"]["schema_version"] == "1.0.0"
        assert report_body["unified_state"]["patient_id"] == state["patient_id"]
        assert "unified_state" not in report_body["analytical_payload"]

        bad = await client.get("/api/v1/analytics/unified-state?client_date=not-a-date", headers=headers)
        assert bad.status_code == 422
        denied = await client.get("/api/v1/analytics/unified-state")
        assert denied.status_code in (401, 403)
