"""Comprehensive unit and API tests for Patient Overview Analytics (v2.0.0)."""

from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace
import pytest
from httpx import AsyncClient, ASGITransport

from backend.app.analytics.overview_summary import (
    build_patient_overview_payload,
    normalize_question_code,
)
from backend.app.main import app


def _make_assessment(adate: date, pairs: dict[str, int]):
    responses = [SimpleNamespace(question_code=k, intensity=v) for k, v in pairs.items()]
    return SimpleNamespace(assessment_date=adate, responses=responses)


def _full_core(val: int, overrides: dict[str, int] | None = None) -> dict[str, int]:
    base = {
        "CORE_VM_HF": val,
        "CORE_VM_NS": val,
        "CORE_SL_DIS": val,
        "CORE_PS_MOOD": val,
        "CORE_PS_ANX": val,
        "CORE_PH_FAT": val,
        "CORE_BL_STAT": 0,  # 7th core categorical question (must be excluded from 0-24 burden)
    }
    if overrides:
        base.update(overrides)
    return base


def test_seventh_core_question_reconciliation_and_unknown_codes():
    assert normalize_question_code("CORE_VM_HF") == ("VM_HF", True)
    assert normalize_question_code("VM_HF") == ("VM_HF", True)
    assert normalize_question_code("ROT_COG_FOG") == ("ROT_COG_FOG", True)
    assert normalize_question_code("CORE_BL_STAT") == (None, True)
    assert normalize_question_code("UNKNOWN_XYZ") == (None, False)


def test_incomplete_days_excluded_from_burden_and_never_zero_imputed():
    today = date(2026, 12, 1)
    assessments = [
        # 3 complete days with burden = 12 (each core symptom = 2)
        _make_assessment(today - timedelta(days=0), _full_core(2)),
        _make_assessment(today - timedelta(days=1), _full_core(2)),
        _make_assessment(today - timedelta(days=2), _full_core(2)),
        # 1 incomplete day (only 2 symptoms logged, intensity 4) -> must NOT be scaled to 24 or zero-imputed
        _make_assessment(today - timedelta(days=3), {"VM_HF": 4, "SL_SQ": 4}),
    ]
    payload = build_patient_overview_payload(
        local_today=today,
        days=7,
        timezone_label="Asia/Kolkata",
        assessments=assessments,
        medications=[],
        med_logs=[],
        lab_reports=[],
        alerts=[],
        appointments=[],
    )
    assert payload["metric_version"] == "2.0.0"
    assert payload["period"]["logged_days"] == 4
    assert payload["period"]["complete_days"] == 3
    assert payload["period"]["incomplete_days"] == 1
    assert payload["overall_summary"]["avg_daily_burden"] is None
    assert payload["canonical_symptom_score"]["status"] == "building_baseline"
    assert payload["history_window_summary"]["window_avg_burden"] == 12.0

    # VM_HF was assessed on 4 days (2,2,2,4 -> avg 2.5); VM_NS assessed on 3 days (2,2,2 -> avg 2.0)
    vm_hf = next(s for s in payload["symptom_ranking"] if s["code"] == "VM_HF")
    vm_ns = next(s for s in payload["symptom_ranking"] if s["code"] == "VM_NS")
    assert vm_hf["assessed_days"] == 4
    assert vm_hf["avg_intensity_across_assessed"] == 2.5
    assert vm_ns["assessed_days"] == 3
    assert vm_ns["avg_intensity_across_assessed"] == 2.0

    # Time series must have 7 calendar days with None on unlogged days
    assert len(payload["time_series"]["VM_HF"]) == 7
    unlogged_pts = [p for p in payload["time_series"]["VM_HF"] if p["intensity"] is None]
    assert len(unlogged_pts) == 3


