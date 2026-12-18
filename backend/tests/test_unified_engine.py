"""Unified clinical engine: unit, property and golden-case tests.

Group A  unit          each behaviour the engine promises, on one hand-built patient
Group B  property      invariants that must hold for any patient
Group D  golden cases  full states for twelve signed scenarios (see fixtures/unified_cases)
"""

from __future__ import annotations

import copy
import dataclasses
import json
import os
import random
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from backend.app.analytics.differential import DifferentialScreeningEngine
from backend.app.analytics.patient_bundle import resolve_as_of
from backend.app.analytics.reliability import R_FLOOR, BACKFILL_FACTOR_FLOOR, STRAIGHT_LINING_DISCOUNT, compute_reliability
from backend.app.analytics.unified_engine import UnifiedClinicalEngine
from backend.app.clinical.evidence_model import evaluate_conditions, sigmoid
from backend.app.clinical.evidence_table import (
    CONDITION_KINDS,
    LAB_RULE_OUTS,
    RULE_OUT_LOGIT,
    SYMPTOM_PATTERN,
    TEST_DEFINED,
)
from backend.app.clinical.instruments import DIFFERENTIAL_CONDITIONS_CATALOG
from unified_cases import (
    SCENARIOS,
    TODAY,
    bundle_from_json,
    bundle_to_json,
    history,
    make_bundle,
    random_bundle,
)

FIXTURE_DIR = Path(__file__).parent / "fixtures" / "unified_cases"
ALL_CODES = [entry["code"] for entry in DIFFERENTIAL_CONDITIONS_CATALOG]


def _state(bundle, **kwargs):
    return UnifiedClinicalEngine.evaluate_patient(bundle, **kwargs)


def _cond(state_or_list, code):
    items = state_or_list.conditions if hasattr(state_or_list, "conditions") else state_or_list
    return next(c for c in items if c.code == code)


def _model(symptom_points, objective_points, *, r, suppressed=None, gate="open", tier_b=True, strength="moderate",
           code="UTERINE_FIBROIDS", evaluate=True):
    return next(
        c for c in evaluate_conditions(
            [] if not evaluate else [{
                "condition_code": code, "objective_points": objective_points, "symptom_points": symptom_points,
                "is_tier_a": False, "evidence_strength": strength, "total": objective_points + symptom_points * r,
                "emitted": True, "criteria": [], "confounders": [],
            }],
            suppressed_rules=suppressed or {}, gate=gate, gate_reason=None, r=r,
            reporting_bias_suspected=False, tier_b_executed=tier_b, patient_age=48,
        ) if c.code == code
    )


# ============================================================================================
# Group A: unit
# ============================================================================================

def test_day_one_patient_gets_tier_a_while_chronic_screening_stays_locked():
    bundle, _, _ = SCENARIOS["day_one_chest_pain"]()
    state = _state(bundle)

    assert [flag.code for flag in state.tier_a] == ["RED_CHEST"]
    assert state.tier_a[0].severity == "emergency"
    assert list(state.tier_a[0].sources) == ["anomaly_alert_engine"]

    rel = state.reliability
    assert rel.gate == "locked"
    assert rel.gate_count_days == 1
    assert rel.r == 0.0, "no symptom evidence may count before the gate"

    assert [c.code for c in state.conditions] == ALL_CODES
    for c in state.conditions:
        if c.status == "not_applicable":
            continue
        assert c.status == "not_screened", c.code
        assert c.data_adequacy == "insufficient"
        assert c.symptom_logit == 0.0 and c.objective_logit == 0.0
    assert _cond(state, "POI_EARLY_MENOPAUSE").status == "not_applicable"

    assert state.patient_summary["key"] == "urgent_contact_care_team"
    assert state.stage_errors == {}


def test_tier_a_fires_regardless_of_reliability():
    for name in ("pmb_recent", "pmb_45_days_ago"):
        bundle, _, _ = SCENARIOS[name]()
        state = _state(bundle)
        assert state.reliability.gate == "locked" and state.reliability.r == 0.0
        assert [flag.code for flag in state.tier_a] == ["RED_PMB"], name
        assert state.tier_a[0].severity == "emergency"
        assert state.patient_summary["key"] == "urgent_contact_care_team"


