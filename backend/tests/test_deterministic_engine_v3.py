"""Comprehensive 37-scenario Real-World & Adversarial Test Suite for Deterministic Engine v3.0.

Validates:
- Group A: Single Canonical Symptom Score invariance across 7d / 30d / 60d / 90d & cross-portal parity
- Group B: Consistency, 4-day brief pause, becoming inconsistent (honest refusal), 45d dropout + 5d re-anchor,
           sparse 10% adherence, intermittent logging, flare-only informative missingness, 180d healthy noise
- Group C: 29d + incomplete days, Day-1 backfilling ("parking-lot effect"), duplicate same-day, corrupt values,
           straight-lining variance guard
- Group D: Lab SI <-> US unit normalization, chronological latest-wins, freshness TTL (fresh/aging/expired),
           negative/rule-out lab suppression, serial Reference Change Value (RCV)
- Group E: Surgical (hysterectomy, bilateral oophorectomy), hormonal IUD (Mirena), early continuous HRT
           breakthrough spotting vs heavy bleeding, vasomotor domino discount, true multi-morbidity, cluster arbitration
- Group F: Hamed-Rao Modified Mann-Kendall + Theil-Sen MCID, BH-FDR, gap-safe moving averages, calendar EWMA,
           5-day spike cluster span, Median/MAD noisy vs steady spikes, unified AnomalyDetectionService,
           alert hysteresis & 30-day cooldown
- Group G: Menopause-aware Next Predicted Period engine (regular, perimenopausal variable, late-transition skip,
           overdue + pregnancy check, postmenopausal/surgical/IUD exclusions, insufficient data, spotting guard, API)
"""

from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace
import uuid
import pytest
from httpx import AsyncClient, ASGITransport

from backend.app.main import app
from backend.app.core.database import engine, Base
from backend.app.analytics.canonical_score import (
    classify_continuity,
    compute_canonical_symptom_score,
    detect_reporting_bias,
    detect_straight_lining,
)
from backend.app.analytics.cycle_predictor import predict_next_period
from backend.app.analytics.differential import DifferentialScreeningEngine
from backend.app.analytics.anomaly import AnomalyAlertEngine
from backend.app.analytics.eligibility import evaluate_observation_eligibility
from backend.app.analytics.engine import DeterministicAnalyticsEngine
from backend.app.analytics.lab_normalizer import normalize_lab_panel
from backend.app.analytics.overview_summary import build_patient_overview_payload
from backend.app.services.anomaly_detection_service import AnomalyDetectionService

CORE_CODES = ("VM_HF", "VM_NS", "SL_SQ", "PS_MD", "PS_AX", "PH_FT")
REF_TODAY = date(2026, 12, 13)


def _day_records(
    day: date,
    intensities: dict[str, int] | None = None,
    *,
    notes: str | None = None,
    completed_at: datetime | None = None,
    assessment_id: str | None = None,
    extra_codes: dict[str, int] | None = None,
) -> list[dict]:
    intensities = intensities if intensities is not None else {}
    if isinstance(intensities, int):
        intensities = {c: intensities for c in CORE_CODES}
    rows: list[dict] = []
    for idx, code in enumerate(CORE_CODES):
        rec: dict = {
            "date": day.isoformat(),
            "question_code": code,
            "intensity": intensities.get(code, 1),
        }
        if idx == 0 and notes:
            rec["notes"] = notes
        if completed_at is not None:
            rec["completed_at"] = completed_at
        if assessment_id is not None:
            rec["assessment_id"] = assessment_id
        rows.append(rec)
    for code, val in (extra_codes or {}).items():
        rec = {"date": day.isoformat(), "question_code": code, "intensity": val}
        if completed_at is not None:
            rec["completed_at"] = completed_at
        if assessment_id is not None:
            rec["assessment_id"] = assessment_id
        rows.append(rec)
    return rows


def _range_records(
    num_days: int,
    *,
    end_date: date = REF_TODAY,
    val_fn=None,
    notes_fn=None,
    completed_at_fn=None,
    extra_fn=None,
) -> list[dict]:
    rows: list[dict] = []
    for offset in range(num_days - 1, -1, -1):
        d = end_date - timedelta(days=offset)
        vals = val_fn(offset, d) if val_fn else {c: 1 for c in CORE_CODES}
        if isinstance(vals, int):
            vals = {c: vals for c in CORE_CODES}
        rows.extend(
            _day_records(
                d,
                vals,
                notes=notes_fn(offset, d) if notes_fn else None,
                completed_at=completed_at_fn(offset, d) if completed_at_fn else None,
                extra_codes=extra_fn(offset, d) if extra_fn else None,
            )
        )
    return rows


def _make_assessment_obj(day: date, intensity_map: dict[str, int], *, idx: int = 0):
    responses = [SimpleNamespace(question_code=k, intensity=v) for k, v in intensity_map.items()]
    return SimpleNamespace(
        id=f"a-{day.isoformat()}-{idx}",
        assessment_date=day,
        completed_at=datetime.combine(day, datetime.min.time(), tzinfo=timezone.utc) + timedelta(hours=10),
        responses=responses,
    )


# ============================================================================
# GROUP A: SINGLE CANONICAL SYMPTOM SCORE INVARIANCE (7d / 30d / 60d / 90d)
# ============================================================================


