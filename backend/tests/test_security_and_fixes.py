"""Security, IDOR, crash-regression, and clinical-engine tests for P0/P1 fixes."""

import io
import uuid
from datetime import date, timedelta
import pytest
from httpx import AsyncClient, ASGITransport

from backend.app.main import app
from backend.app.core.database import engine, Base, async_session_maker
from backend.app.models import AnomalyAlert, ClinicalTrendAnomaly
from backend.app.analytics.differential import DifferentialScreeningEngine
from backend.app.analytics.anomaly import AnomalyAlertEngine


@pytest.fixture(autouse=True)
async def _setup_tables():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield


def _uniq(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:8]}@menocare.com"


async def _register(ac: AsyncClient, email: str, role: str = "patient", **extra):
    payload = {
        "email": email,
        "password": "Password123#",
        "full_name": f"Test {role.title()}",
        "role": role,
        **extra,
    }
    res = await ac.post("/api/v1/auth/register", json=payload)
    assert res.status_code == 201, res.text
    return res.json()


@pytest.mark.asyncio
async def test_query_string_jwt_rejected_and_uppercase_email_works():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        raw_email = f"UpperCase_{uuid.uuid4().hex[:6]}@MenoCare.com"
        reg = await _register(ac, raw_email, role="patient", birth_year=1978, straw_stage="early_transition")
        token = reg["access_token"]

        # Query-string ?token= must be rejected (401)
        q_res = await ac.get(f"/api/v1/auth/me?token={token}")
        assert q_res.status_code == 401

        # Bearer header works
        h_res = await ac.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert h_res.status_code == 200
        assert h_res.json()["email"] == raw_email.lower()

        # Login with lowercase works after uppercase registration
        login_res = await ac.post(
            "/api/v1/auth/login",
            json={"email": raw_email.lower(), "password": "Password123#"},
        )
        assert login_res.status_code == 200