def test_postmenopausal_bleeding_reports_both_legacy_windows():
    recent = _state(SCENARIOS["pmb_recent"]()[0])
    assert list(recent.tier_a[0].sources) == ["anomaly_alert_engine", "differential_tier_a"]

    older = _state(SCENARIOS["pmb_45_days_ago"]()[0])
    flag = older.tier_a[0]
    assert flag.code == "RED_PMB"
    assert list(flag.sources) == ["differential_tier_a"], "only the 90-day legacy window reaches 45 days back"
    assert flag.recency_window_days == {"anomaly_alert_engine": 30, "differential_tier_a": 90}

    row = _cond(older, "ENDOMETRIAL_HYPERPLASIA")
    assert row.status == "safety_flag"
    assert row.symptom_logit == row.objective_logit == 0.0
    assert row.p == pytest.approx(row.prior_p), "a safety flag is reported, never scored"


def test_reliability_shrinks_symptom_evidence_and_brackets_it():
    strong = _model(symptom_points=60.0, objective_points=0.0, r=1.0)
    weak = _model(symptom_points=60.0, objective_points=0.0, r=0.5)

    assert weak.symptom_logit == pytest.approx(0.5 * strong.symptom_logit)
    assert weak.prior_p < weak.p < strong.p, "evidence still counts, only less"
    assert weak.band_low == pytest.approx(weak.p)
    assert weak.band_high == pytest.approx(strong.p), "the top of the band is the same evidence fully trusted"
    assert strong.band_low == pytest.approx(strong.band_high), "fully trusted evidence has a zero-width band"


def test_rule_out_evidence_is_never_shrunk_by_low_reliability():
    kwargs = dict(objective_points=0.0, symptom_points=0.0, code="THYROID_HYPO",
                  suppressed={"THYROID_HYPO": "Ruled out by fresh normal TSH (2.00 uIU/mL)"})
    trusted = _model(r=1.0, **kwargs)
    thin = _model(r=0.3, **kwargs)
    assert trusted.status == thin.status == "ruled_out_for_now"
    assert trusted.lab_logit == thin.lab_logit == RULE_OUT_LOGIT
    assert trusted.p == thin.p < trusted.prior_p


def test_a_moderate_discount_keeps_a_strong_pattern_but_a_severe_one_demotes_it():
    """Symptom evidence tops out at 2.5 and "strong" starts at 2.0, so the call cannot depend on
    the discounted value alone: a 15% discount would otherwise erase every strong pattern."""
    slight = _model(symptom_points=70.0, objective_points=0.0, r=0.85)
    moderate = _model(symptom_points=70.0, objective_points=0.0, r=0.5)
    severe = _model(symptom_points=70.0, objective_points=0.0, r=0.25)
    assert slight.status == moderate.status == "screening_pattern"
    assert severe.status == "below_threshold", "a severe discount takes it out of the pattern range"
    assert moderate.p < slight.p, "the discount still shows in the probability and the band"


def test_objective_evidence_is_never_discounted():
    trusted = _model(symptom_points=0.0, objective_points=50.0, r=1.0, code="THYROID_HYPO")
    thin = _model(symptom_points=0.0, objective_points=50.0, r=0.3, code="THYROID_HYPO")
    assert trusted.status == thin.status == "confirmed_by_test"
    assert trusted.objective_logit == thin.objective_logit > 0.0
    assert trusted.p == thin.p


def test_symptom_evidence_cannot_exceed_its_ceiling_however_many_points():
    small = _model(symptom_points=40.0, objective_points=0.0, r=1.0)
    large = _model(symptom_points=4000.0, objective_points=0.0, r=1.0)
    assert large.symptom_logit < 2.5 + 1e-12
    assert large.symptom_logit > small.symptom_logit, "still monotone in the evidence"
    assert large.symptom_logit - small.symptom_logit < 1.0, "with sharply diminishing returns"