def test_canonical_score_invariant_across_7_30_60_90_history_toggles():
    """Scenario 1: Calm 75d (burden 6) + rough 7d (burden 18) -> SAME canonical score across 7/30/60/90."""
    assessments = []
    daily_records = []
    for offset in range(89, -1, -1):
        d = REF_TODAY - timedelta(days=offset)
        val = 3 if offset < 7 else 1  # 18/24 last 7d vs 6/24 prior 83d
        imap = {c: val for c in CORE_CODES}
        assessments.append(_make_assessment_obj(d, imap))
        daily_records.extend(_day_records(d, imap))

    scores = {}
    directions = {}
    window_avgs = {}
    for w in (7, 30, 60, 90):
        payload = build_patient_overview_payload(
            local_today=REF_TODAY,
            days=w,
            timezone_label="UTC",
            assessments=assessments,
            medications=[],
            med_logs=[],
            lab_reports=[],
            alerts=[],
            appointments=[],
            all_time_daily_records=daily_records,
        )
        scores[w] = payload["overall_summary"]["avg_daily_burden"]
        directions[w] = payload["overall_summary"]["direction"]
        window_avgs[w] = payload["history_window_summary"]["window_avg_burden"]
        assert payload["canonical_symptom_score"]["score"] == scores[w]
        assert len(payload["burden_series"]) == w

    # Canonical score & direction MUST be 100% identical across all 4 toggles!
    assert len(set(scores.values())) == 1, f"Canonical score mutated across windows: {scores}"
    assert len(set(directions.values())) == 1, f"Canonical direction mutated: {directions}"
    assert directions[30] == "worsening"
    # While the history chart window average genuinely reflects 7d (18.0) vs 90d (~6.9)
    assert window_avgs[7] == 18.0
    assert window_avgs[90] < 9.0


def test_stale_score_never_masquerades_as_live():
    """Scenario 3: 40 complete days ending 20 days ago -> score is None with explicit last_known_score."""
    records = _range_records(40, end_date=REF_TODAY - timedelta(days=20), val_fn=lambda o, d: 2)
    score = compute_canonical_symptom_score(records, today=REF_TODAY, lifetime_complete_days=40)
    assert score["score"] is None
    assert score["status"] in ("inconsistent_recent_data", "stale_data")
    assert score["direction"] == "insufficient_data"
    assert score["last_known_score"] is not None
    assert score["last_known_score"]["score"] == 12.0
    assert score["last_known_score"]["as_of_date"] == (REF_TODAY - timedelta(days=20)).isoformat()


# ============================================================================
# GROUP B: CONSISTENCY, 4-DAY BRIEF PAUSE, INCONSISTENCY & DROPOUT
# ============================================================================


def test_100_day_consistent_misses_4_days_brief_pause_keeps_baseline_and_freezes_spikes():
    """Scenario 4: 100 consistent days then 4 missed days -> brief_pause, score intact, screening open."""
    records = _range_records(100, end_date=REF_TODAY - timedelta(days=4), val_fn=lambda o, d: 2)
    score = compute_canonical_symptom_score(records, today=REF_TODAY, lifetime_complete_days=100)
    cont = classify_continuity(records, today=REF_TODAY, lifetime_complete_days=100)

    assert score["status"] == "ok"
    assert score["score"] == 12.0
    assert cont["state"] == "brief_pause"
    assert cont["screening_gate"] == "open"
    assert cont["freeze_acute_spikes"] is True


def test_100_day_consistent_misses_4_days_1_rough_return_day_no_false_spike_3_severe_days_catches():
    """Scenarios 5 & 6: 1 rough return day after 4d gap -> NO spike; 3 severe return days -> real spike caught."""
    base_100 = _range_records(100, end_date=REF_TODAY - timedelta(days=5), val_fn=lambda o, d: 1)
    # Scenario 5: 1 rough return day today after 4-day gap (missing days -4, -3, -2, -1)
    one_return = base_100 + _day_records(REF_TODAY, {c: 1 if c != "VM_HF" else 4 for c in CORE_CODES})
    alerts_one = AnomalyAlertEngine.check_for_anomalies(
        patient_id="p-4d-1",
        doctor_id=None,
        doctor_name=None,
        patient_age=48,
        straw_stage="early_transition",
        daily_records=one_return,
        bleeding_records=[],
        verified_labs={},
        today=REF_TODAY,
    )
    assert not any(a["trigger_type"] == "statistical_spike" for a in alerts_one)

    # Scenario 6: 3 severe return days after 4-day gap (base ended -7, missed -6..-3, returned -2, -1, 0)
    base_earlier = _range_records(100, end_date=REF_TODAY - timedelta(days=7), val_fn=lambda o, d: 1)
    three_return = base_earlier + _range_records(
        3,
        end_date=REF_TODAY,
        val_fn=lambda o, d: {c: 4 if c == "VM_HF" else 1 for c in CORE_CODES},
    )
    alerts_three = AnomalyAlertEngine.check_for_anomalies(
        patient_id="p-4d-3",
        doctor_id=None,
        doctor_name=None,
        patient_age=48,
        straw_stage="early_transition",
        daily_records=three_return,
        bleeding_records=[],
        verified_labs={},
        today=REF_TODAY,
    )
    spikes = [a for a in alerts_three if a["trigger_type"] == "statistical_spike"]
    assert len(spikes) == 1
    assert spikes[0]["condition_code"] == "VM_HF"


def test_100_day_consistent_becomes_inconsistent_honest_refusal_no_cheating():
    """Scenario 7: Consistent for 100d, then becomes inconsistent (only 5 scattered days in last 30d)."""
    old_consistent = _range_records(100, end_date=REF_TODAY - timedelta(days=35), val_fn=lambda o, d: 2)
    scattered_recent = []
    for off in (28, 21, 14, 7, 1):
        scattered_recent.extend(_day_records(REF_TODAY - timedelta(days=off), {c: 3 for c in CORE_CODES}))
    records = old_consistent + scattered_recent

    score = compute_canonical_symptom_score(records, today=REF_TODAY, lifetime_complete_days=105)
    cont = classify_continuity(records, today=REF_TODAY, lifetime_complete_days=105)

    assert score["score"] is None
    assert score["status"] == "inconsistent_recent_data"
    assert "inconsistent" in score["headline"].lower()
    assert cont["screening_gate"] == "paused"

    # Chronic Tier B screenings MUST NOT fire while inconsistent/paused
    screenings = DifferentialScreeningEngine.evaluate_patient_differential(
        patient_age=47,
        straw_stage="early_transition",
        daily_records=records,
        bleeding_records=[],
        verified_labs={"TSH": 8.0, "Free T4": 0.6},
        today=REF_TODAY,
    )
    assert screenings == []


