"""Unit tests for cold-start suppression and two-tier alert temporal gating."""

from datetime import date, timedelta
import pytest
from backend.app.analytics.differential import DifferentialScreeningEngine
from backend.app.analytics.anomaly import AnomalyAlertEngine

CORE_CODES = ("VM_HF", "VM_NS", "SL_SQ", "PS_MD", "PS_AX", "PH_FT")


def _complete_daily_records(num_days: int, *, overrides: dict | None = None) -> list[dict]:
    """Builds `num_days` complete unique observation days <= today with all 6 core symptoms."""
    today = date.today()
    overrides = overrides or {}
    records: list[dict] = []
    for offset in range(num_days - 1, -1, -1):
        day_iso = (today - timedelta(days=offset)).isoformat()
        for code in CORE_CODES:
            records.append({
                "question_code": code,
                "intensity": overrides.get(code, 1),
                "date": day_iso,
            })
    return records


def test_day_1_poi_suppression_under_age_40():
    """Verifies that a single day's log from a patient aged <40 does NOT trigger a premature POI alert."""
    today_iso = date.today().isoformat()
    # Day 1: Patient age 36 logs severe hot flashes (intensity 3)
    daily_records = [
        {"question_code": "VM_HF", "intensity": 3, "date": today_iso, "notes": "Having severe hot flushes."}
    ]
    bleeding_records = [{"status": "none", "duration_days": 0, "record_date": today_iso}]
    verified_labs = {}  # No lab report yet

    alerts = AnomalyAlertEngine.check_for_anomalies(
        patient_id="patient-cold-start-01",
        doctor_id=None,
        doctor_name=None,
        patient_age=36,  # Age < 40
        straw_stage="early_transition",
        daily_records=daily_records,
        bleeding_records=bleeding_records,
        verified_labs=verified_labs,
        total_recorded_days=1,  # Day 1!
    )

    # Confirm POI is NOT triggered on Day 1!
    poi_alert = next((a for a in alerts if "POI" in a["condition_code"]), None)
    assert poi_alert is None, "POI alert must be suppressed on Day 1 without >=30 complete observation days."


def test_day_1_red_flag_immediate_trigger():
    """Verifies that acute clinical red flags (e.g. Postmenopausal Bleeding) DO alert immediately on Day 1."""
    today_iso = date.today().isoformat()
    # Day 1: Postmenopausal patient logs spotting
    daily_records = [{"question_code": "VM_HF", "intensity": 2, "date": today_iso}]
    bleeding_records = [{"status": "spotting", "duration_days": 1, "record_date": today_iso}]

    alerts = AnomalyAlertEngine.check_for_anomalies(
        patient_id="patient-pmb-01",
        doctor_id=None,
        doctor_name=None,
        patient_age=56,
        straw_stage="early_postmenopause",  # 12+ months amenorrhea
        daily_records=daily_records,
        bleeding_records=bleeding_records,
        verified_labs={},
        total_recorded_days=1,  # Day 1!
    )

    red_flag = next((a for a in alerts if a["condition_code"] == "RED_PMB"), None)
    assert red_flag is not None, "Postmenopausal bleeding red flag must trigger immediately on Day 1."
    assert red_flag["confidence_score"] == 95.0


def test_true_poi_triggers_with_verified_labs_and_amenorrhea():
    """Verifies that true POI triggers after >=30 complete observation days when FSH >=25 and amenorrhea are met."""
    daily_records = _complete_daily_records(30, overrides={"VM_HF": 3})
    bleeding_records = [{"status": "none", "duration_days": 0, "record_date": date.today().isoformat()}]
    verified_labs = {
        "FSH": 38.5,  # Confirmed postmenopausal FSH
        "Estradiol": 14.0,  # Low estradiol
    }

    alerts = AnomalyAlertEngine.check_for_anomalies(
        patient_id="patient-true-poi-01",
        doctor_id=None,
        doctor_name=None,
        patient_age=33,  # Under 40
        straw_stage="late_transition",
        daily_records=daily_records,
        bleeding_records=bleeding_records,
        verified_labs=verified_labs,
        total_recorded_days=30,
        amenorrhea_days=120,
    )

    poi_alert = next((a for a in alerts if a["condition_code"] == "POI_EARLY_MENOPAUSE"), None)
    assert poi_alert is not None
    assert poi_alert["confidence_score"] >= 80.0
