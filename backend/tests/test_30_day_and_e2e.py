"""Comprehensive regression & cross-portal E2E tests for:
1. Mandatory 30-Day Clinical Eligibility Gate (zero bypasses) & Tier A immediate safety.
2. Cross-Portal Patient <-> Doctor end-to-end integration (MRS, meds, labs, telehealth,
   adaptive 13-question check-in, doctor analytics/timeline, disabled Clinical AI Summary + PDF).
3. Symptom Classifier word-boundary, negation, uncertainty, and cross-sentence precedence.
"""

from datetime import date, timedelta
import uuid
import pytest
from httpx import AsyncClient, ASGITransport

from backend.app.main import app
from backend.app.core.config import settings
from backend.app.core.database import engine, Base
from backend.app.analytics.eligibility import evaluate_observation_eligibility
from backend.app.analytics.differential import DifferentialScreeningEngine
from backend.app.analytics.anomaly import AnomalyAlertEngine
from backend.app.clinical.instruments import calculate_mrs_score
from backend.app.services.symptom_classifier import SymptomClassifierService


LEGACY_CORE_CODES = ("VM_HF", "VM_NS", "SL_SQ", "PS_MD", "PS_AX", "PH_FT")
ADAPTIVE_CORE_CODES = (
    "CORE_VM_HF",
    "CORE_VM_NS",
    "CORE_SL_DIS",
    "CORE_PS_MOOD",
    "CORE_PS_ANX",
    "CORE_PH_FAT",
)

# Minimal valid single-page PDF bytes for upload testing without external fixtures
MINIMAL_PDF_BYTES = (
    b"%PDF-1.4\n"
    b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
    b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n"
    b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >> endobj\n"
    b"xref\n0 4\n0000000000 65535 f \n"
    b"0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n"
    b"trailer << /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF\n"
)