def test_100_day_dropout_45d_pauses_tier_b_keeps_tier_a_and_reanchors_after_5_fresh_days():
    """Scenarios 8 & 9: 45d gap pauses Tier B (keeps Tier A red flags); 5 fresh days re-anchor smoothly."""
    old_100 = _range_records(100, end_date=REF_TODAY - timedelta(days=46), val_fn=lambda o, d: 1)

    # 1 bad day after 45d dropout + postmenopausal spotting -> Tier A fires, Tier B stays paused!
    after_1d = old_100 + _day_records(REF_TODAY, {c: 3 for c in CORE_CODES})
    alerts = AnomalyAlertEngine.check_for_anomalies(
        patient_id="p-drop",
        doctor_id=None,
        doctor_name=None,
        patient_age=55,
        straw_stage="early_postmenopause",
        daily_records=after_1d,
        bleeding_records=[{"record_date": REF_TODAY.isoformat(), "status": "spotting"}],
        verified_labs={"TSH": 9.0, "Free T4": 0.5},
        today=REF_TODAY,
    )
    codes = {a["condition_code"] for a in alerts}
    assert "RED_PMB" in codes
    assert "THYROID_HYPO" not in codes

    # Complete 5 fresh complete days -> re-anchor succeeds!
    reanchored = old_100 + _range_records(5, end_date=REF_TODAY, val_fn=lambda o, d: 3)
    cont = classify_continuity(reanchored, today=REF_TODAY, lifetime_complete_days=105)
    score = compute_canonical_symptom_score(reanchored, today=REF_TODAY, lifetime_complete_days=105)
    assert cont["screening_gate"] == "degraded"
    assert score["status"] == "ok"
    assert score["score"] == 18.0


def test_30_days_spread_over_10_months_blocked_by_active_density():
    """Scenario 10: 30 complete days spaced 10 days apart (10% adherence) -> Tier B paused."""
    records = []
    for idx in range(30):
        d = REF_TODAY - timedelta(days=idx * 10)
        records.extend(_day_records(d, {c: 3 for c in CORE_CODES}))

    screenings, ctx = DifferentialScreeningEngine.evaluate_patient_differential_with_context(
        patient_age=47,
        straw_stage="early_transition",
        daily_records=records,
        bleeding_records=[],
        verified_labs={"TSH": 8.0},
        today=REF_TODAY,
    )
    assert ctx["screening_gate"] == "paused"
    assert screenings == []


def test_flare_only_reporting_bias_detector_and_180_day_healthy_zero_false_positives():
    """Scenarios 11, 12 & 13: Flare-only logging flagged; healthy 180d logger gets 0% Tier B false positives."""
    # Flare-only: isolated high-burden days vs mild consecutive stretches
    flare_records = []
    # 5 consecutive calm days (burden 6)
    for off in range(45, 40, -1):
        flare_records.extend(_day_records(REF_TODAY - timedelta(days=off), 1))
    # 5 isolated severe flare days separated by 6+ days (burden 20)
    for off in (32, 24, 16, 8, 0):
        flare_records.extend(_day_records(REF_TODAY - timedelta(days=off), {"VM_HF": 3, "VM_NS": 3, "SL_SQ": 4, "PS_MD": 4, "PS_AX": 3, "PH_FT": 3}))
    bias = detect_reporting_bias(flare_records, today=REF_TODAY)
    assert bias["reporting_bias_suspected"] is True
    assert bias["discount_factor"] < 1.0

    # Healthy 180-day consistent logger with occasional normal bad days & 1 stale note from 120d ago:
    # 7 scattered high-fatigue days across 180d (2 inside last 60d), 2 cold days across 180d, 1 old note
    fatigue_spike_offsets = {170, 145, 120, 95, 70, 40, 15}
    cold_offsets = {150, 20}
    healthy_180 = _range_records(
        180,
        end_date=REF_TODAY,
        val_fn=lambda o, d: {
            "VM_HF": 1,
            "VM_NS": 1,
            "SL_SQ": 1,
            "PS_MD": 1,
            "PS_AX": 1,
            "PH_FT": 3 if o in fatigue_spike_offsets else 1,
        },
        notes_fn=lambda o, d: "Feeling bloated and constipated today." if o == 120 else None,
        extra_fn=lambda o, d: {"ROT_THY_CHL": 2 if o in cold_offsets else 0} if o % 3 == 0 else None,
    )
    screenings = DifferentialScreeningEngine.evaluate_patient_differential(
        patient_age=48,
        straw_stage="early_transition",
        daily_records=healthy_180,
        bleeding_records=[],
        verified_labs={},
        today=REF_TODAY,
    )
    assert screenings == [], f"Healthy 180d logger should have 0 Tier B false positives, got {screenings}"


# ============================================================================
# GROUP C: BACKFILLING ("PARKING LOT"), STRAIGHT-LINING & DATA INTEGRITY
# ============================================================================