def test_no_double_counting_and_trend_classification_buckets():
    today = date(2026, 12, 1)
    assessments = []
    # Previous 30 days: VM_HF=3, SL_SQ=2, PS_MD=0, PH_FT=2
    for i in range(30, 35):
        assessments.append(
            _make_assessment(
                today - timedelta(days=i),
                {
                    "VM_HF": 3,
                    "VM_NS": 2,
                    "SL_SQ": 2,
                    "PS_MD": 0,  # genuinely assessed & absent
                    "PS_AX": 1,
                    "PH_FT": 2,
                },
            )
        )
    # Current 30 days: VM_HF improved to 1, SL_SQ worsened to 4, PS_MD newly reported (2), ROT_COG_FOG previously unassessed (3)
    for i in range(0, 5):
        assessments.append(
            _make_assessment(
                today - timedelta(days=i),
                {
                    "VM_HF": 1,
                    "VM_NS": 2,
                    "SL_SQ": 4,
                    "PS_MD": 2 if i < 3 else 0,
                    "PS_AX": 1,
                    "PH_FT": 2,
                    "ROT_COG_FOG": 3,
                    "MYSTERY_CODE": 2,
                },
            )
        )

    payload = build_patient_overview_payload(
        local_today=today,
        days=30,
        timezone_label="UTC",
        assessments=assessments,
        medications=[],
        med_logs=[],
        lab_reports=[],
        alerts=[],
        appointments=[],
    )
    by_code = {s["code"]: s for s in payload["symptom_ranking"]}
    assert by_code["VM_HF"]["direction"] == "improving"
    assert by_code["SL_SQ"]["direction"] == "worsening"
    assert by_code["PS_MD"]["direction"] == "newly_reported"
    assert by_code["ROT_COG_FOG"]["direction"] == "previously_unassessed"
    assert by_code["VM_NS"]["direction"] == "stable"
    assert payload["data_quality"]["unknown_question_codes"] == ["MYSTERY_CODE"]


def test_empty_history_and_medication_unrecorded_vs_missed():
    today = date(2026, 12, 1)
    meds = [
        SimpleNamespace(id="m1", is_active=True, created_at=datetime(2026, 11, 25, tzinfo=timezone.utc)),
    ]
    med_logs = [
        SimpleNamespace(log_date=today, taken=True),
        SimpleNamespace(log_date=today - timedelta(days=1), taken=False),  # confirmed missed
    ]
    payload = build_patient_overview_payload(
        local_today=today,
        days=7,
        timezone_label="UTC",
        assessments=[],
        medications=meds,
        med_logs=med_logs,
        lab_reports=[],
        alerts=[],
        appointments=[],
    )
    assert payload["overall_summary"]["direction"] == "insufficient_data"
    assert payload["overall_summary"]["avg_daily_burden"] is None
    assert payload["daily_life"]["medications"]["taken_doses"] == 1
    assert payload["daily_life"]["medications"]["confirmed_missed_doses"] == 1
    assert payload["daily_life"]["medications"]["unrecorded_doses"] == 5


@pytest.mark.asyncio
async def test_patient_overview_api_auth_and_period_validation():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Unauthenticated must be rejected
        res = await client.get("/api/v1/analytics/patient-overview?days=30")
        assert res.status_code in (401, 403)

        # Register or login self-contained test patient
        test_email = "overview_qa_patient@menocare.com"
        test_pw = "SecurePass123#"
        await client.post(
            "/api/v1/auth/register",
            json={
                "email": test_email,
                "password": test_pw,
                "full_name": "QA Overview Patient",
                "role": "patient",
                "birth_year": 1978,
                "straw_stage": "early_transition",
            },
        )
        login_res = await client.post(
            "/api/v1/auth/login",
            json={"email": test_email, "password": test_pw},
        )
        assert login_res.status_code == 200
        token = login_res.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        # Invalid period rejected (HTTP 422)
        bad_res = await client.get("/api/v1/analytics/patient-overview?days=15", headers=headers)
        assert bad_res.status_code == 422

        # Valid period succeeds with metric_version 2.0.0
        ok_res = await client.get(
            "/api/v1/analytics/patient-overview?days=30&client_date=2026-12-01",
            headers=headers,
        )
        assert ok_res.status_code == 200
        data = ok_res.json()
        assert data["metric_version"] == "2.0.0"
        assert data["period"]["days"] == 30
        assert data["overall_summary"]["direction"] == "insufficient_data"

        # Backward compatibility of /charts
        charts_res = await client.get("/api/v1/analytics/charts?days=30", headers=headers)
        assert charts_res.status_code == 200
        assert "time_series_data" in charts_res.json()