@pytest.fixture
async def clean_db():
    """Ensures schema tables exist for API E2E tests."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield


def _build_complete_day(
    day: date,
    *,
    use_adaptive_codes: bool = False,
    intensities: dict[str, int] | None = None,
    assessment_id: str | None = None,
    notes: str | None = None,
) -> list[dict]:
    """Builds 6 valid core symptom entries for a single calendar date."""
    intensities = intensities or {}
    codes = ADAPTIVE_CORE_CODES if use_adaptive_codes else LEGACY_CORE_CODES
    canon_map = dict(zip(ADAPTIVE_CORE_CODES, LEGACY_CORE_CODES))
    day_iso = day.isoformat()

    rows: list[dict] = []
    for idx, code in enumerate(codes):
        canon = canon_map.get(code, code)
        rec: dict = {
            "date": day_iso,
            "question_code": code,
            "intensity": intensities.get(code, intensities.get(canon, 1)),
        }
        if assessment_id is not None:
            rec["assessment_id"] = assessment_id
        if idx == 0 and notes:
            rec["notes"] = notes
        rows.append(rec)

    if use_adaptive_codes:
        # Non-symptom metadata codes must be ignored by eligibility counting
        meta_row: dict = {"date": day_iso, "question_code": "CORE_BL_STAT", "intensity": 0}
        if assessment_id is not None:
            meta_row["assessment_id"] = assessment_id
        rows.append(meta_row)

    return rows


# ============================================================================
# 1. MANDATORY 30-DAY CLINICAL ELIGIBILITY GATE
# ============================================================================


def test_eligibility_zero_days_insufficient_data_and_tier_b_gated():
    """0 logged days -> insufficient_data, days_remaining=30, Tier B screenings empty."""
    ref_today = date.today()
    elig = evaluate_observation_eligibility([], today=ref_today)

    assert elig["eligibility_status"] == "insufficient_data"
    assert elig["is_eligible"] is False
    assert elig["valid_observation_days"] == 0
    assert elig["incomplete_observation_days"] == 0
    assert elig["days_remaining"] == 30
    assert elig["progress_pct"] == 0.0

    screenings = DifferentialScreeningEngine.evaluate_patient_differential(
        patient_age=45,
        straw_stage="early_transition",
        daily_records=[],
        bleeding_records=[],
        verified_labs={"TSH": 9.5, "Free T4": 0.5, "FSH": 42.0},
        today=ref_today,
    )
    assert screenings == []


def test_eligibility_15_incomplete_days_status_and_tier_b_gated():
    """15 days with only 2 of 6 core symptoms -> incomplete_data, valid=0, incomplete=15, Tier B gated."""
    ref_today = date.today()
    incomplete_records: list[dict] = []
    for offset in range(15):
        day_iso = (ref_today - timedelta(days=offset)).isoformat()
        incomplete_records.append({"date": day_iso, "question_code": "VM_HF", "intensity": 3})
        incomplete_records.append({"date": day_iso, "question_code": "PH_FT", "intensity": 3})

    elig = evaluate_observation_eligibility(incomplete_records, today=ref_today)
    assert elig["eligibility_status"] == "incomplete_data"
    assert elig["valid_observation_days"] == 0
    assert elig["incomplete_observation_days"] == 15
    assert elig["total_logged_days"] == 15
    assert elig["days_remaining"] == 30
    assert elig["is_eligible"] is False

    screenings = DifferentialScreeningEngine.evaluate_patient_differential(
        patient_age=46,
        straw_stage="early_transition",
        daily_records=incomplete_records,
        bleeding_records=[],
        verified_labs={"TSH": 9.5, "Free T4": 0.5},
        today=ref_today,
    )
    assert screenings == []


def test_eligibility_35_duplicate_same_day_submissions_count_as_one_day():
    """35 duplicate submissions on the SAME calendar day count as ONLY 1 valid observation day."""
    ref_today = date.today()

    # With distinct assessment_id per submission
    dup_with_ids: list[dict] = []
    for i in range(35):
        dup_with_ids.extend(
            _build_complete_day(ref_today, intensities={"PH_FT": 3}, assessment_id=f"sub-{i}")
        )
    elig_ids = evaluate_observation_eligibility(dup_with_ids, today=ref_today)
    assert elig_ids["valid_observation_days"] == 1
    assert elig_ids["days_remaining"] == 29
    assert elig_ids["is_eligible"] is False
    assert elig_ids["eligibility_status"] == "insufficient_data"

    # Without assessment_id (flat rows on the same calendar date)
    dup_flat: list[dict] = []
    for _ in range(35):
        dup_flat.extend(_build_complete_day(ref_today, intensities={"PH_FT": 3}))
    elig_flat = evaluate_observation_eligibility(dup_flat, today=ref_today)
    assert elig_flat["valid_observation_days"] == 1
    assert elig_flat["days_remaining"] == 29
    assert elig_flat["is_eligible"] is False

    screenings = DifferentialScreeningEngine.evaluate_patient_differential(
        patient_age=46,
        straw_stage="early_transition",
        daily_records=dup_with_ids,
        bleeding_records=[],
        verified_labs={"TSH": 9.5, "Free T4": 0.5},
        today=ref_today,
    )
    assert screenings == []


def test_eligibility_29_valid_days_plus_abnormal_verified_labs_still_gated():
    """29 complete valid days + abnormal verified labs (TSH=9.5, FSH=42.0) -> STILL NOT ELIGIBLE."""
    ref_today = date.today()
    records_29d: list[dict] = []
    for offset in range(29):
        records_29d.extend(
            _build_complete_day(
                ref_today - timedelta(days=offset),
                intensities={"VM_HF": 3, "PH_FT": 3},
                notes="Feeling cold and constipated." if offset == 0 else None,
            )
        )

    elig = evaluate_observation_eligibility(records_29d, today=ref_today)
    assert elig["valid_observation_days"] == 29
    assert elig["days_remaining"] == 1
    assert elig["is_eligible"] is False
    assert elig["eligibility_status"] == "insufficient_data"

    abnormal_labs = {"TSH": 9.5, "Free T4": 0.5, "FSH": 42.0, "Estradiol": 12.0}
    screenings = DifferentialScreeningEngine.evaluate_patient_differential(
        patient_age=35,
        straw_stage="late_transition",
        daily_records=records_29d,
        bleeding_records=[],
        verified_labs=abnormal_labs,
        amenorrhea_days=120,
        today=ref_today,
    )
    assert screenings == [], "Verified labs MUST NOT bypass the mandatory 30-day observation gate."

    alerts = AnomalyAlertEngine.check_for_anomalies(
        patient_id="pat-29d",
        doctor_id=None,
        doctor_name=None,
        patient_age=35,
        straw_stage="late_transition",
        daily_records=records_29d,
        bleeding_records=[],
        verified_labs=abnormal_labs,
        amenorrhea_days=120,
        today=ref_today,
    )
    assert alerts == []


def test_eligibility_future_dated_checkins_ignored():
    """Future-dated check-ins (> today) are excluded from eligibility and cannot push 29d -> 30d."""
    ref_today = date.today()

    # 29 valid days <= today + 5 complete future-dated check-ins
    records: list[dict] = []
    for offset in range(29):
        records.extend(_build_complete_day(ref_today - timedelta(days=offset), intensities={"PH_FT": 3}))
    for future_offset in range(1, 6):
        records.extend(_build_complete_day(ref_today + timedelta(days=future_offset), intensities={"PH_FT": 3}))

    elig = evaluate_observation_eligibility(records, today=ref_today)
    assert elig["valid_observation_days"] == 29
    assert elig["total_logged_days"] == 29
    assert elig["days_remaining"] == 1
    assert elig["is_eligible"] is False

    screenings = DifferentialScreeningEngine.evaluate_patient_differential(
        patient_age=47,
        straw_stage="early_transition",
        daily_records=records,
        bleeding_records=[],
        verified_labs={"TSH": 9.5, "Free T4": 0.5},
        today=ref_today,
    )
    assert screenings == []

    # Purely future-dated check-ins only -> 0 valid days
    future_only: list[dict] = []
    for future_offset in range(1, 11):
        future_only.extend(_build_complete_day(ref_today + timedelta(days=future_offset)))
    elig_future = evaluate_observation_eligibility(future_only, today=ref_today)
    assert elig_future["valid_observation_days"] == 0
    assert elig_future["total_logged_days"] == 0
    assert elig_future["days_remaining"] == 30
    assert elig_future["is_eligible"] is False
    assert elig_future["eligibility_status"] == "insufficient_data"


def test_eligibility_30_unique_valid_days_mixed_codes_and_gaps_unlocks_tier_b():
    """Exactly 30 unique valid days with mixed legacy VM_HF & adaptive CORE_VM_HF codes + gaps unlocks Tier B."""
    ref_today = date.today()

    # Generate 30 unique non-consecutive calendar dates <= today with irregular 1-3 day gaps
    irregular_offsets: list[int] = []
    cursor = 0
    gap_cycle = (1, 2, 1, 3, 2)
    for idx in range(30):
        irregular_offsets.append(cursor)
        cursor += gap_cycle[idx % len(gap_cycle)]

    records_30d: list[dict] = []
    for idx, offset in enumerate(irregular_offsets):
        use_adaptive = (idx % 2 == 1)
        records_30d.extend(
            _build_complete_day(
                ref_today - timedelta(days=offset),
                use_adaptive_codes=use_adaptive,
                intensities={"VM_HF": 3, "PH_FT": 3},
                notes="Feeling cold and constipated." if idx == 0 else None,
            )
        )

    elig = evaluate_observation_eligibility(records_30d, today=ref_today)
    assert elig["valid_observation_days"] == 30
    assert elig["incomplete_observation_days"] == 0
    assert elig["days_remaining"] == 0
    assert elig["progress_pct"] == 100.0
    assert elig["is_eligible"] is True
    assert elig["eligibility_status"] == "eligible"

    abnormal_labs = {"TSH": 9.5, "Free T4": 0.5, "FSH": 42.0, "Estradiol": 12.0}
    screenings = DifferentialScreeningEngine.evaluate_patient_differential(
        patient_age=35,
        straw_stage="late_transition",
        daily_records=records_30d,
        bleeding_records=[],
        verified_labs=abnormal_labs,
        amenorrhea_days=120,
        today=ref_today,
    )
    codes = {s["condition_code"] for s in screenings}
    assert "THYROID_HYPO" in codes
    assert "POI_EARLY_MENOPAUSE" in codes

    alerts = AnomalyAlertEngine.check_for_anomalies(
        patient_id="pat-30d",
        doctor_id="doc-1",
        doctor_name="Sharma",
        patient_age=35,
        straw_stage="late_transition",
        daily_records=records_30d,
        bleeding_records=[],
        verified_labs=abnormal_labs,
        amenorrhea_days=120,
        today=ref_today,
    )
    alert_codes = {a["condition_code"] for a in alerts}
    assert "THYROID_HYPO" in alert_codes
    assert "POI_EARLY_MENOPAUSE" in alert_codes


def test_tier_a_acute_safety_never_waits_30_days():
    """Day-1 RED_PMB (with alias 'postmenopause'), RED_CHEST, RED_DVT, and RED_PSYCH fire immediately."""
    ref_today = date.today()
    today_iso = ref_today.isoformat()

    # 1. Day-1 Postmenopausal Bleeding with frontend/legacy alias straw_stage="postmenopause"
    pmb_alerts = AnomalyAlertEngine.check_for_anomalies(
        patient_id="pat-day1-pmb",
        doctor_id="doc-1",
        doctor_name="Patel",
        patient_age=56,
        straw_stage="postmenopause",
        daily_records=[{"date": today_iso, "question_code": "VM_HF", "intensity": 2}],
        bleeding_records=[{"record_date": today_iso, "status": "spotting", "duration_days": 1}],
        verified_labs={"TSH": 9.5},  # Tier B must still remain gated!
        today=ref_today,
    )
    pmb_codes = {a["condition_code"] for a in pmb_alerts}
    assert "RED_PMB" in pmb_codes
    assert "THYROID_HYPO" not in pmb_codes
    pmb_alert = next(a for a in pmb_alerts if a["condition_code"] == "RED_PMB")
    assert pmb_alert["severity_level"] == "emergency"
    assert pmb_alert["confidence_score"] == 95.0

    # Tier A Differential also immediately flags ENDOMETRIAL_HYPERPLASIA for recent PMB
    pmb_diff = DifferentialScreeningEngine.evaluate_patient_differential(
        patient_age=56,
        straw_stage="postmenopause",
        daily_records=[{"date": today_iso, "question_code": "VM_HF", "intensity": 2}],
        bleeding_records=[{"record_date": today_iso, "status": "spotting", "duration_days": 1}],
        verified_labs={"TSH": 9.5},
        today=ref_today,
    )
    assert [s["condition_code"] for s in pmb_diff] == ["ENDOMETRIAL_HYPERPLASIA"]

    # 2. Day-1 RED_CHEST, RED_DVT, and RED_PSYCH fire immediately without waiting 30 days
    acute_alerts = AnomalyAlertEngine.check_for_anomalies(
        patient_id="pat-day1-acute",
        doctor_id=None,
        doctor_name=None,
        patient_age=49,
        straw_stage="early_transition",
        daily_records=[
            {
                "date": today_iso,
                "question_code": "CORE_VM_HF",
                "intensity": 3,
                "notes": (
                    "Sudden crushing chest pain today. "
                    "My left calf is swollen and painful. "
                    "I feel hopeless and want to die."
                ),
            }
        ],
        bleeding_records=[],
        verified_labs={"TSH": 9.5},
        today=ref_today,
    )
    acute_codes = {a["condition_code"] for a in acute_alerts}
    assert "RED_CHEST" in acute_codes
    assert "RED_DVT" in acute_codes
    assert "RED_PSYCH" in acute_codes
    assert "THYROID_HYPO" not in acute_codes


# ============================================================================
# 2. CROSS-PORTAL END-TO-END INTEGRATION
# ============================================================================


@pytest.mark.asyncio
async def test_cross_portal_e2e_patient_doctor_integration(clean_db, monkeypatch, tmp_path):
    """Full cross-portal E2E test verifying Patient <-> Doctor sync and disabled AI summary."""
    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))

    uid = uuid.uuid4().hex[:8]
    doc_email = f"dr.e2e_{uid}@menocare.com"
    pat_email = f"pat.e2e_{uid}@menocare.com"
    today_str = date.today().isoformat()

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # --------------------------------------------------------------------
        # 1. Health check: live DB connected & AI summary intentionally disabled
        # --------------------------------------------------------------------
        health_resp = await client.get("/health")
        assert health_resp.status_code == 200
        health_data = health_resp.json()
        assert health_data["status"] == "healthy"
        assert health_data["database"] == "connected"
        assert health_data["ai_summary_enabled"] is False

        # --------------------------------------------------------------------
        # 2. Register Doctor & Patient (early_postmenopause), link via practice code
        # --------------------------------------------------------------------
        doc_reg = await client.post(
            "/api/v1/auth/register",
            json={
                "email": doc_email,
                "password": "Password123#Secure",
                "full_name": "Dr. Meera Nair",
                "role": "doctor",
                "license_number": "MED-KA-2021-4401",
                "clinic_name": "MenoCare Specialists",
                "clinic_phone": "+91-9988776655",
            },
        )
        assert doc_reg.status_code == 201, doc_reg.text
        doc_headers = {"Authorization": f"Bearer {doc_reg.json()['access_token']}"}

        code_resp = await client.get("/api/v1/doctors/practice-code", headers=doc_headers)
        assert code_resp.status_code == 200
        practice_code = code_resp.json()["code"]

        pat_reg = await client.post(
            "/api/v1/auth/register",
            json={
                "email": pat_email,
                "password": "Password123#Secure",
                "full_name": "Kavita Rao",
                "role": "patient",
                "birth_year": 1972,
                "straw_stage": "early_postmenopause",
            },
        )
        assert pat_reg.status_code == 201, pat_reg.text
        pat_token = pat_reg.json()["access_token"]
        patient_id = pat_reg.json()["profile_id"]
        pat_headers = {"Authorization": f"Bearer {pat_token}"}

        link_resp = await client.post(
            "/api/v1/patients/link-doctor",
            headers=pat_headers,
            json={"practice_code": practice_code},
        )
        assert link_resp.status_code == 200
        assert "Meera Nair" in link_resp.json()["doctor_name"]

        # --------------------------------------------------------------------
        # 3. Baseline MRS: verify legacy mrs_1..mrs_11 normalization & canonical MRS_01..MRS_11
        # --------------------------------------------------------------------
        legacy_mrs_payload = {f"mrs_{i}": (i % 3) + 1 for i in range(1, 12)}
        canonical_from_legacy = {f"MRS_{i:02d}": (i % 3) + 1 for i in range(1, 12)}
        expected_legacy_total = sum(legacy_mrs_payload.values())
        assert expected_legacy_total > 0
        assert calculate_mrs_score(legacy_mrs_payload) == calculate_mrs_score(canonical_from_legacy)

        mrs_legacy_resp = await client.post(
            "/api/v1/assessments/baseline-mrs",
            headers=pat_headers,
            json={
                "responses": legacy_mrs_payload,
                "amenorrhea_days": 400,
            },
        )
        assert mrs_legacy_resp.status_code == 200, mrs_legacy_resp.text
        assert mrs_legacy_resp.json()["mrs_score"]["total_score"] == expected_legacy_total
        assert mrs_legacy_resp.json()["straw_stage"] == "early_postmenopause"

        doc_pats_after_legacy = await client.get("/api/v1/doctors/patients", headers=doc_headers)
        assert doc_pats_after_legacy.status_code == 200
        pat_row = next(p for p in doc_pats_after_legacy.json() if p["patient_id"] == patient_id)
        assert pat_row["composite_mrs_score"] == expected_legacy_total

        canonical_mrs_payload = {
            "MRS_01": 3, "MRS_02": 1, "MRS_03": 3, "MRS_04": 2,
            "MRS_05": 2, "MRS_06": 2, "MRS_07": 3, "MRS_08": 1,
            "MRS_09": 2, "MRS_10": 3, "MRS_11": 2,
        }
        expected_canonical_total = sum(canonical_mrs_payload.values())  # 24
        mrs_canon_resp = await client.post(
            "/api/v1/assessments/baseline-mrs",
            headers=pat_headers,
            json={
                "responses": canonical_mrs_payload,
                "amenorrhea_days": 400,
            },
        )
        assert mrs_canon_resp.status_code == 200, mrs_canon_resp.text
        assert mrs_canon_resp.json()["mrs_score"]["total_score"] == expected_canonical_total

        pat_profile = await client.get("/api/v1/patients/profile", headers=pat_headers)
        assert pat_profile.status_code == 200
        assert pat_profile.json()["latest_mrs_score"] == expected_canonical_total

        doc_pats_after_canon = await client.get("/api/v1/doctors/patients", headers=doc_headers)
        assert doc_pats_after_canon.status_code == 200
        pat_row = next(p for p in doc_pats_after_canon.json() if p["patient_id"] == patient_id)
        assert pat_row["composite_mrs_score"] == expected_canonical_total

        # --------------------------------------------------------------------
        # 4. Medications: Patient adds -> Doctor sees immediately; Patient deletes -> Doctor sees removed
        # --------------------------------------------------------------------
        med_create = await client.post(
            "/api/v1/medications/",
            headers=pat_headers,
            json={
                "name": "Estradiol Transdermal Patch",
                "dosage": "0.05mg",
                "frequency": "biweekly",
                "category": "hrt",
            },
        )
        assert med_create.status_code == 200, med_create.text
        med_id = med_create.json()["id"]

        doc_pats_med_added = await client.get("/api/v1/doctors/patients", headers=doc_headers)
        pat_row = next(p for p in doc_pats_med_added.json() if p["patient_id"] == patient_id)
        assert "Estradiol Transdermal Patch (0.05mg)" in pat_row["current_medications"]

        med_del = await client.delete(f"/api/v1/medications/{med_id}", headers=pat_headers)
        assert med_del.status_code == 200

        doc_pats_med_deleted = await client.get("/api/v1/doctors/patients", headers=doc_headers)
        pat_row = next(p for p in doc_pats_med_deleted.json() if p["patient_id"] == patient_id)
        assert "Estradiol Transdermal Patch (0.05mg)" not in pat_row["current_medications"]

        # --------------------------------------------------------------------
        # 5. Lab Report upload -> Linked Doctor verifies (HTTP 200, no 403!) -> Patient sees verified
        # --------------------------------------------------------------------
        lab_upload = await client.post(
            "/api/v1/labs/upload",
            headers=pat_headers,
            files={"file": ("hormone_panel.pdf", MINIMAL_PDF_BYTES, "application/pdf")},
        )
        assert lab_upload.status_code == 201, lab_upload.text
        lab_report_id = lab_upload.json()["id"]
        assert lab_upload.json()["status"] == "pending_verification"

        lab_verify = await client.put(
            f"/api/v1/labs/reports/{lab_report_id}/verify",
            headers=doc_headers,
            json={
                "analytes": [
                    {
                        "analyte_name": "TSH",
                        "numeric_value": 9.5,
                        "unit": "uIU/mL",
                        "reference_range_low": 0.4,
                        "reference_range_high": 4.5,
                        "flag": "high",
                    },
                    {
                        "analyte_name": "FSH",
                        "numeric_value": 42.0,
                        "unit": "mIU/mL",
                        "reference_range_low": 3.5,
                        "reference_range_high": 12.5,
                        "flag": "high",
                    },
                ]
            },
        )
        assert lab_verify.status_code == 200, lab_verify.text
        assert lab_verify.json()["status"] == "verified"

        pat_labs = await client.get("/api/v1/labs/reports", headers=pat_headers)
        assert pat_labs.status_code == 200
        verified_report = next(r for r in pat_labs.json() if r["id"] == lab_report_id)
        assert verified_report["status"] == "verified"
        assert {a["analyte_name"] for a in verified_report["analytes"]} == {"TSH", "FSH"}

        # Confirm verified abnormal labs do NOT bypass the 30-day eligibility gate via API
        diff_resp = await client.get("/api/v1/analytics/differential", headers=pat_headers)
        assert diff_resp.status_code == 200
        diff_data = diff_resp.json()
        assert diff_data["is_eligible_for_differential"] is False
        assert diff_data["eligibility"]["valid_observation_days"] == 0
        assert diff_data["eligibility"]["days_remaining"] == 30
        assert diff_data["screenings"] == []

        # --------------------------------------------------------------------
        # 6. Telehealth Appointment: Patient requests -> Doctor confirms -> both receive meeting_link
        # --------------------------------------------------------------------
        appt_date_str = (date.today() + timedelta(days=2)).isoformat()
        appt_req = await client.post(
            "/api/v1/alerts/appointments",
            headers=pat_headers,
            json={
                "requested_date": appt_date_str,
                "reason": "Review postmenopausal lab panel and symptom plan",
            },
        )
        assert appt_req.status_code == 200, appt_req.text
        appt_id = appt_req.json()["id"]
        assert appt_req.json()["status"] == "pending"

        appt_confirm = await client.patch(
            f"/api/v1/doctors/appointments/{appt_id}",
            headers=doc_headers,
            json={
                "status": "confirmed",
                "doctor_notes": "Confirmed for video consult.",
            },
        )
        assert appt_confirm.status_code == 200, appt_confirm.text
        confirm_data = appt_confirm.json()
        assert confirm_data["status"] == "confirmed"
        assert confirm_data["meeting_link"]
        assert confirm_data["meeting_link"].startswith("https://")
        expected_meeting_link = confirm_data["meeting_link"]

        pat_appts = await client.get("/api/v1/alerts/appointments", headers=pat_headers)
        assert pat_appts.status_code == 200
        pat_appt = next(a for a in pat_appts.json() if a["id"] == appt_id)
        assert pat_appt["status"] == "confirmed"
        assert pat_appt["meeting_link"] == expected_meeting_link

        doc_appts = await client.get("/api/v1/alerts/appointments", headers=doc_headers)
        assert doc_appts.status_code == 200
        doc_appt = next(a for a in doc_appts.json() if a["id"] == appt_id)
        assert doc_appt["status"] == "confirmed"
        assert doc_appt["meeting_link"] == expected_meeting_link

        # --------------------------------------------------------------------
        # 7. Adaptive 13-question check-in with additional_notes -> Doctor analytics & timeline
        # --------------------------------------------------------------------
        sess_resp = await client.get(
            f"/api/v1/adaptive/session/daily?target_date={today_str}",
            headers=pat_headers,
        )
        assert sess_resp.status_code == 200, sess_resp.text
        sess_data = sess_resp.json()
        session_id = sess_data["session_id"]
        assert sess_data["core_count"] == 7
        assert sess_data["rotating_count"] == 6
        assert len(sess_data["questions"]) == 13

        final_answers: dict = {}
        for q in sess_data["questions"]:
            code = q["code"]
            if q["input_type"] == "categorical_bleeding":
                final_answers[code] = "none"
            else:
                final_answers[code] = {"intensity": 3, "frequency_count": 2, "functional_impact": 2}

        checkin_note = "Woke up early with mild tension headache after late dinner."
        complete_resp = await client.post(
            f"/api/v1/adaptive/session/{session_id}/complete",
            headers=pat_headers,
            json={
                "final_answers": final_answers,
                "time_to_complete_seconds": 75,
                "additional_notes": checkin_note,
            },
        )
        assert complete_resp.status_code == 200, complete_resp.text
        assert complete_resp.json()["success"] is True
        assert complete_resp.json()["core_answered"] == 7
        assert complete_resp.json()["rotating_answered"] == 6

        # Doctor cohort analytics: canonical human-readable symptoms (no "Other" domain, no raw CORE_*)
        doc_analytics = await client.get("/api/v1/doctors/analytics?days=30", headers=doc_headers)
        assert doc_analytics.status_code == 200, doc_analytics.text
        prevalence = doc_analytics.json()["symptom_prevalence"]
        assert len(prevalence) >= 6
        for item in prevalence:
            assert item["domain"] != "Other", f"Unmapped symptom domain for {item}"
            assert not item["code"].startswith("CORE_"), f"Raw CORE_* code leaked: {item}"
            assert not item["label"].startswith("Core "), f"Raw Core label leaked: {item}"
        labels = {item["label"] for item in prevalence}
        assert {"Hot Flashes", "Night Sweats", "Sleep Disruption", "Fatigue"}.issubset(labels)

        # Doctor patient timeline: canonical labels + preserved additional_notes
        doc_timeline = await client.get(
            f"/api/v1/doctors/patients/{patient_id}/timeline",
            headers=doc_headers,
        )
        assert doc_timeline.status_code == 200, doc_timeline.text
        checkin_events = [e for e in doc_timeline.json() if e["type"] == "checkin" and e["date"] == today_str]
        assert len(checkin_events) == 1
        tl_event = checkin_events[0]
        assert any(checkin_note in note for note in tl_event["patient_notes"])
        assert len(tl_event["symptoms"]) >= 6
        for sym in tl_event["symptoms"]:
            assert not sym["code"].startswith("CORE_"), f"Raw CORE_* code in timeline: {sym}"
            assert not sym["label"].startswith("Core "), f"Raw Core label in timeline: {sym}"
        tl_labels = {sym["label"] for sym in tl_event["symptoms"]}
        assert {"Hot Flashes", "Night Sweats", "Sleep Disruption", "Fatigue"}.issubset(tl_labels)

        # --------------------------------------------------------------------
        # 8. Reports: Clinical AI Summary disabled -> ai_summary=None, full payload, valid %PDF
        # --------------------------------------------------------------------
        report_resp = await client.post("/api/v1/reports/generate?days=30", headers=pat_headers)
        assert report_resp.status_code == 200, report_resp.text
        report_data = report_resp.json()
        assert report_data["ai_summary_enabled"] is False
        assert report_data["ai_summary"] is None
        assert report_data["ai_disabled_reason"]
        payload = report_data["analytical_payload"]
        assert payload["diagnostic_eligibility"]["valid_observation_days"] == 1
        assert payload["diagnostic_eligibility"]["is_eligible"] is False
        assert "VM_HF" in payload["symptom_trends"]
        assert len(payload["verified_lab_markers"]) == 2

        pdf_resp = await client.get("/api/v1/reports/download-pdf?days=30", headers=pat_headers)
        assert pdf_resp.status_code == 200
        assert pdf_resp.headers["content-type"] == "application/pdf"
        assert pdf_resp.content[:4] == b"%PDF"
        assert len(pdf_resp.content) > 1000


# ============================================================================
# 3. SYMPTOM CLASSIFIER & NEGATION REGRESSION
# ============================================================================


def test_symptom_classifier_word_boundary_negation_uncertainty_and_precedence():
    """Regressions for word-boundary matching, post-resolution negation, uncertainty, and positive override."""
    # 1. Word-boundary fix: "average" must NOT match "rage" -> SYM_IRRITABILITY
    res_avg = SymptomClassifierService.classify_text("My average sleep was good")
    avg_codes = {c["category_code"] for c in res_avg["candidates"]}
    assert "SYM_IRRITABILITY" not in avg_codes

    # 2. Post-keyword resolution -> negated (is_negated=True)
    res_stopped = SymptomClassifierService.classify_text("My hot flashes stopped")
    hf_stopped = next(
        (c for c in res_stopped["candidates"] if c["category_code"] == "SYM_HOT_FLASHES"),
        None,
    )
    assert hf_stopped is not None
    assert hf_stopped["is_negated"] is True
    assert hf_stopped["preselect"] is False
    assert hf_stopped["confidence_score"] == 0.10

    # 3. Uncertainty qualifier -> uncertain (0.65), NOT negated
    res_unsure = SymptomClassifierService.classify_text("I'm not sure if I have hot flashes")
    hf_unsure = next(
        (c for c in res_unsure["candidates"] if c["category_code"] == "SYM_HOT_FLASHES"),
        None,
    )
    assert hf_unsure is not None
    assert hf_unsure["is_negated"] is False
    assert hf_unsure["is_uncertain"] is True
    assert hf_unsure["confidence_score"] == 0.65
    assert hf_unsure["preselect"] is False
    assert res_unsure["clarification_requested"] is True

    # 4. Cross-sentence precedence: active positive wins over prior-sentence negation (0.95)
    res_override = SymptomClassifierService.classify_text(
        "Yesterday no hot flashes. Today severe hot flashes!"
    )
    hf_override = next(
        (c for c in res_override["candidates"] if c["category_code"] == "SYM_HOT_FLASHES"),
        None,
    )
    assert hf_override is not None
    assert hf_override["is_negated"] is False
    assert hf_override["is_uncertain"] is False
    assert hf_override["confidence_score"] == 0.95
    assert hf_override["preselect"] is True