def test_day_1_backfilling_30_days_in_one_afternoon_blocked_by_gate():
    """Scenario 15: Backfilling 30 past days on Day 1 (>72h lag) is capped at 3 days -> gate stays locked."""
    post_guard_now = datetime(2026, 12, 20, 15, 0, tzinfo=timezone.utc)
    ref_day = date(2026, 12, 20)
    # All 30 past dates submitted at the same afternoon timestamp!
    backfilled = _range_records(
        30,
        end_date=ref_day,
        val_fn=lambda o, d: 3,
        completed_at_fn=lambda o, d: post_guard_now,
    )
    elig = evaluate_observation_eligibility(backfilled, today=ref_day)
    # Days 0, 1, 2, 3 (within 72h) = 3-4 prospective days; remaining ~26 are backfilled -> capped at +3!
    assert elig["backfilled_valid_observation_days"] >= 25
    assert elig["gate_count_observation_days"] <= 7
    assert elig["is_eligible"] is False

    screenings = DifferentialScreeningEngine.evaluate_patient_differential(
        patient_age=47,
        straw_stage="early_transition",
        daily_records=backfilled,
        bleeding_records=[],
        verified_labs={"TSH": 9.0, "Free T4": 0.5},
        today=ref_day,
    )
    assert screenings == []


def test_straight_lining_detector_and_corrupt_values():
    """Scenarios 17 & 18: 14 straight days of identical 2,2,2,2,2,2 flagged; corrupt rows ignored once 30d reached."""
    flat = _range_records(14, end_date=REF_TODAY, val_fn=lambda o, d: 2)
    sl = detect_straight_lining(flat, today=REF_TODAY)
    assert sl["low_response_variance"] is True
    assert sl["longest_identical_streak_days"] == 14

    # 30-day baseline + corrupt rows
    flat_30 = _range_records(30, end_date=REF_TODAY, val_fn=lambda o, d: 2)
    corrupt = flat_30 + [
        {"date": REF_TODAY.isoformat(), "question_code": "VM_HF", "intensity": float("nan")},
        {"date": REF_TODAY.isoformat(), "question_code": "VM_NS", "intensity": True},
        {"date": (REF_TODAY + timedelta(days=5)).isoformat(), "question_code": "VM_HF", "intensity": 4},
    ]
    score = compute_canonical_symptom_score(corrupt, today=REF_TODAY)
    assert score["score"] == 12.0


def test_new_patient_30_day_buffer_blocks_day1_score_and_longitudinal_anomalies():
    """Day 1 and Day 29 return 'Not enough data' (score=None) and zero pattern/spike anomalies; Day 30 unlocks."""
    day1 = _day_records(REF_TODAY, {"VM_HF": 3, "VM_NS": 2, "SL_SQ": 3, "PS_MD": 2, "PS_AX": 1, "PH_FT": 0})
    s1 = compute_canonical_symptom_score(day1, today=REF_TODAY)
    assert s1["score"] is None
    assert s1["tier"] is None
    assert s1["status"] == "building_baseline"
    assert s1["direction_label"] == "Not enough data"
    assert s1["baseline_days_collected"] == 1
    assert s1["baseline_days_required"] == 30

    alerts_day1 = AnomalyAlertEngine.check_for_anomalies(
        patient_id="pat-day1-buffer",
        doctor_id=None,
        doctor_name=None,
        patient_age=48,
        straw_stage="early_transition",
        daily_records=day1,
        bleeding_records=[],
        verified_labs={"TSH": 12.0, "FSH": 45.0},
        total_recorded_days=1,
        today=REF_TODAY,
    )
    assert alerts_day1 == []

    # Day 29 is still in the 30-day buffer
    days29 = _range_records(29, end_date=REF_TODAY, val_fn=lambda o, d: 2)
    s29 = compute_canonical_symptom_score(days29, today=REF_TODAY)
    assert s29["score"] is None
    assert s29["status"] == "building_baseline"
    assert AnomalyDetectionService.evaluate_symptom_anomalies("pat-d29", days29, REF_TODAY) == []

    # Day 30 unlocks canonical symptom score
    days30 = _range_records(30, end_date=REF_TODAY, val_fn=lambda o, d: 2)
    s30 = compute_canonical_symptom_score(days30, today=REF_TODAY)
    assert s30["status"] == "ok"
    assert s30["score"] == 12.0


# ============================================================================
# GROUP D: LAB SI CONVERSION, CHRONOLOGY, FRESHNESS TTL, RULE-OUT & RCV
# ============================================================================