def test_duplicate_same_day_assessment_uses_latest_without_merging():
    """Duplicate submissions on the same date must not merge stale answers from earlier partial rows."""
    today = date(2026, 12, 1)
    # First submission has 4 core symptoms (incomplete)
    partial_first = _make_assessment(
        today,
        {
            "CORE_VM_HF": 3,
            "CORE_VM_NS": 3,
            "CORE_SL_DIS": 3,
            "CORE_PS_MOOD": 3,
        },
    )
    # Second submission on the same date has only 2 different core symptoms (still incomplete!)
    # Before the fix, setdefault merged them into 6 symptoms (burden=18).
    # After the fix, the latest submission replaces the day's map, so it remains incomplete (None).
    partial_second = _make_assessment(
        today,
        {
            "CORE_PS_ANX": 2,
            "CORE_PH_FAT": 2,
        },
    )
    # Earlier day complete submission followed by a newer complete submission on the same date
    d1 = today - timedelta(days=1)
    complete_old = _make_assessment(d1, _full_core(1))
    complete_new = _make_assessment(d1, _full_core(3))

    payload = build_patient_overview_payload(
        local_today=today,
        days=7,
        timezone_label="UTC",
        assessments=[partial_first, partial_second, complete_old, complete_new],
        medications=[],
        med_logs=[],
        lab_reports=[],
        alerts=[],
        appointments=[],
    )
    by_date = {pt["date"]: pt for pt in payload["burden_series"]}
    assert by_date[today.isoformat()]["burden"] is None
    assert by_date[d1.isoformat()]["burden"] == 18.0
    assert payload["period"]["complete_days"] == 1


def test_burden_series_sma7_gaps_and_no_previous_period_leakage():
    """Missing/incomplete days must yield None for both burden and sma_7, and previous-period days must not leak into current sma_7."""
    today = date(2026, 12, 1)
    # Previous period day (today - 7) has high burden=24, should NOT leak into current 7d sma_7
    prev_day = today - timedelta(days=7)
    d_start = today - timedelta(days=6)  # first day of 7d window
    d_gap = today - timedelta(days=5)    # missing day
    d_end = today                        # last day of 7d window

    assessments = [
        _make_assessment(prev_day, _full_core(4)),  # 24
        _make_assessment(d_start, _full_core(1)),   # 6
        _make_assessment(d_end, _full_core(2)),     # 12
    ]
    payload = build_patient_overview_payload(
        local_today=today,
        days=7,
        timezone_label="UTC",
        assessments=assessments,
        medications=[],
        med_logs=[],
        lab_reports=[],
        alerts=[],
        appointments=[],
    )
    series = payload["burden_series"]
    assert len(series) == 7
    assert series[0]["date"] == d_start.isoformat()
    assert series[-1]["date"] == today.isoformat()

    by_date = {pt["date"]: pt for pt in series}
    # Gap day has None for both burden and sma_7
    assert by_date[d_gap.isoformat()]["burden"] is None
    assert by_date[d_gap.isoformat()]["sma_7"] is None
    # First day sma_7 uses only current-period days (6.0), not prev_day (24.0)
    assert by_date[d_start.isoformat()]["sma_7"] == 6.0
    # Last day sma_7 averages current-period complete days (6 + 12) / 2 = 9.0
    assert by_date[d_end.isoformat()]["sma_7"] == 9.0