def test_condition_kinds_decide_what_the_status_means():
    assert CONDITION_KINDS["THYROID_HYPO"] == TEST_DEFINED
    assert CONDITION_KINDS["GSM_ATROPHIC_VAGINITIS"] == SYMPTOM_PATTERN
    assert set(LAB_RULE_OUTS) == {"THYROID_HYPO", "IRON_DEFICIENCY_ANEMIA", "METABOLIC_SYNDROME_T2D"}

    # The same symptom evidence makes a pattern for a symptom condition, but only a test
    # suggestion for a test-defined one.
    fibroids = _model(symptom_points=45.0, objective_points=0.0, r=1.0, code="UTERINE_FIBROIDS")
    thyroid = _model(symptom_points=45.0, objective_points=0.0, r=1.0, code="THYROID_HYPO")
    assert fibroids.status == "possible_pattern"
    assert thyroid.status == "not_tested"
    assert thyroid.testing_recommended and thyroid.pre_test_p > thyroid.prior_p

    # A high prevalence alone is not a personal reason to test.
    bone = _model(symptom_points=0.0, objective_points=0.0, r=1.0, code="OSTEOPENIA_OSTEOPOROSIS")
    assert bone.prior_p >= 0.20 and not bone.testing_recommended


def test_gate_closed_and_preliminary_evidence_cannot_make_a_pattern():
    closed = _model(symptom_points=90.0, objective_points=0.0, r=0.0, gate="locked", tier_b=False, evaluate=False)
    assert closed.status == "not_screened"
    assert closed.data_adequacy == "insufficient"
    preliminary = _model(symptom_points=90.0, objective_points=0.0, r=0.5, gate="degraded", strength="preliminary")
    assert preliminary.status == "possible_pattern", "inconsistent logging keeps a strong pattern provisional"
    assert preliminary.data_adequacy == "limited"


def test_fresh_normal_tsh_rules_out_and_recommends_closing_the_stale_alert():
    no_lab = _state(SCENARIOS["hypothyroid_no_lab"]()[0])
    row = _cond(no_lab, "THYROID_HYPO")
    assert row.status == "not_tested"
    assert row.testing_recommended and row.pre_test_p > row.prior_p
    assert any(w["condition_code"] == "THYROID_HYPO" and "TSH" in w["suggested_lab"] for w in no_lab.legacy["suggested_workups"])

    bundle, open_alerts, _ = SCENARIOS["hypothyroid_normal_tsh"]()
    normal = _state(bundle, open_alerts=open_alerts)
    row = _cond(normal, "THYROID_HYPO")
    assert row.status == "ruled_out_for_now"
    assert row.lab_logit == RULE_OUT_LOGIT
    assert row.p < row.prior_p
    assert row.data_adequacy == "objective"

    rec = normal.alert_reconciliation
    assert rec["open_alerts_considered"] == 2
    assert {r["condition_code"] for r in rec["recommended_resolutions"]} == {"THYROID_HYPO"}, "the red flag must stay open"
    assert normal.triage_evidence["stale_alert_codes"] == ["THYROID_HYPO"]
    assert normal.triage_evidence["ruled_out_codes"] == ["THYROID_HYPO"]


def test_rule_out_needs_a_fresh_lab_and_no_contradicting_result():
    records = history(50, value={"VM_HF": 1, "VM_NS": 1, "SL_SQ": 1, "PS_MD": 1, "PS_AX": 1, "PH_FT": 3},
                      extra=lambda o, d: {"ROT_THY_CHL": 2})

    def labs(**values):
        return {"lab_observations": [
            {"analyte_name": name, "numeric_value": value, "unit": "", "report_date": (TODAY - timedelta(days=age)).isoformat()}
            for name, (value, age) in values.items()
        ]}

    aging = _state(make_bundle(records, **labs(TSH=(2.0, 200))))                                  # 6-12 months old: half weight
    expired = _state(make_bundle(records, **labs(TSH=(2.0, 400))))                                 # over a year old: ignored
    central = _state(make_bundle(records, **labs(TSH=(2.0, 10), **{"Free T4": (0.65, 10)})))     # normal TSH, low Free T4
    assert _cond(aging, "THYROID_HYPO").status == "not_tested"
    assert _cond(expired, "THYROID_HYPO").status == "not_tested"
    assert _cond(central, "THYROID_HYPO").status == "indeterminate", "a normal TSH does not rule out a low Free T4"


def test_lab_confirmed_condition_is_reported_as_confirmed_by_test():
    state = _state(SCENARIOS["hypothyroid_high_tsh"]()[0])
    row = _cond(state, "THYROID_HYPO")
    assert row.status == "confirmed_by_test"
    assert row.objective_logit > 0.0 and row.symptom_logit > 0.0
    assert row.p > 0.9
    assert state.triage_evidence["confirmed_by_test_codes"] == ["THYROID_HYPO"]
    assert state.triage_evidence["top_condition"] == "THYROID_HYPO"