def test_lab_si_unit_conversion_chronological_rule_out_ttl_and_rcv():
    """Scenarios 19-23: SI conversion, latest-wins rule-out, expired TTL, and serial RCV."""
    records_30 = _range_records(30, end_date=REF_TODAY, val_fn=lambda o, d: {"VM_HF": 1, "VM_NS": 0, "SL_SQ": 2, "PS_MD": 1, "PS_AX": 1, "PH_FT": 3})

    # 1. SI units: Glucose 6.8 mmol/L (122.5 mg/dL), Hemoglobin 108 g/L (10.8 g/dL), LDL 4.2 mmol/L (162.4 mg/dL)
    si_labs = [
        {"analyte_name": "Fasting Glucose", "numeric_value": 6.8, "unit": "mmol/L", "report_date": REF_TODAY - timedelta(days=10)},
        {"analyte_name": "Hemoglobin", "numeric_value": 108.0, "unit": "g/L", "report_date": REF_TODAY - timedelta(days=10)},
        {"analyte_name": "LDL", "numeric_value": 4.2, "unit": "mmol/L", "report_date": REF_TODAY - timedelta(days=10)},
    ]
    si_screenings = DifferentialScreeningEngine.evaluate_patient_differential(
        patient_age=52,
        straw_stage="early_postmenopause",
        daily_records=records_30,
        bleeding_records=[],
        verified_labs={},
        lab_observations=si_labs,
        today=REF_TODAY,
    )
    si_codes = {s["condition_code"] for s in si_screenings}
    assert "METABOLIC_SYNDROME_T2D" in si_codes
    assert "IRON_DEFICIENCY_ANEMIA" in si_codes
    assert "CVD_DYSLIPIDEMIA" in si_codes

    # 2. Unordered DB lab rows: old TSH 6.8 (200d ago) + fresh normal TSH 2.0 (5d ago) -> THYROID_HYPO RULED OUT!
    unordered_tsh = [
        {"analyte_name": "TSH", "numeric_value": 2.0, "unit": "uIU/mL", "report_date": REF_TODAY - timedelta(days=5)},
        {"analyte_name": "TSH", "numeric_value": 6.8, "unit": "uIU/mL", "report_date": REF_TODAY - timedelta(days=200)},
    ]
    tsh_screenings, tsh_ctx = DifferentialScreeningEngine.evaluate_patient_differential_with_context(
        patient_age=47,
        straw_stage="early_transition",
        daily_records=records_30,
        bleeding_records=[],
        verified_labs={},
        lab_observations=unordered_tsh,
        today=REF_TODAY,
    )
    assert not any(s["condition_code"] == "THYROID_HYPO" for s in tsh_screenings)
    assert "THYROID_HYPO" in tsh_ctx["suppressed_rules"]

    # 3. Expired lab (>365 days old) has 0% trigger weight & appears in lab_audit.expired
    expired_ferritin = [
        {"analyte_name": "Ferritin", "numeric_value": 14.0, "unit": "ng/mL", "report_date": REF_TODAY - timedelta(days=410)},
    ]
    exp_screenings, exp_ctx = DifferentialScreeningEngine.evaluate_patient_differential_with_context(
        patient_age=47,
        straw_stage="early_transition",
        daily_records=records_30,
        bleeding_records=[],
        verified_labs={},
        lab_observations=expired_ferritin,
        today=REF_TODAY,
    )
    assert not any(s["condition_code"] == "IRON_DEFICIENCY_ANEMIA" for s in exp_screenings)
    assert len(exp_ctx["lab_audit"]["expired"]) == 1

    # 4. Serial RCV: Ferritin 68 -> 26 (-61.8% > 40% RCV) flagged; TSH 4.2 -> 4.5 (+7.1% < 45% RCV) NOT flagged
    panel = normalize_lab_panel(
        lab_observations=[
            {"analyte_name": "Ferritin", "numeric_value": 68.0, "unit": "ng/mL", "report_date": REF_TODAY - timedelta(days=90)},
            {"analyte_name": "Ferritin", "numeric_value": 26.0, "unit": "ng/mL", "report_date": REF_TODAY - timedelta(days=5)},
            {"analyte_name": "TSH", "numeric_value": 4.2, "unit": "uIU/mL", "report_date": REF_TODAY - timedelta(days=90)},
            {"analyte_name": "TSH", "numeric_value": 4.5, "unit": "uIU/mL", "report_date": REF_TODAY - timedelta(days=5)},
        ],
        today=REF_TODAY,
    )
    rcv_analytes = {r["analyte"] for r in panel["rcv_alerts"]}
    assert "ferritin" in rcv_analytes
    assert "tsh" not in rcv_analytes


# ============================================================================
# GROUP E: SURGICAL, CONTRACEPTIVE, HRT & VASOMOTOR-DOMINO CONFOUNDERS
# ============================================================================


