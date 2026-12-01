"""Tests for Phase 4 (Care Companion & Doctor Prep) and Phase 5 (Visual & Accessibility Preferences)."""

import uuid
from datetime import date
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
    full_name: str = "Test User",
    role: str = "patient",
) -> dict:
    payload = {
        "email": email,
        "password": "Password123!",
        "full_name": full_name,
        "role": role,
    }
    if role == "patient":
        payload["birth_year"] = 1977
        payload["straw_stage"] = "late_transition"
    else:
        payload["license_number"] = "LIC-8844"
        payload["clinic_name"] = "MenoCare Clinic"

    reg = await client.post("/api/v1/auth/register", json=payload)
    assert reg.status_code in (200, 201), reg.text
    login = await client.post("/api/v1/auth/login", json={"email": email, "password": "Password123!"})
    assert login.status_code == 200, login.text
    return login.json()


@pytest.mark.asyncio
async def test_phase4_questions_prep_privacy_and_explicit_sharing():
    await _ensure_tables()
    suffix = uuid.uuid4().hex[:8]
    p1_email = f"p4_a_{suffix}@example.com"
    p2_email = f"p4_b_{suffix}@example.com"
    doc_email = f"p4_d_{suffix}@example.com"

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        p1 = await _register_and_login(client, p1_email, full_name="Sunita Verma")
        p2 = await _register_and_login(client, p2_email, full_name="Other Patient")
        doc = await _register_and_login(client, doc_email, full_name="Dr. Iyer", role="doctor")

        h1 = {"Authorization": f"Bearer {p1['access_token']}"}
        h2 = {"Authorization": f"Bearer {p2['access_token']}"}
        h_doc = {"Authorization": f"Bearer {doc['access_token']}"}

        # 1. No upcoming appointment & no doctor link initially
        ov = await client.get("/api/v1/care-companion/overview", headers=h1)
        assert ov.status_code == 200
        assert ov.json()["appointments"] == []
        assert ov.json()["linked_doctor"] is None

        # 2. Create two journal entries (only 1 will be explicitly selected)
        j1 = (
            await client.post(
                "/api/v1/journey/journal",
                headers=h1,
                json={"title": "Shareable note", "body": "Woke at 3am", "entry_date": date.today().isoformat()},
            )
        ).json()
        j2 = (
            await client.post(
                "/api/v1/journey/journal",
                headers=h1,
                json={"title": "Private note", "body": "Keep this private", "entry_date": date.today().isoformat()},
            )
        ).json()

        # 3. Create, edit, discuss, reopen question
        q_res = await client.post(
            "/api/v1/care-companion/questions",
            headers=h1,
            json={
                "title": "Why am I waking up frequently?",
                "category": "sleep",
                "source_type": "journal",
                "journal_entry_id": j1["id"],
            },
        )
        assert q_res.status_code == 201
        qid = q_res.json()["id"]

        disc = await client.patch(
            f"/api/v1/care-companion/questions/{qid}",
            headers=h1,
            json={"status": "discussed"},
        )
        assert disc.status_code == 200
        assert disc.json()["status"] == "discussed"
        assert disc.json()["discussed_at"] is not None

        reopen = await client.patch(
            f"/api/v1/care-companion/questions/{qid}",
            headers=h1,
            json={"status": "unanswered"},
        )
        assert reopen.status_code == 200
        assert reopen.json()["status"] == "unanswered"

        # 4. Save consultation prep selecting ONLY j1 (never j2!)
        prep_res = await client.post(
            "/api/v1/care-companion/prep",
            headers=h1,
            json={
                "reporting_period_days": 30,
                "included_sections": ["patient_context", "questions", "personal_notes"],
                "selected_question_ids": [qid],
                "selected_journal_ids": [j1["id"]],
            },
        )
        assert prep_res.status_code == 201
        prep = prep_res.json()
        assert prep["shared_with_doctor"] is False
        notes_in_report = prep["report_payload"]["sections"]["personal_notes"]["items"]
        assert len(notes_in_report) == 1
        assert notes_in_report[0]["id"] == j1["id"]

        # 5. Cancel / unconfirmed share must be rejected
        unconfirmed = await client.post(
            f"/api/v1/care-companion/prep/{prep['id']}/share",
            headers=h1,
            json={"confirm_share": False},
        )
        assert unconfirmed.status_code == 400

        # Sharing without linked doctor rejected cleanly
        no_doc = await client.post(
            f"/api/v1/care-companion/prep/{prep['id']}/share",
            headers=h1,
            json={"confirm_share": True},
        )
        assert no_doc.status_code == 400

        # Link doctor and explicitly confirm share
        code_res = await client.get("/api/v1/doctors/practice-code", headers=h_doc)
        assert code_res.status_code == 200
        practice_code = code_res.json()["code"]
        link_res = await client.post(
            "/api/v1/patients/link-doctor",
            headers=h1,
            json={"practice_code": practice_code},
        )
        assert link_res.status_code == 200

        shared = await client.post(
            f"/api/v1/care-companion/prep/{prep['id']}/share",
            headers=h1,
            json={"confirm_share": True},
        )
        assert shared.status_code == 200
        assert shared.json()["shared_with_doctor"] is True
        assert shared.json()["shared_at"] is not None

        # 6. Isolation checks
        assert (await client.get("/api/v1/care-companion/questions", headers=h2)).json() == []
        assert (await client.delete(f"/api/v1/care-companion/questions/{qid}", headers=h2)).status_code == 404
        assert (await client.get("/api/v1/care-companion/overview", headers=h_doc)).status_code == 403