def test_flare_only_logging_earns_a_lower_r_than_daily_logging():
    flare = _state(SCENARIOS["flare_only_logger"]()[0])
    wave = lambda o, d: 1 + (o % 2)  # a daily logger whose answers vary, so no other factor fires
    daily = _state(make_bundle(history(96, value=wave)))
    rel = flare.reliability

    assert rel.reporting_bias_suspected and rel.flare_only_factor == 0.75
    assert rel.gate == "degraded" and rel.continuity_state == "intermittent"
    assert 0.5 <= rel.r < 0.7
    assert daily.reliability.r == 1.0 and daily.reliability.reporting_bias_suspected is False
    assert rel.r < daily.reliability.r


def test_straight_lining_and_backfill_each_lower_r():
    straight = _state(SCENARIOS["straight_liner"]()[0]).reliability
    assert straight.straight_lining_detected
    assert straight.straight_lining_factor == STRAIGHT_LINING_DISCOUNT
    assert straight.r == pytest.approx(STRAIGHT_LINING_DISCOUNT)

    backfill = _state(SCENARIOS["backfilled"]()[0]).reliability
    assert backfill.gate == "open", "three backfilled days still count, so the gate opens"
    assert backfill.gate_count_days == 38
    assert backfill.backfill_share == pytest.approx(10 / 45)
    assert backfill.backfill_factor == pytest.approx(1.0 - 10 / 45)
    assert backfill.r == pytest.approx(1.0 - 10 / 45)


def test_reliability_factors_multiply_and_respect_the_floor():
    # Nothing logged recently: coverage factor 0, floor applies, and r is 0 because the gate is shut.
    empty = compute_reliability([], today=TODAY)
    assert empty.reliability_score == R_FLOOR and empty.r == 0.0
    assert empty.coverage_factor == 0.0 and empty.gate == "locked"
    assert BACKFILL_FACTOR_FLOOR == 0.5


def test_a_backfilled_batch_cannot_open_the_gate():
    """Thirty-five days typed in today. The raw day count says "mature"; the capped count says 6."""
    now = datetime(2026, 12, 20, 9, 0, tzinfo=timezone.utc)
    records = history(
        35, value=lambda o, d: 1 + (o % 2), completed_at=lambda o, d: now if o >= 3 else None
    )
    rel = _state(make_bundle(records)).reliability
    assert rel.gate_count_days == 6
    assert rel.gate == "locked" and rel.r == 0.0
    assert rel.continuity_gate == "open", "the legacy continuity check on its own would open the gate"
    assert "back-filled" in (rel.gate_reason or "")


def test_gate_opens_on_the_30th_qualifying_day():
    day_29 = _state(SCENARIOS["day_29"]()[0])
    day_30 = _state(SCENARIOS["day_30"]()[0])
    assert day_29.reliability.gate == "locked" and day_29.reliability.r == 0.0
    assert day_29.patient_summary["key"] == "keep_logging"
    assert day_29.patient_summary["message"] == "29 of 30 qualifying days recorded so far."
    assert day_30.reliability.gate == "open" and day_30.reliability.r > 0.0


def test_as_of_is_the_only_clock():
    records = history(40, notes=lambda o, d: "Crushing chest pain." if o == 0 else None)
    now = _state(make_bundle(records))
    later = _state(make_bundle(records, as_of=TODAY + timedelta(days=5)))
    assert now.reliability.continuity_state == "active"
    assert later.reliability.continuity_state == "brief_pause"
    assert [f.code for f in now.tier_a] == ["RED_CHEST"]
    assert later.tier_a == [], "an acute note ages out of its 3-day window"


def test_resolve_as_of_prefers_the_client_date_then_the_timezone():
    explicit, source = resolve_as_of(TODAY, "Asia/Kolkata")
    assert explicit == TODAY and source == "client_date"
    zoned, source = resolve_as_of(None, "Asia/Kolkata")
    assert source == "tz:Asia/Kolkata"
    fallback, source = resolve_as_of(None, "Not/AZone")
    assert source == "utc"
    with pytest.raises(TypeError):
        make_bundle([], as_of=TODAY.isoformat())