def test_hysterectomy_mirena_early_hrt_and_vasomotor_domino_confounders():
    """Scenarios 24-29: Hysterectomy excludes uterine flags, Mirena blocks false POI, early HRT softens spotting, domino discount."""
    records_30 = _range_records(30, end_date=REF_TODAY, val_fn=lambda o, d: 2)

    # 1. Post-hysterectomy hard-excludes RED_PMB, ENDOMETRIAL_HYPERPLASIA, UTERINE_FIBROIDS, ADENOMYOSIS
    hyst_alerts = AnomalyAlertEngine.check_for_anomalies(
        patient_id="p-hyst",
        doctor_id=None,
        doctor_name=None,
        patient_age=54,
        straw_stage="early_postmenopause",
        daily_records=records_30,
        bleeding_records=[{"record_date": REF_TODAY.isoformat(), "status": "heavy", "has_clots": True, "pelvic_pain_intensity": 3}],
        verified_labs={},
        surgical_history={"has_uterus": False, "hysterectomy": True},
        today=REF_TODAY,
    )
    assert not any(a["condition_code"] in ("RED_PMB", "ENDOMETRIAL_HYPERPLASIA", "UTERINE_FIBROIDS", "ADENOMYOSIS") for a in hyst_alerts)

    # 2. 36yo with Mirena IUD + 180d amenorrhea -> NO false POI without elevated FSH!
    mirena_screenings, mirena_ctx = DifferentialScreeningEngine.evaluate_patient_differential_with_context(
        patient_age=36,
        straw_stage="late_transition",
        daily_records=records_30,
        bleeding_records=[],
        verified_labs={},
        amenorrhea_days=180,
        active_medications=[{"name": "Mirena LNG-IUS", "is_active": True}],
        today=REF_TODAY,
    )
    assert not any(s["condition_code"] == "POI_EARLY_MENOPAUSE" for s in mirena_screenings)
    assert "POI_EARLY_MENOPAUSE" in mirena_ctx["suppressed_rules"]

    # 3. Early continuous combined HRT (started 35 days ago): light spotting -> warning, heavy+clots -> emergency!
    early_hrt = [{"name": "Bijuva Continuous Combined HRT", "is_active": True, "created_at": (REF_TODAY - timedelta(days=35)).isoformat()}]
    spotting_alerts = AnomalyAlertEngine.check_for_anomalies(
        patient_id="p-hrt-spot",
        doctor_id=None,
        doctor_name=None,
        patient_age=54,
        straw_stage="early_postmenopause",
        daily_records=records_30,
        bleeding_records=[{"record_date": REF_TODAY.isoformat(), "status": "spotting", "has_clots": False}],
        verified_labs={},
        active_medications=early_hrt,
        today=REF_TODAY,
    )
    pmb_spot = next(a for a in spotting_alerts if a["condition_code"] == "RED_PMB")
    assert pmb_spot["severity_level"] == "warning"

    heavy_alerts = AnomalyAlertEngine.check_for_anomalies(
        patient_id="p-hrt-heavy",
        doctor_id=None,
        doctor_name=None,
        patient_age=54,
        straw_stage="early_postmenopause",
        daily_records=records_30,
        bleeding_records=[{"record_date": REF_TODAY.isoformat(), "status": "heavy", "has_clots": True}],
        verified_labs={},
        active_medications=early_hrt,
        today=REF_TODAY,
    )
    pmb_heavy = next(a for a in heavy_alerts if a["condition_code"] == "RED_PMB")
    assert pmb_heavy["severity_level"] == "emergency"

    # 4. Vasomotor domino discount: severe night sweats (3.5/4) discounts Depression confidence
    domino_records = _range_records(
        30,
        end_date=REF_TODAY,
        val_fn=lambda o, d: {"VM_HF": 3, "VM_NS": 4, "SL_SQ": 3, "PS_MD": 3, "PS_AX": 2, "PH_FT": 3},
    )
    no_ns_records = _range_records(
        30,
        end_date=REF_TODAY,
        val_fn=lambda o, d: {"VM_HF": 1, "VM_NS": 0, "SL_SQ": 3, "PS_MD": 3, "PS_AX": 2, "PH_FT": 3},
    )
    dep_domino = next(
        s for s in DifferentialScreeningEngine.evaluate_patient_differential(
            patient_age=51, straw_stage="late_transition", daily_records=domino_records, bleeding_records=[], verified_labs={}, today=REF_TODAY
        )
        if s["condition_code"] == "PERIMENOPAUSAL_DEPRESSION"
    )
    dep_clean = next(
        s for s in DifferentialScreeningEngine.evaluate_patient_differential(
            patient_age=51, straw_stage="late_transition", daily_records=no_ns_records, bleeding_records=[], verified_labs={}, today=REF_TODAY
        )
        if s["condition_code"] == "PERIMENOPAUSAL_DEPRESSION"
    )
    assert dep_domino["confidence_score"] < dep_clean["confidence_score"]
    assert any("domino" in n.lower() for n in dep_domino["confounder_notes"])

    # 5. Cluster arbitration on overlapping gynecologic conditions
    gyn_bleed = [
        {"record_date": (REF_TODAY - timedelta(days=o)).isoformat(), "status": "heavy", "has_clots": True, "pelvic_pain_intensity": 3}
        for o in range(7, -1, -1)
    ] + [{"record_date": (REF_TODAY - timedelta(days=15)).isoformat(), "status": "spotting", "pelvic_pain_intensity": 3}]
    gyn_matches = DifferentialScreeningEngine.evaluate_patient_differential(
        patient_age=44,
        straw_stage="early_transition",
        daily_records=records_30,
        bleeding_records=gyn_bleed,
        verified_labs={"Hemoglobin": 10.5},
        today=REF_TODAY,
    )
    uterine_roles = [m["cluster_role"] for m in gyn_matches if m.get("cluster") == "uterine_bleeding"]
    assert "primary" in uterine_roles
    assert "secondary_differential" in uterine_roles


# ============================================================================
# GROUP F: STATISTICAL RIGOR, ROBUST SPIKES & ALERT HYSTERESIS / COOLDOWN
# ============================================================================


def test_hamed_rao_modified_mk_mcid_bh_fdr_and_gap_safe_sma():
    """Scenario 30: Modified MK + Theil-Sen MCID, BH-FDR, gap-safe min_periods, calendar EWMA."""
    # Tiny sub-MCID upward drift (+0.15 over 30d) -> stable despite monotonically increasing
    dates = [REF_TODAY - timedelta(days=29 - i) for i in range(30)]
    tiny_drift = [1.0 + (0.005 * i) for i in range(30)]
    res_tiny = DeterministicAnalyticsEngine.modified_mann_kendall_trend_test(
        tiny_drift, dates=dates, mcid_per_30d=0.4
    )
    assert res_tiny["meets_mcid"] is False
    assert res_tiny["trend"] == "stable"

    # Real clinically meaningful escalation (+2.4 over 30d) -> increasing
    real_rise = [1.0 + (0.08 * i) for i in range(30)]
    res_rise = DeterministicAnalyticsEngine.modified_mann_kendall_trend_test(
        real_rise, dates=dates, mcid_per_30d=0.4
    )
    assert res_rise["meets_mcid"] is True
    assert res_rise["trend"] == "increasing"
    assert res_rise["theil_sen_slope_per_30d"] >= 2.0

    # BH-FDR controls false discoveries across 10 pairs
    fdr = DeterministicAnalyticsEngine.apply_bh_fdr([0.001, 0.04, 0.045, 0.20, 0.50, 0.70, 0.80, 0.90, 0.95, 0.99], alpha=0.10)
    assert fdr[0]["significant"] is True
    assert fdr[1]["significant"] is False  # raw 0.04 adjusted to q > 0.10!

    # Gap-safe SMA with min_periods_map refuses to compute sma_30 from 2 points
    sparse_pts = [
        {"date": (REF_TODAY - timedelta(days=1)).isoformat(), "intensity": 3},
        {"date": REF_TODAY.isoformat(), "intensity": 4},
    ]
    sma = DeterministicAnalyticsEngine.compute_moving_averages(sparse_pts, min_periods_map={7: 3, 30: 10})
    assert sma[-1]["sma_7"] is None
    assert sma[-1]["sma_30"] is None

    # Calendar EWMA
    ewma = DeterministicAnalyticsEngine.compute_calendar_ewma(sparse_pts, half_life_days=10.0)
    assert len(ewma) == 2 and ewma[-1]["ewma"] is not None