@pytest.mark.asyncio
async def test_idor_blocked_across_anomalies_alerts_notes_meds_and_revoked_doctor():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        pat_a = await _register(ac, _uniq("patA"), role="patient", birth_year=1976, straw_stage="postmenopause")
        pat_b = await _register(ac, _uniq("patB"), role="patient", birth_year=1979, straw_stage="early_transition")
        doc_1 = await _register(ac, _uniq("doc1"), role="doctor", clinic_name="Women's Health & Care Clinic")
        doc_2 = await _register(ac, _uniq("doc2"), role="doctor", clinic_name="Other Clinic")

        ha = {"Authorization": f"Bearer {pat_a['access_token']}"}
        hb = {"Authorization": f"Bearer {pat_b['access_token']}"}
        hd1 = {"Authorization": f"Bearer {doc_1['access_token']}"}
        hd2 = {"Authorization": f"Bearer {doc_2['access_token']}"}

        # Link pat_a -> doc_1
        code = (await ac.get("/api/v1/doctors/practice-code", headers=hd1)).json()["code"]
        assert (await ac.post("/api/v1/patients/link-doctor", json={"practice_code": code}, headers=ha)).status_code == 200
        pat_a_id = (await ac.get("/api/v1/patients/profile", headers=ha)).json()["id"]

        # Create medication for pat_a; pat_b cannot toggle or delete it
        med = (await ac.post("/api/v1/medications/", json={"name": "Estradiol Patch", "dosage": "0.05mg", "frequency": "Daily", "category": "hrt"}, headers=ha)).json()
        assert (await ac.post(f"/api/v1/medications/{med['id']}/toggle", headers=hb)).status_code in (403, 404)
        assert (await ac.delete(f"/api/v1/medications/{med['id']}", headers=hb)).status_code in (403, 404)

        # Unlinked doc_2 cannot read/write SOAP notes or scan anomalies for pat_a
        assert (await ac.get(f"/api/v1/doctors/patients/{pat_a_id}/notes", headers=hd2)).status_code == 403
        assert (await ac.post(f"/api/v1/doctors/patients/{pat_a_id}/notes", json={"subjective": "S", "objective": "O", "assessment": "A", "plan": "P"}, headers=hd2)).status_code == 403
        assert (await ac.post(f"/api/v1/anomalies/scan/{pat_a_id}", headers=hd2)).status_code == 403
        assert (await ac.get(f"/api/v1/anomalies/patient/{pat_a_id}", headers=hb)).status_code == 403
        assert (await ac.get(f"/api/v1/anomalies/patient/{pat_a_id}", headers=hd2)).status_code == 403

        # Seed an AnomalyAlert & ClinicalTrendAnomaly for pat_a
        async with async_session_maker() as db:
            alert = AnomalyAlert(
                patient_id=pat_a_id,
                trigger_type="red_flag",
                condition_code="RED_PMB",
                condition_name="Postmenopausal Bleeding Alert",
                confidence_score=0.95,
                severity_level="emergency",
                description="Spotting recorded in postmenopause.",
                recommended_action="Schedule prompt gynecologic review.",
            )
            anom = ClinicalTrendAnomaly(
                patient_id=pat_a_id,
                observation_type="acute_spike",
                detection_date=date.today(),
                comparison_period_days=30,
                historical_baseline={"mean": 1.0},
                current_observation={"value": 4.0},
                reason_for_flagging="Acute vasomotor spike.",
                relevant_source_records=[],
                status="unreviewed",
            )
            db.add(alert)
            db.add(anom)
            await db.commit()
            await db.refresh(alert)
            await db.refresh(anom)
            alert_id = alert.id
            anom_id = anom.id

        # Cross-patient / unlinked doctor cannot ack alert or dismiss anomaly
        assert (await ac.post(f"/api/v1/alerts/{alert_id}/acknowledge", headers=hb)).status_code == 403
        assert (await ac.post(f"/api/v1/alerts/{alert_id}/acknowledge", headers=hd2)).status_code == 403
        assert (await ac.post(f"/api/v1/anomalies/{anom_id}/acknowledge", json={}, headers=hb)).status_code == 403
        assert (await ac.post(f"/api/v1/anomalies/{anom_id}/dismiss", json={}, headers=hd2)).status_code == 403

        # Journey Timeline & Care Companion Prep MUST NOT crash with al.explanation when AnomalyAlert exists
        tl = await ac.get("/api/v1/journey/timeline", headers=ha)
        assert tl.status_code == 200, tl.text
        prep = await ac.post("/api/v1/care-companion/prep", json={"reporting_period_days": 30}, headers=ha)
        assert prep.status_code == 201, prep.text

        # PDF export with '&' in clinic name must succeed (ReportLab XML escaped)
        pdf = await ac.get("/api/v1/reports/download-pdf?days=30", headers=ha)
        assert pdf.status_code == 200
        assert pdf.content[:4] == b"%PDF"

        # Patient message attachment upload + read receipts work while linked
        up = await ac.post(
            "/api/v1/messages/upload",
            data={"message_text": "Here is my note"},
            files={"file": ("note.txt", b"hello clinician", "text/plain")},
            headers=ha,
        )
        assert up.status_code == 200, up.text
        att_id = up.json()["attachments"][0]["id"]
        assert (await ac.post("/api/v1/messages/read", json={}, headers=ha)).status_code == 200

        # Revoke doc_1 access -> doc_1 immediately loses access to notes, messages, attachments
        assert (await ac.delete("/api/v1/patients/unlink-doctor", headers=ha)).status_code == 200
        assert (await ac.get(f"/api/v1/doctors/patients/{pat_a_id}/notes", headers=hd1)).status_code == 403
        assert (await ac.get(f"/api/v1/messages/?patient_id={pat_a_id}", headers=hd1)).status_code == 403
        assert (await ac.get(f"/api/v1/messages/attachments/{att_id}", headers=hd1)).status_code == 403


@pytest.mark.asyncio
async def test_real_medication_adherence_and_lab_upload_sanitization():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        pat = await _register(ac, _uniq("medpat"), role="patient", birth_year=1977, straw_stage="early_transition")
        hp = {"Authorization": f"Bearer {pat['access_token']}"}

        # Zero medications -> no fabricated 100% or 7-day streak
        empty_adh = (await ac.get("/api/v1/medications/adherence", headers=hp)).json()
        assert empty_adh["adherence_pct"] is None
        assert empty_adh["streak_days"] == 0

        # Add medication, log today -> real positive adherence & 1-day streak
        med = (await ac.post("/api/v1/medications/", json={"name": "Magnesium", "dosage": "200mg", "frequency": "Daily", "category": "supplement"}, headers=hp)).json()
        assert (await ac.post(f"/api/v1/medications/{med['id']}/toggle", headers=hp)).status_code == 200
        real_adh = (await ac.get("/api/v1/medications/adherence", headers=hp)).json()
        assert real_adh["streak_days"] == 1
        assert real_adh["adherence_pct"] is not None and real_adh["adherence_pct"] > 0

        # Lab upload rejects disallowed extension and traversal filenames safely
        bad_ext = await ac.post(
            "/api/v1/labs/upload",
            files={"file": ("../../etc/passwd.exe", b"nope", "application/octet-stream")},
            headers=hp,
        )
        assert bad_ext.status_code == 400


