"""Tests for Phase 2 (Adaptive Personalisation) and Phase 3 (Health Journey, Journal, Milestones, Bookmarks, Reflection)."""

import uuid
from datetime import date, timedelta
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
    full_name: str = "Test Patient",
    role: str = "patient",
) -> dict:
    payload = {
        "email": email,
        "password": "Password123!",
        "full_name": full_name,
        "role": role,
    }
    if role == "patient":
        payload["birth_year"] = 1979
        payload["straw_stage"] = "early_transition"
    else:
        payload["license_number"] = "LIC-7711"
        payload["clinic_name"] = "Care Clinic"

    reg = await client.post("/api/v1/auth/register", json=payload)
    assert reg.status_code in (200, 201), reg.text
    login = await client.post("/api/v1/auth/login", json={"email": email, "password": "Password123!"})
    assert login.status_code == 200, login.text
    return login.json()


def _daily_payload(d: date, hf: int = 2, sleep: int = 3, bleeding: str = "none"):
    return {
        "assessment_date": d.isoformat(),
        "responses": [
            {"question_code": "VM_HF", "intensity": hf, "frequency_count": hf},
            {"question_code": "VM_NS", "intensity": 1, "frequency_count": 1},
            {"question_code": "SL_SQ", "intensity": sleep, "frequency_count": 0},
            {"question_code": "PS_MD", "intensity": 1, "frequency_count": 0},
            {"question_code": "PS_AX", "intensity": 1, "frequency_count": 0},
            {"question_code": "PH_FT", "intensity": 2, "frequency_count": 0},
        ],
        "bleeding_status": bleeding,
        "pelvic_pain_intensity": 1 if bleeding != "none" else 0,
    }


@pytest.mark.asyncio
async def test_phase2_section_ordering_validation_and_clinical_invariance():
    await _ensure_tables()
    suffix = uuid.uuid4().hex[:8]
    email = f"p2_{suffix}@example.com"

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        auth = await _register_and_login(client, email, full_name="Kavita Sen")
        headers = {"Authorization": f"Bearer {auth['access_token']}"}

        # Submit 4 days of check-ins
        today = date.today()
        for i in range(4):
            r = await client.post(
                "/api/v1/assessments/daily",
                headers=headers,
                json=_daily_payload(today - timedelta(days=i)),
            )
            assert r.status_code in (200, 201), r.text

        ov_before = await client.get("/api/v1/analytics/patient-overview?days=30", headers=headers)
        assert ov_before.status_code == 200
        burden_before = ov_before.json()["overall_summary"]["avg_daily_burden"]

        # Reject fixed section in hidden_secondary_sections & invalid identifiers
        bad_hide = await client.put(
            "/api/v1/patients/personalisation",
            headers=headers,
            json={"hidden_secondary_sections": ["current_status"]},
        )
        assert bad_hide.status_code == 422

        bad_order = await client.put(
            "/api/v1/patients/personalisation",
            headers=headers,
            json={"dashboard_section_order": ["nonexistent_card"]},
        )
        assert bad_order.status_code == 422

        # Valid secondary ordering, hiding, priorities, and reporting period
        upd = await client.put(
            "/api/v1/patients/personalisation",
            headers=headers,
            json={
                "health_priorities": ["sleep", "hot_flashes_night_sweats"],
                "explanation_style": "detailed",
                "default_reporting_period": 60,
                "hidden_secondary_sections": ["health_at_a_glance"],
                "dashboard_section_order": [
                    "current_status",
                    "doctor_pattern",
                    "next_steps",
                    "patterns_and_concentration",
                    "symptom_trend",
                    "strongest_symptoms",
                    "health_at_a_glance",
                ],
            },
        )
        assert upd.status_code == 200
        body = upd.json()
        assert body["hidden_secondary_sections"] == ["health_at_a_glance"]
        assert body["default_reporting_period"] == 60
        assert body["dashboard_section_order"][3] == "patterns_and_concentration"

        # Clinical burden calculation must remain unchanged
        ov_after = await client.get("/api/v1/analytics/patient-overview?days=30", headers=headers)
        assert ov_after.status_code == 200
        assert ov_after.json()["overall_summary"]["avg_daily_burden"] == burden_before