def test_spike_cluster_span_noisy_baseline_and_unified_anomaly_service():
    """Scenario 31: Scattered 3 check-ins blocked; noisy baseline blocked; single-day spike blocked."""
    # 1. Scattered 3 high check-ins spaced 12 days apart -> blocked by 5-day max cluster span
    scattered = _range_records(14, end_date=REF_TODAY - timedelta(days=30), val_fn=lambda o, d: 1)
    for off in (24, 12, 0):
        scattered.extend(_day_records(REF_TODAY - timedelta(days=off), {c: 4 if c == "VM_HF" else 1 for c in CORE_CODES}))
    assert AnomalyAlertEngine._detect_recent_symptom_spike(scattered, today=REF_TODAY) is None

    # 2. Wildly noisy baseline (alternating 0 and 4) -> Median/MAD resists false spike on 3
    noisy = _range_records(
        20,
        end_date=REF_TODAY - timedelta(days=3),
        val_fn=lambda o, d: {c: (4 if o % 2 == 0 else 0) if c == "VM_HF" else 1 for c in CORE_CODES},
    ) + _range_records(
        3,
        end_date=REF_TODAY,
        val_fn=lambda o, d: {c: 3 if c == "VM_HF" else 1 for c in CORE_CODES},
    )
    assert AnomalyAlertEngine._detect_recent_symptom_spike(noisy, today=REF_TODAY) is None

    # 3. Unified AnomalyDetectionService rejects isolated 1-day spike & stale 4-month baseline fallback
    one_day_only = [
        {"question_code": "CORE_VM_HF", "intensity": 1, "date": (REF_TODAY - timedelta(days=20 - i)).isoformat()}
        for i in range(15)
    ] + [{"question_code": "CORE_VM_HF", "intensity": 4, "date": REF_TODAY.isoformat()}]
    assert AnomalyDetectionService.evaluate_symptom_anomalies("pat-1d", one_day_only, REF_TODAY) == []


def test_alert_hysteresis_cooldown_and_resolution():
    """Scenario 32: 30-day cooldown after ack unless +15% jump; resolution when ruled out or <45%."""
    now = datetime(2026, 12, 13, 12, 0, tzinfo=timezone.utc)
    prior_ack = [{
        "id": "al-1",
        "condition_code": "THYROID_HYPO",
        "trigger_type": "disease_pattern",
        "confidence_score": 65.0,
        "severity_level": "warning",
        "is_acknowledged_by_doctor": True,
        "is_acknowledged_by_patient": False,
        "created_at": now - timedelta(days=10),
    }]
    # Minor boundary fluctuation (65% -> 68%) within 30d cooldown -> suppressed!
    cand_minor = [{"condition_code": "THYROID_HYPO", "trigger_type": "disease_pattern", "confidence_score": 68.0, "severity_level": "warning"}]
    assert AnomalyAlertEngine.filter_with_hysteresis_and_cooldown(cand_minor, prior_ack, now_utc=now) == []

    # Major new objective evidence jump (65% -> 85%, +20 >= 15) -> emitted!
    cand_major = [{"condition_code": "THYROID_HYPO", "trigger_type": "disease_pattern", "confidence_score": 85.0, "severity_level": "urgent"}]
    assert len(AnomalyAlertEngine.filter_with_hysteresis_and_cooldown(cand_major, prior_ack, now_utc=now)) == 1

    # Resolution when fresh normal TSH suppresses THYROID_HYPO or score drops < 45%
    open_al = [{"id": "al-open", "condition_code": "THYROID_HYPO", "trigger_type": "disease_pattern"}]
    res = AnomalyAlertEngine.evaluate_alert_resolutions(open_al, [], {"THYROID_HYPO": "Ruled out by fresh normal TSH"})
    assert len(res) == 1 and res[0]["alert_id"] == "al-open"


# ============================================================================
# GROUP G: MENOPAUSE-AWARE NEXT PREDICTED PERIOD ENGINE
# ============================================================================