@pytest.mark.asyncio
async def test_phase5_visual_preferences_validation_and_persistence():
    await _ensure_tables()
    suffix = uuid.uuid4().hex[:8]
    email = f"p5_{suffix}@example.com"

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        auth = await _register_and_login(client, email, full_name="Leela Menon")
        headers = {"Authorization": f"Bearer {auth['access_token']}"}

        # Defaults
        d = (await client.get("/api/v1/patients/personalisation", headers=headers)).json()
        assert d["appearance_mode"] == "light"
        assert d["accent_palette"] == "sage"
        assert d["text_scale"] == "standard"
        assert d["display_density"] == "comfortable"
        assert d["motion_preference"] == "standard"

        # Invalid values rejected
        bad_time = await client.put(
            "/api/v1/patients/personalisation",
            headers=headers,
            json={"reminder_medication_time": "25:99"},
        )
        assert bad_time.status_code == 422

        bad_palette = await client.put(
            "/api/v1/patients/personalisation",
            headers=headers,
            json={"accent_palette": "neon_pink"},
        )
        assert bad_palette.status_code == 422

        # Valid Phase 4 + Phase 5 update
        upd = await client.put(
            "/api/v1/patients/personalisation",
            headers=headers,
            json={
                "appearance_mode": "dark",
                "accent_palette": "lavender",
                "text_scale": "xlarge",
                "display_density": "compact",
                "motion_preference": "reduced",
                "reminder_appointments_enabled": False,
                "reminder_medication_time": "08:30",
                "reminder_checkin_enabled": True,
                "medication_personal_notes": "Take with water",
            },
        )
        assert upd.status_code == 200

        # Verify persistence after fresh login
        relogin = await client.post("/api/v1/auth/login", json={"email": email, "password": "Password123!"})
        fresh_h = {"Authorization": f"Bearer {relogin.json()['access_token']}"}
        pers = (await client.get("/api/v1/patients/personalisation", headers=fresh_h)).json()
        assert pers["appearance_mode"] == "dark"
        assert pers["accent_palette"] == "lavender"
        assert pers["text_scale"] == "xlarge"
        assert pers["display_density"] == "compact"
        assert pers["motion_preference"] == "reduced"
        assert pers["reminder_medication_time"] == "08:30"
        assert pers["medication_personal_notes"] == "Take with water"
