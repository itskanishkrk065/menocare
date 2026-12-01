"""Tests for Phase 1 Personal Health Profile, Priorities, Goals & Preferences."""

import uuid
import pytest
from httpx import AsyncClient, ASGITransport

from backend.app.core.database import engine, Base, ensure_schema_migrations
from backend.app.main import app


async def _ensure_tables():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await ensure_schema_migrations(conn)


async def _register_and_login(
    client: AsyncClient,
    email: str,
    password: str = "StrongPass123!",
    full_name: str = "Maya Lin",
    role: str = "patient",
) -> dict:
    reg_payload = {
        "email": email,
        "password": password,
        "full_name": full_name,
        "role": role,
    }
    if role == "patient":
        reg_payload["birth_year"] = 1978
        reg_payload["straw_stage"] = "early_transition"
    else:
        reg_payload["license_number"] = "LIC-9988"
        reg_payload["clinic_name"] = "MenoCare Clinic"

    reg = await client.post("/api/v1/auth/register", json=reg_payload)
    assert reg.status_code in (200, 201), reg.text

    login = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert login.status_code == 200, login.text
    return login.json()


@pytest.mark.asyncio
async def test_new_patient_defaults_and_priorities_limit():
    await _ensure_tables()
    suffix = uuid.uuid4().hex[:8]
    email = f"pers_a_{suffix}@example.com"

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        auth = await _register_and_login(client, email, full_name="Anita Rao")
        headers = {"Authorization": f"Bearer {auth['access_token']}"}

        # 1. New patient with no preferences gets clean defaults
        res = await client.get("/api/v1/patients/personalisation", headers=headers)
        assert res.status_code == 200
        data = res.json()
        assert data["full_name"] == "Anita Rao"
        assert data["health_priorities"] == []
        assert data["explanation_style"] == "concise"
        assert data["default_reporting_period"] == 30
        assert data["language"] == "en"
        assert len(data["dashboard_section_order"]) == 7

        # 2. Add up to 3 priorities
        upd = await client.put(
            "/api/v1/patients/personalisation",
            headers=headers,
            json={"health_priorities": ["sleep", "hot_flashes_night_sweats", "fatigue_energy"]},
        )
        assert upd.status_code == 200
        assert upd.json()["health_priorities"] == ["sleep", "hot_flashes_night_sweats", "fatigue_energy"]

        # 3. Attempting to select > 3 priorities fails validation (422)
        too_many = await client.put(
            "/api/v1/patients/personalisation",
            headers=headers,
            json={
                "health_priorities": [
                    "sleep",
                    "hot_flashes_night_sweats",
                    "fatigue_energy",
                    "mood_wellbeing",
                ]
            },
        )
        assert too_many.status_code == 422

        # 4. Remove a priority
        removed = await client.put(
            "/api/v1/patients/personalisation",
            headers=headers,
            json={"health_priorities": ["sleep", "fatigue_energy"]},
        )
        assert removed.status_code == 200
        assert removed.json()["health_priorities"] == ["sleep", "fatigue_energy"]


@pytest.mark.asyncio
async def test_goals_crud_preferences_and_persistence_across_login():
    await _ensure_tables()
    suffix = uuid.uuid4().hex[:8]
    email = f"pers_b_{suffix}@example.com"

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        auth = await _register_and_login(client, email, full_name="Priya Nair")
        headers = {"Authorization": f"Bearer {auth['access_token']}"}

        # Create goal
        g_res = await client.post(
            "/api/v1/patients/goals",
            headers=headers,
            json={
                "title": "Understand my sleep patterns",
                "description": "Note evening routines and night sweats.",
                "review_date": "2026-12-20",
            },
        )
        assert g_res.status_code == 201
        goal = g_res.json()
        assert goal["status"] == "active"
        assert goal["review_date"] == "2026-12-20"

        # Complete goal
        comp = await client.patch(
            f"/api/v1/patients/goals/{goal['id']}",
            headers=headers,
            json={"status": "completed"},
        )
        assert comp.status_code == 200
        assert comp.json()["status"] == "completed"
        assert comp.json()["completed_at"] is not None

        # Update preferences (valid & invalid)
        bad_pref = await client.put(
            "/api/v1/patients/personalisation",
            headers=headers,
            json={"language": "fr"},
        )
        assert bad_pref.status_code == 422

        good_pref = await client.put(
            "/api/v1/patients/personalisation",
            headers=headers,
            json={
                "preferred_display_name": "Priya",
                "explanation_style": "detailed",
                "default_reporting_period": 60,
                "language": "en",
                "dashboard_section_order": [
                    "next_steps",
                    "current_status",
                    "doctor_pattern",
                    "symptom_trend",
                    "health_at_a_glance",
                    "strongest_symptoms",
                    "patterns_and_concentration",
                ],
            },
        )
        assert good_pref.status_code == 200

        # Simulate logout + fresh login
        relogin = await client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "StrongPass123!"},
        )
        assert relogin.status_code == 200
        fresh_headers = {"Authorization": f"Bearer {relogin.json()['access_token']}"}

        pers_after = await client.get("/api/v1/patients/personalisation", headers=fresh_headers)
        assert pers_after.status_code == 200
        p_data = pers_after.json()
        assert p_data["preferred_display_name"] == "Priya"
        assert p_data["explanation_style"] == "detailed"
        assert p_data["default_reporting_period"] == 60
        assert p_data["dashboard_section_order"][0] == "next_steps"

        goals_after = await client.get("/api/v1/patients/goals", headers=fresh_headers)
        assert goals_after.status_code == 200
        assert len(goals_after.json()) == 1
        assert goals_after.json()[0]["status"] == "completed"


@pytest.mark.asyncio
async def test_patient_isolation_and_doctor_privacy():
    await _ensure_tables()
    suffix = uuid.uuid4().hex[:8]
    p1_email = f"iso_p1_{suffix}@example.com"
    p2_email = f"iso_p2_{suffix}@example.com"
    doc_email = f"iso_doc_{suffix}@example.com"

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        p1 = await _register_and_login(client, p1_email, full_name="Patient One")
        p2 = await _register_and_login(client, p2_email, full_name="Patient Two")
        doc = await _register_and_login(client, doc_email, full_name="Dr. Meera", role="doctor")

        h1 = {"Authorization": f"Bearer {p1['access_token']}"}
        h2 = {"Authorization": f"Bearer {p2['access_token']}"}
        h_doc = {"Authorization": f"Bearer {doc['access_token']}"}

        # Patient 1 creates a private goal
        g1 = await client.post(
            "/api/v1/patients/goals",
            headers=h1,
            json={"title": "Private personal goal"},
        )
        assert g1.status_code == 201
        goal_id = g1.json()["id"]

        # Patient 2 cannot see, patch, or delete Patient 1's goal
        list2 = await client.get("/api/v1/patients/goals", headers=h2)
        assert list2.status_code == 200
        assert all(g["id"] != goal_id for g in list2.json())

        patch2 = await client.patch(
            f"/api/v1/patients/goals/{goal_id}",
            headers=h2,
            json={"title": "Tampered"},
        )
        assert patch2.status_code == 404

        del2 = await client.delete(f"/api/v1/patients/goals/{goal_id}", headers=h2)
        assert del2.status_code == 404

        # Doctor cannot access patient personalisation or personal goals endpoints
        doc_pers = await client.get("/api/v1/patients/personalisation", headers=h_doc)
        assert doc_pers.status_code == 403

        doc_goals = await client.get("/api/v1/patients/goals", headers=h_doc)
        assert doc_goals.status_code == 403