def test_cycle_prediction_regular_variable_overdue_exclusions_and_spotting():
    """Scenarios 33-37: Regular 28d, variable perimenopause, overdue+pregnancy note, hard exclusions, spotting."""
    # 1. Regular 28-day cycles (5 periods: -122, -94, -66, -38, -10) + isolated spotting mid-cycle
    reg_records = []
    for start_off in (122, 94, 66, 38, 10):
        for k in range(5):
            reg_records.append({"record_date": (REF_TODAY - timedelta(days=start_off - k)).isoformat(), "status": "normal"})
    # Isolated spotting day mid-cycle MUST NOT split or start a fake cycle
    reg_records.append({"record_date": (REF_TODAY - timedelta(days=24)).isoformat(), "status": "spotting"})

    reg = predict_next_period(
        bleeding_records=reg_records,
        straw_stage="reproductive_late",
        patient_age=42,
        today=REF_TODAY,
    )
    assert reg["status"] == "predicted"
    assert reg["estimated_cycle_length_days"] == 28.0
    assert reg["predicted_next_start"] == (REF_TODAY + timedelta(days=18)).isoformat()
    assert reg["regularity"] == "regular"
    assert reg["confidence"] == "high"
    assert reg["episodes_detected"] == 5

    # 2. Perimenopausal variable cycles (24, 35, 25, 39 -> range 15d >= 7d)
    var_records = []
    for start_off in (133, 109, 74, 49, 10):
        for k in range(4):
            var_records.append({"record_date": (REF_TODAY - timedelta(days=start_off - k)).isoformat(), "status": "normal"})
    var = predict_next_period(
        bleeding_records=var_records,
        straw_stage="early_transition",
        patient_age=47,
        today=REF_TODAY,
    )
    assert var["regularity"] == "perimenopausal_variable"
    assert var["confidence"] == "low"
    assert any("STRAW+10" in n for n in var["clinical_notes"])

    # 3. Overdue period (last period 50d ago, age 44) -> overdue + pregnancy plausibility note
    overdue_records = []
    for start_off in (106, 78, 50):
        for k in range(4):
            overdue_records.append({"record_date": (REF_TODAY - timedelta(days=start_off - k)).isoformat(), "status": "normal"})
    ov = predict_next_period(
        bleeding_records=overdue_records,
        straw_stage="early_transition",
        patient_age=44,
        today=REF_TODAY,
    )
    assert ov["status"] == "overdue"
    assert ov["days_overdue"] > 0
    assert any("pregnancy" in n.lower() for n in ov["clinical_notes"])

    # 4. Hard exclusions: Postmenopause, Hysterectomy, Mirena IUD, Insufficient (<2 periods)
    assert predict_next_period(
        bleeding_records=reg_records, straw_stage="early_postmenopause", patient_age=55, today=REF_TODAY
    )["status"] == "not_applicable_postmenopause"

    assert predict_next_period(
        bleeding_records=reg_records, straw_stage="early_transition", surgical_history={"has_uterus": False}, today=REF_TODAY
    )["status"] == "not_applicable_surgical"

    assert predict_next_period(
        bleeding_records=reg_records, straw_stage="early_transition", active_medications=["Mirena IUD"], today=REF_TODAY
    )["status"] == "masked_by_hormonal_therapy"

    insuf = predict_next_period(
        bleeding_records=[{"record_date": (REF_TODAY - timedelta(days=10)).isoformat(), "status": "normal"}],
        straw_stage="early_transition",
        today=REF_TODAY,
    )
    assert insuf["status"] == "insufficient_cycle_data"
    assert insuf["predicted_next_start"] is None


@pytest.mark.asyncio
async def test_api_canonical_score_invariance_and_cycle_prediction_endpoint():
    """Scenario 2 & 37 E2E: API /patient-overview?days=7|30|60|90 keeps ONE canonical score + /cycle-prediction works."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    uid = uuid.uuid4().hex[:8]
    email = f"v3_e2e_{uid}@menocare.com"
    pw = "Password123#Secure"

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        reg = await client.post(
            "/api/v1/auth/register",
            json={
                "email": email,
                "password": pw,
                "full_name": "Ananya Menon",
                "role": "patient",
                "birth_year": 1981,
                "straw_stage": "early_transition",
            },
        )
        assert reg.status_code == 201, reg.text
        headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

        # Submit 20 days of check-ins (calm early, higher last 4 days) + 3 regular 28d periods
        today = date.today()
        period_starts = {today - timedelta(days=66), today - timedelta(days=38), today - timedelta(days=10)}
        for offset in range(19, -1, -1):
            d = today - timedelta(days=offset)
            val = 3 if offset < 4 else 1
            b_status = "normal" if any(0 <= (d - ps).days < 4 for ps in period_starts) else "none"
            r = await client.post(
                "/api/v1/assessments/daily",
                headers=headers,
                json={
                    "assessment_date": d.isoformat(),
                    "responses": [{"question_code": c, "intensity": val, "frequency_count": 0} for c in CORE_CODES],
                    "bleeding_status": b_status,
                    "duration_days": 4 if b_status != "none" else 0,
                    "has_clots": False,
                    "pelvic_pain_intensity": 1 if b_status != "none" else 0,
                },
            )
            assert r.status_code in (200, 201), r.text

        # Add the 2 earlier period starts (66d and 38d ago) so 3 full episodes exist
        for ps in (today - timedelta(days=66), today - timedelta(days=38)):
            for k in range(4):
                d = ps + timedelta(days=k)
                r = await client.post(
                    "/api/v1/assessments/daily",
                    headers=headers,
                    json={
                        "assessment_date": d.isoformat(),
                        "responses": [{"question_code": c, "intensity": 1, "frequency_count": 0} for c in CORE_CODES],
                        "bleeding_status": "normal",
                        "duration_days": 4,
                        "has_clots": False,
                        "pelvic_pain_intensity": 1,
                    },
                )
                assert r.status_code in (200, 201), r.text

        # Query /patient-overview across ALL 4 windows -> canonical symptom score MUST be identical!
        observed_scores = []
        for w in (7, 30, 60, 90):
            ov = await client.get(
                f"/api/v1/analytics/patient-overview?days={w}&client_date={today.isoformat()}",
                headers=headers,
            )
            assert ov.status_code == 200, ov.text
            body = ov.json()
            observed_scores.append(body["overall_summary"]["avg_daily_burden"])
            assert body["canonical_symptom_score"]["score"] == body["overall_summary"]["avg_daily_burden"]
            assert body["cycle_prediction"]["status"] == "predicted"
            assert body["cycle_prediction"]["estimated_cycle_length_days"] == 28.0

        assert len(set(observed_scores)) == 1, f"API score changed across 7/30/60/90: {observed_scores}"

        # Standalone /cycle-prediction endpoint matches
        cp = await client.get(
            f"/api/v1/analytics/cycle-prediction?client_date={today.isoformat()}",
            headers=headers,
        )
        assert cp.status_code == 200, cp.text
        cp_data = cp.json()
        assert cp_data["status"] == "predicted"
        assert cp_data["estimated_cycle_length_days"] == 28.0
        assert cp_data["predicted_next_start"] == (today + timedelta(days=18)).isoformat()