def test_lab_facts_stay_visible_while_symptom_screening_is_paused():
    """Check-ins became inconsistent: symptom evidence is set aside, a verified lab is not."""
    labs = [
        {"analyte_name": "FSH", "numeric_value": 38.5, "unit": "mIU/mL", "report_date": (TODAY - timedelta(days=20)).isoformat()},
        {"analyte_name": "TSH", "numeric_value": 2.0, "unit": "uIU/mL", "report_date": (TODAY - timedelta(days=20)).isoformat()},
    ]
    # 100 daily days, then silence for 25 days: past the gate's recency, so screening is paused or locked.
    records = history(125, value=lambda o, d: 1 + (o % 2), skip=lambda o, d: o < 25)
    state = _state(make_bundle(records, patient_age=33, lab_observations=labs))
    assert state.reliability.gate in ("paused", "locked") and state.reliability.r == 0.0

    poi = _cond(state, "POI_EARLY_MENOPAUSE")
    assert poi.status == "confirmed_by_test" and poi.objective_logit > 0.0 and poi.symptom_logit == 0.0
    assert poi.data_adequacy == "objective"
    thyroid = _cond(state, "THYROID_HYPO")
    assert thyroid.status == "ruled_out_for_now" and thyroid.lab_logit == RULE_OUT_LOGIT
    assert thyroid.symptom_logit == 0.0, "no symptom evidence may be used while screening is paused"
    assert _cond(state, "GSM_ATROPHIC_VAGINITIS").status == "not_screened"
    assert _cond(state, "PERIMENOPAUSAL_DEPRESSION").status == "not_screened"
    assert state.triage_evidence["confirmed_by_test_codes"] == ["POI_EARLY_MENOPAUSE"]
    assert state.patient_summary["key"] in ("logging_paused", "keep_logging"), "no new patient-facing claim"


def test_patient_summary_carries_words_and_a_next_step_never_a_number():
    for name in SCENARIOS:
        bundle, alerts, _ = SCENARIOS[name]()
        summary = _state(bundle, open_alerts=alerts).patient_summary
        text = " ".join(summary.values())
        assert summary["key"] and summary["headline"] and summary["message"], name
        assert "%" not in text and "logit" not in text and "probab" not in text, (name, text)


def test_state_is_deterministic_and_leaves_the_input_untouched():
    bundle, alerts, _ = SCENARIOS["hypothyroid_normal_tsh"]()
    before = copy.deepcopy(bundle_to_json(bundle))
    first = _state(bundle, open_alerts=alerts).to_dict()
    second = _state(bundle, open_alerts=alerts).to_dict()
    assert first == second
    assert bundle_to_json(bundle) == before
    assert json.loads(json.dumps(first)) == first, "the state must survive a JSON round trip"


def test_a_failing_stage_is_reported_instead_of_hidden(monkeypatch):
    def boom(*args, **kwargs):
        raise RuntimeError("differential unavailable")

    monkeypatch.setattr(DifferentialScreeningEngine, "evaluate_patient_differential_with_context", boom)
    bundle, _, _ = SCENARIOS["hypothyroid_high_tsh"]()
    state = _state(bundle)

    assert state.degraded and "differential" in state.stage_errors
    assert "RuntimeError" in state.stage_errors["differential"]
    assert state.reliability.gate == "open", "independent stages keep working"
    assert len(state.conditions) == 15
    assert all(c.status in ("not_screened", "not_applicable") for c in state.conditions)


# ============================================================================================
# Group B: property
# ============================================================================================

def test_bounds_and_bands_hold_for_random_patients():
    for seed in range(40):
        state = _state(random_bundle(random.Random(seed)))
        rel = state.reliability
        assert R_FLOOR <= rel.reliability_score <= 1.0
        assert 0.0 <= rel.r <= 1.0
        assert (rel.r > 0.0) == (rel.gate in ("open", "degraded"))
        assert len(state.conditions) == 15
        for c in state.conditions:
            assert 0.0 <= c.band_low <= c.p <= c.band_high <= 1.0, (seed, c.code)
            assert 0.0 < c.prior_p < 1.0