def test_three_day_states_latest_dates_and_stale_direction_guard():
    """Verify complete/incomplete/missing status, separate latest_recorded_date vs latest_complete_date, and stale-data guard."""
    today = date(2026, 12, 1)
    # 30d window: 2026-11-02 .. 2026-12-01
    # Complete days early in period (Nov 2, 3, 4) with burden 6, plus prev period complete days with burden 18
    assessments = [
        _make_assessment(date(2026, 10, 20), _full_core(3)),
        _make_assessment(date(2026, 10, 21), _full_core(3)),
        _make_assessment(date(2026, 10, 22), _full_core(3)),
        _make_assessment(date(2026, 11, 2), _full_core(1)),
        _make_assessment(date(2026, 11, 3), _full_core(1)),
        _make_assessment(date(2026, 11, 4), _full_core(1)),
        # Incomplete check-in on Nov 10 (must be latest_recorded_date, NOT latest_complete_date)
        _make_assessment(date(2026, 11, 10), {"CORE_VM_HF": 2, "CORE_SL_DIS": 1}),
        # Future-dated assessment (must be excluded)
        _make_assessment(date(2026, 12, 5), _full_core(4)),
    ]

    payload = build_patient_overview_payload(
        local_today=today,
        days=30,
        timezone_label="UTC",
        assessments=assessments,
        medications=[],
        med_logs=[],
        lab_reports=[],
        alerts=[],
        appointments=[],
    )
    assert payload["period"]["start_date"] == "2026-11-02"
    assert payload["period"]["end_date"] == "2026-12-01"
    assert payload["period"]["latest_recorded_date"] == "2026-11-10"
    assert payload["period"]["latest_complete_date"] == "2026-11-04"
    # Stale data (> 15 days since latest complete check-in on Nov 4) must NOT claim improving/worsening
    assert payload["overall_summary"]["direction"] == "insufficient_data"

    by_date = {pt["date"]: pt for pt in payload["burden_series"]}
    assert by_date["2026-11-02"]["status"] == "complete"
    assert by_date["2026-11-02"]["burden"] == 6.0
    assert by_date["2026-11-10"]["status"] == "incomplete"
    assert by_date["2026-11-10"]["burden"] is None
    assert by_date["2026-11-10"]["sma_7"] is None
    assert by_date["2026-11-11"]["status"] == "missing"
    assert by_date["2026-11-11"]["burden"] is None


def test_period_scoped_dates_and_year_leap_boundaries():
    """Verify period-scoped latest dates when current period is empty despite older history, plus leap-day/year boundaries."""
    # 1. Historical data exists in previous period, 0 records in current 7d period
    today = date(2024, 3, 2)  # spans leap day 2024-02-29
    old_only = [_make_assessment(date(2024, 2, 10), _full_core(2))]
    empty_curr = build_patient_overview_payload(
        local_today=today,
        days=7,
        timezone_label="UTC",
        assessments=old_only,
        medications=[],
        med_logs=[],
        lab_reports=[],
        alerts=[],
        appointments=[],
    )
    assert empty_curr["period"]["start_date"] == "2024-02-25"
    assert empty_curr["period"]["end_date"] == "2024-03-02"
    assert empty_curr["period"]["latest_recorded_date"] is None
    assert empty_curr["period"]["latest_complete_date"] is None
    assert any(pt["date"] == "2024-02-29" for pt in empty_curr["burden_series"])

    # 2. Year boundary (2024-12-29 .. 2025-01-04)
    yr_today = date(2025, 1, 4)
    yr_assessments = [
        _make_assessment(date(2024, 12, 31), _full_core(2)),
        _make_assessment(date(2025, 1, 1), _full_core(3)),
    ]
    yr_payload = build_patient_overview_payload(
        local_today=yr_today,
        days=7,
        timezone_label="America/New_York",
        assessments=yr_assessments,
        medications=[],
        med_logs=[],
        lab_reports=[],
        alerts=[],
        appointments=[],
    )
    assert yr_payload["period"]["start_date"] == "2024-12-29"
    assert yr_payload["period"]["end_date"] == "2025-01-04"
    assert yr_payload["period"]["latest_recorded_date"] == "2025-01-01"
    assert yr_payload["period"]["latest_complete_date"] == "2025-01-01"


