"""Tests for Phase 7 Modular Dashboard Layout Persistence & Validation."""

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
    full_name: str = "Builder User",
    role: str = "patient",
) -> dict:
    payload = {
        "email": email,
        "password": "Password123!",
        "full_name": full_name,
        "role": role,
    }
    if role == "patient":
        payload["birth_year"] = 1978
        payload["straw_stage"] = "early_transition"
    else:
        payload["license_number"] = "LIC-5511"
        payload["clinic_name"] = "Care Clinic"

    reg = await client.post("/api/v1/auth/register", json=payload)
    assert reg.status_code in (200, 201), reg.text
    login = await client.post("/api/v1/auth/login", json={"email": email, "password": "Password123!"})
    assert login.status_code == 200, login.text
    return login.json()


@pytest.mark.asyncio
async def test_phase7_layout_validation_persistence_and_reset():
    await _ensure_tables()
    suffix = uuid.uuid4().hex[:8]
    p1_email = f"p7_a_{suffix}@example.com"
    doc_email = f"p7_d_{suffix}@example.com"

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        p1 = await _register_and_login(client, p1_email, full_name="Ananya Roy")
        doc = await _register_and_login(client, doc_email, full_name="Dr. Sen", role="doctor")
        h1 = {"Authorization": f"Bearer {p1['access_token']}"}
        h_doc = {"Authorization": f"Bearer {doc['access_token']}"}

        # 1. Default layout returned for new patient
        res = await client.get("/api/v1/patients/dashboard-layout", headers=h1)
        assert res.status_code == 200
        default_layout = res.json()
        assert default_layout["version"] == 1
        assert default_layout["items"][0]["component_id"] == "greeting_today"
        assert default_layout["items"][1]["component_id"] == "current_health_status"

        # 2. Reject unknown component ID
        bad_comp = dict(default_layout)
        bad_comp["items"] = list(default_layout["items"]) + [
            {"instance_id": "bad", "component_id": "evil_script", "size": "S", "view": "chart", "config": {}}
        ]
        assert (await client.put("/api/v1/patients/dashboard-layout", headers=h1, json=bad_comp)).status_code == 422

        # 3. Reject unsupported size ("XL")
        bad_size = {
            "version": 1,
            "items": [
                it if it["component_id"] != "mood_energy" else {**it, "size": "XL"}
                for it in default_layout["items"]
            ],
        }
        assert (await client.put("/api/v1/patients/dashboard-layout", headers=h1, json=bad_size)).status_code == 422

        # 4. Reject removing mandatory component (current_health_status)
        missing_req = {
            "version": 1,
            "items": [it for it in default_layout["items"] if it["component_id"] != "current_health_status"],
        }
        assert (await client.put("/api/v1/patients/dashboard-layout", headers=h1, json=missing_req)).status_code == 422

        # 4b. Allow removing optional components (next_steps, todays_checkin, important_observations)
        removed_opt = {
            "version": 1,
            "items": [
                it
                for it in default_layout["items"]
                if it["component_id"] not in ("next_steps", "todays_checkin")
            ],
        }
        assert (await client.put("/api/v1/patients/dashboard-layout", headers=h1, json=removed_opt)).status_code == 200

        # 5. Reject duplicating non-multi-instance component (sleep_recovery)
        dup_single = {
            "version": 1,
            "items": list(default_layout["items"])
            + [{"instance_id": "sleep_2", "component_id": "sleep_recovery", "size": "S", "view": "summary", "config": {}}],
        }
        assert (await client.put("/api/v1/patients/dashboard-layout", headers=h1, json=dup_single)).status_code == 422

        # 6. Allow adding second symptom_trends instance + switching view to summary + Free Move coordinates
        custom = {
            "version": 1,
            "layout_mode": "free",
            "items": [
                it if it["component_id"] != "sleep_recovery" else {**it, "view": "summary", "size": "M", "x": 51.0, "y": 140}
                for it in default_layout["items"]
            ]
            + [
                {
                    "instance_id": "symptom_trends_sleep",
                    "component_id": "symptom_trends",
                    "size": "M",
                    "view": "summary",
                    "config": {"symptom_code": "SL_SQ", "period": 7},
                    "x": 0.0,
                    "y": 420,
                }
            ],
        }
        saved = await client.put("/api/v1/patients/dashboard-layout", headers=h1, json=custom)
        assert saved.status_code == 200

        # 7. Survives logout / login (including layout_mode='free' and x/y coordinates)
        relogin = await client.post("/api/v1/auth/login", json={"email": p1_email, "password": "Password123!"})
        fresh_h = {"Authorization": f"Bearer {relogin.json()['access_token']}"}
        loaded = (await client.get("/api/v1/patients/dashboard-layout", headers=fresh_h)).json()
        assert loaded["layout_mode"] == "free"
        assert any(i["instance_id"] == "symptom_trends_sleep" for i in loaded["items"])
        sleep_item = next(i for i in loaded["items"] if i["component_id"] == "sleep_recovery")
        assert sleep_item["view"] == "summary"
        assert sleep_item["size"] == "M"
        assert sleep_item["x"] == 51.0
        assert sleep_item["y"] == 140

        # 8. Reset restores default
        reset = await client.post("/api/v1/patients/dashboard-layout/reset", headers=fresh_h)
        assert reset.status_code == 200
        assert not any(i["instance_id"] == "symptom_trends_sleep" for i in reset.json()["items"])

        # 9. Doctor cannot access patient layout endpoint
        assert (await client.get("/api/v1/patients/dashboard-layout", headers=h_doc)).status_code == 403

        # 10. Custom freeform resize dimensions persist and invalid dimensions are rejected
        resized_payload = {
            "version": 1,
            "layout_mode": "free",
            "items": [
                {
                    **item,
                    **(
                        {
                            "width_units": 8,
                            "height_units": 16,
                            "size_preset": "custom",
                        }
                        if item["instance_id"] == "sleep_recovery"
                        else {}
                    ),
                }
                for item in reset.json()["items"]
            ],
        }
        r_resized = await client.put("/api/v1/patients/dashboard-layout", headers=fresh_h, json=resized_payload)
        assert r_resized.status_code == 200
        saved_sleep = next(i for i in r_resized.json()["items"] if i["instance_id"] == "sleep_recovery")
        assert saved_sleep["width_units"] == 8
        assert saved_sleep["height_units"] == 16
        assert saved_sleep["size_preset"] == "custom"

        bad_dim = {
            "version": 1,
            "items": [{**reset.json()["items"][0], "width_units": -2, "height_units": 999}],
        }
        assert (await client.put("/api/v1/patients/dashboard-layout", headers=fresh_h, json=bad_dim)).status_code == 422