def test_attribution_is_additive_for_every_condition():
    patients = [SCENARIOS[name]() for name in SCENARIOS]
    patients += [(random_bundle(random.Random(s)), None, None) for s in range(30)]
    checked = 0
    for bundle, alerts, _ in patients:
        for c in _state(bundle, open_alerts=alerts).conditions:
            terms = [value for _, value in c.attribution]
            assert abs(sum(terms[1:]) - c.evidence_logit) <= 1e-12
            assert abs(c.prior_logit + c.evidence_logit - c.posterior_logit) <= 1e-12
            assert abs(c.p - sigmoid(c.posterior_logit)) <= 1e-12
            assert c.prior_logit + c.symptom_logit + c.objective_logit + c.lab_logit == pytest.approx(c.posterior_logit, abs=1e-12)
            checked += 1
    assert checked == 42 * 15


def test_input_order_does_not_change_the_state():
    bundle = random_bundle(random.Random(7))
    reversed_bundle = dataclasses.replace(bundle, daily_records=list(reversed(bundle.daily_records)))
    assert _state(bundle).to_dict() == _state(reversed_bundle).to_dict()


def test_reliability_falls_monotonically_as_logging_thins():
    wave = lambda o, d: 1 + (o % 2)  # varies day to day, so straight-lining never fires
    dense = _state(make_bundle(history(60, value=wave))).reliability
    half = _state(make_bundle(history(60, value=wave, skip=lambda o, d: o % 2 == 1))).reliability
    # Ninety days at a third coverage: mature (30 qualifying days) but too thin to screen.
    third = _state(make_bundle(history(90, value=wave, skip=lambda o, d: o % 3 in (1, 2)))).reliability
    assert dense.r == 1.0 and dense.coverage_factor == 1.0
    assert 0.0 < half.r < dense.r, "half coverage lowers R but the gate stays open"
    assert third.r == 0.0 and third.gate == "paused", "a third coverage pauses screening"
    assert dense.coverage_factor > half.coverage_factor > third.coverage_factor


# ============================================================================================
# Group D: golden clinical cases
# ============================================================================================

REVIEWED_KEYS = (
    "probability_status", "reliability", "eligibility", "tier_a", "conditions", "stage",
    "triage_evidence", "patient_summary", "alert_reconciliation",
)


def reviewed(state) -> dict:
    """The decisions a clinician signs. Pass-through data (burden, cycle, labs, the legacy
    results) is covered by the parity tests and left out to keep each case readable."""
    full = state.to_dict()
    return {key: full[key] for key in REVIEWED_KEYS}


def test_golden_clinical_cases_are_unchanged():
    """Each fixture is the decided part of the state for a named scenario.

    Every file is marked ``pending_clinician_review``: a clinician still has to sign the
    numbers. A change that alters any value fails here until the case is re-reviewed. A
    missing fixture fails too; ``UNIFIED_GOLDENS_REGENERATE=1`` rewrites them on purpose.
    """
    regenerate = os.environ.get("UNIFIED_GOLDENS_REGENERATE") == "1"
    FIXTURE_DIR.mkdir(parents=True, exist_ok=True)

    for name, builder in SCENARIOS.items():
        path = FIXTURE_DIR / f"{name}.json"
        bundle, open_alerts, description = builder()
        if not path.exists() and not regenerate:
            pytest.fail(f"{path.name} is missing. Run with UNIFIED_GOLDENS_REGENERATE=1 to create it, then review it.")
        if regenerate:
            state = _state(bundle_from_json(bundle_to_json(bundle)), open_alerts=open_alerts)
            path.write_text(json.dumps({
                "review_status": "pending_clinician_review",
                "scenario": description,
                # Inputs are stored compactly on one line; the decisions below stay readable.
                "input_json": json.dumps(bundle_to_json(bundle), separators=(",", ":")),
                "open_alerts": open_alerts or [],
                "expected": reviewed(state),
            }, indent=1, sort_keys=True) + "\n")
        data = json.loads(path.read_text())
        assert data["review_status"] == "pending_clinician_review", name
        assert set(data) == {"review_status", "scenario", "input_json", "open_alerts", "expected"}, name

        state = _state(bundle_from_json(json.loads(data["input_json"])), open_alerts=data["open_alerts"] or None)
        assert reviewed(state) == data["expected"], f"{name}: the engine's answer changed"

    assert {p.stem for p in FIXTURE_DIR.glob("*.json")} == set(SCENARIOS), "a fixture without a scenario, or vice versa"