@pytest.mark.asyncio
async def test_phase3_empty_patient_and_journey_lifecycle():
    await _ensure_tables()
    suffix = uuid.uuid4().hex[:8]
    p1_email = f"p3_a_{suffix}@example.com"
    p2_email = f"p3_b_{suffix}@example.com"
    doc_email = f"p3_d_{suffix}@example.com"

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        p1 = await _register_and_login(client, p1_email, full_name="Neha Patel")
        p2 = await _register_and_login(client, p2_email, full_name="Other Patient")
        doc = await _register_and_login(client, doc_email, full_name="Dr. Kapoor", role="doctor")

        h1 = {"Authorization": f"Bearer {p1['access_token']}"}
        h2 = {"Authorization": f"Bearer {p2['access_token']}"}
        h_doc = {"Authorization": f"Bearer {doc['access_token']}"}

        # 1. Empty state for new patient
        tl_empty = await client.get("/api/v1/journey/timeline", headers=h1)
        assert tl_empty.status_code == 200
        assert tl_empty.json()["total"] == 0

        ms_empty = await client.get("/api/v1/journey/milestones", headers=h1)
        assert ms_empty.status_code == 200
        assert ms_empty.json() == []

        ref_empty = await client.get("/api/v1/journey/reflection?days=7", headers=h1)
        assert ref_empty.status_code == 200
        assert ref_empty.json()["sufficient_data"] is False
        assert ref_empty.json()["data_caveat"] is not None

        # 2. Create 7 days of check-ins (including a cycle day) + medication + goal + journal note
        today = date.today()
        for i in range(7):
            bleed = "light" if i == 2 else "none"
            r = await client.post(
                "/api/v1/assessments/daily",
                headers=h1,
                json=_daily_payload(today - timedelta(days=i), bleeding=bleed),
            )
            assert r.status_code in (200, 201), r.text

        note_res = await client.post(
            "/api/v1/journey/journal",
            headers=h1,
            json={
                "title": "Woke up several times",
                "body": "Felt warm around 2am.",
                "entry_date": today.isoformat(),
                "category": "sleep",
            },
        )
        assert note_res.status_code == 201
        note_id = note_res.json()["id"]

        # Edit journal note
        edit_note = await client.patch(
            f"/api/v1/journey/journal/{note_id}",
            headers=h1,
            json={"title": "Woke up several times (updated)"},
        )
        assert edit_note.status_code == 200
        assert edit_note.json()["title"] == "Woke up several times (updated)"

        # Complete a personal goal -> triggers milestone
        g_res = await client.post(
            "/api/v1/patients/goals",
            headers=h1,
            json={"title": "Understand my sleep patterns"},
        )
        assert g_res.status_code == 201
        await client.patch(
            f"/api/v1/patients/goals/{g_res.json()['id']}",
            headers=h1,
            json={"status": "completed"},
        )

        # 3. Idempotent milestones check (call twice, no duplicates)
        ms1 = await client.get("/api/v1/journey/milestones", headers=h1)
        ms2 = await client.get("/api/v1/journey/milestones", headers=h1)
        assert ms1.status_code == 200
        keys1 = [m["milestone_key"] for m in ms1.json()]
        keys2 = [m["milestone_key"] for m in ms2.json()]
        assert keys1 == keys2
        assert "first_checkin" in keys1
        assert "seven_recorded_days" in keys1
        assert "first_journal_note" in keys1
        assert "first_completed_goal" in keys1

        # 4. Saved Insights CRUD
        bm = await client.post(
            "/api/v1/journey/saved-insights",
            headers=h1,
            json={
                "item_type": "article",
                "ref_id": "sleep-hygiene-guide",
                "title": "Sleep & Night Sweats Guide",
                "category": "sleep",
                "personal_note": "Ask doctor about cooling strategies",
            },
        )
        assert bm.status_code == 201
        bm_id = bm.json()["id"]

        bm_list = await client.get("/api/v1/journey/saved-insights", headers=h1)
        assert bm_list.status_code == 200
        assert len(bm_list.json()) == 1

        # 5. Timeline pagination & category filtering
        tl_page1 = await client.get("/api/v1/journey/timeline?limit=5&offset=0", headers=h1)
        assert tl_page1.status_code == 200
        p1_data = tl_page1.json()
        assert len(p1_data["items"]) == 5
        assert p1_data["has_more"] is True
        assert p1_data["total"] > 5

        tl_cycle = await client.get("/api/v1/journey/timeline?category=cycle", headers=h1)
        assert tl_cycle.status_code == 200
        cycle_items = tl_cycle.json()["items"]
        assert any(i["is_estimated"] is True for i in cycle_items)
        assert any(i["is_estimated"] is False and i["source_type"] == "patient_recorded" for i in cycle_items)

        # 6. Weekly Reflection with sufficient data & toggle off
        ref_ok = await client.get("/api/v1/journey/reflection?days=7", headers=h1)
        assert ref_ok.status_code == 200
        assert ref_ok.json()["enabled"] is True
        assert ref_ok.json()["sufficient_data"] is True
        assert ref_ok.json()["completed_days"] == 7

        await client.put(
            "/api/v1/patients/personalisation",
            headers=h1,
            json={"weekly_reflections_enabled": False},
        )
        ref_off = await client.get("/api/v1/journey/reflection?days=7", headers=h1)
        assert ref_off.status_code == 200
        assert ref_off.json()["enabled"] is False

        # 7. Cross-patient isolation & doctor privacy
        assert (await client.get("/api/v1/journey/journal", headers=h2)).json() == []
        assert (await client.patch(f"/api/v1/journey/journal/{note_id}", headers=h2, json={"title": "x"})).status_code == 404
        assert (await client.delete(f"/api/v1/journey/journal/{note_id}", headers=h2)).status_code == 404
        assert (await client.delete(f"/api/v1/journey/saved-insights/{bm_id}", headers=h2)).status_code == 404

        assert (await client.get("/api/v1/journey/journal", headers=h_doc)).status_code == 403
        assert (await client.get("/api/v1/journey/timeline", headers=h_doc)).status_code == 403