def test_remaining_6_differentials_and_3_red_flags():
    # 1. Metabolic Syndrome / T2D, CVD Dyslipidemia, Depression, OSA via 30 complete valid days & verified labs
    today = date.today()
    metabolic_daily_records = []
    for i in range(30):
        day_iso = (today - timedelta(days=i)).isoformat()
        metabolic_daily_records.extend([
            {"date": day_iso, "question_code": "VM_HF", "intensity": 1},
            {"date": day_iso, "question_code": "VM_NS", "intensity": 0},
            {"date": day_iso, "question_code": "SL_SQ", "intensity": 3},
            {"date": day_iso, "question_code": "PS_MD", "intensity": 3},
            {"date": day_iso, "question_code": "PS_AX", "intensity": 1},
            {"date": day_iso, "question_code": "PH_FT", "intensity": 3},
        ])

    diff = DifferentialScreeningEngine.evaluate_patient_differential(
        patient_age=53,
        straw_stage="postmenopause",
        daily_records=metabolic_daily_records,
        bleeding_records=[],
        verified_labs={"LDL": 165.0, "HbA1c": 6.2},
        total_recorded_days=30,
    )
    codes = {c["condition_code"] for c in diff}
    assert "CVD_DYSLIPIDEMIA" in codes
    assert "METABOLIC_SYNDROME_T2D" in codes
    assert "PERIMENOPAUSAL_DEPRESSION" in codes
    assert "OBSTRUCTIVE_SLEEP_APNEA" in codes

    # 2. Adenomyosis & Endometriosis in transition stage (>=30 complete valid observation days)
    pelvic_daily_records = []
    for i in range(30):
        day_iso = (today - timedelta(days=i)).isoformat()
        pelvic_daily_records.extend([
            {"date": day_iso, "question_code": "VM_HF", "intensity": 1},
            {"date": day_iso, "question_code": "VM_NS", "intensity": 1},
            {"date": day_iso, "question_code": "SL_SQ", "intensity": 1},
            {"date": day_iso, "question_code": "PS_MD", "intensity": 1},
            {"date": day_iso, "question_code": "PS_AX", "intensity": 1},
            {"date": day_iso, "question_code": "PH_FT", "intensity": 2},
            {"date": day_iso, "question_code": "ROT_URO_PAIN", "intensity": 3, "notes": "deep pelvic pain and bloating"},
        ])

    pelvic_diff = DifferentialScreeningEngine.evaluate_patient_differential(
        patient_age=45,
        straw_stage="early_transition",
        daily_records=pelvic_daily_records,
        bleeding_records=[
            {"record_date": (today - timedelta(days=i)).isoformat(), "status": "heavy", "has_clots": True, "pelvic_pain_intensity": 3}
            for i in range(4)
        ] + [
            {"record_date": (today - timedelta(days=10)).isoformat(), "status": "spotting", "has_clots": False, "pelvic_pain_intensity": 3}
        ],
        verified_labs={},
        total_recorded_days=30,
    )
    pelvic_codes = {c["condition_code"] for c in pelvic_diff}
    assert "ADENOMYOSIS" in pelvic_codes
    assert "ENDOMETRIOSIS_ENDOMETRIOMA" in pelvic_codes

    # 3. RED_CHEST, RED_DVT, RED_PSYCH red flags
    today_iso = date.today().isoformat()
    yest_iso = (date.today() - timedelta(days=1)).isoformat()
    alerts = AnomalyAlertEngine.check_for_anomalies(
        patient_id="p1",
        doctor_id=None,
        doctor_name=None,
        patient_age=50,
        straw_stage="late_transition",
        daily_records=[
            {"date": yest_iso, "question_code": "PS_MD", "intensity": 4, "notes": ""},
            {"date": yest_iso, "question_code": "PS_AX", "intensity": 4, "notes": ""},
            {"date": today_iso, "question_code": "PS_MD", "intensity": 4, "notes": "Severe chest pressure and unilateral calf swelling today"},
            {"date": today_iso, "question_code": "PS_AX", "intensity": 4, "notes": ""},
        ],
        bleeding_records=[],
        verified_labs={},
        total_recorded_days=2,
    )
    flag_codes = {a["condition_code"] for a in alerts}
    assert "RED_CHEST" in flag_codes
    assert "RED_DVT" in flag_codes
    assert "RED_PSYCH" in flag_codes
