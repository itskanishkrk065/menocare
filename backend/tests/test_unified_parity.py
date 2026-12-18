"""Arbitration tests: the unified engine against the legacy engines, on the same patient.

An arbitration test runs both on identical input and checks every disagreement against a
rule that says who must be right. Any violation fails with the patient and the rule named.

  R1  safety        unified Tier A contains every red flag either legacy implementation raises
  R2  gate          the unified gate equals the legacy gate; nothing is screened before it opens
  R3  rule-out      "ruled out for now" and "not applicable" agree with legacy suppressions
  R4  labs          a legacy lab-anchored finding is confirmed-by-test with positive objective evidence
  R5  reliability   the legacy multiplier the unified engine reports equals what legacy applied
  R6  direction     the two views agree which way the evidence points, within a stated band
  R7  pass-through  burden, cycle, labs and the legacy results are carried over unchanged

Patients: the 7 synthetic cohorts at 10 history lengths (70), the 12 named scenarios, and 80
seeded random patients.
"""

from __future__ import annotations

import json
import random
from datetime import date, timedelta

import pytest

from backend.app.analytics.anomaly import AnomalyAlertEngine
from backend.app.analytics.canonical_score import compute_canonical_symptom_score
from backend.app.analytics.cycle_predictor import predict_next_period
from backend.app.analytics.differential import DifferentialScreeningEngine
from backend.app.analytics.eligibility import evaluate_observation_eligibility
from backend.app.analytics.lab_normalizer import normalize_lab_panel
from backend.app.analytics.patient_bundle import PatientObservationBundle, build_patient_bundle
from backend.app.analytics.unified_engine import UnifiedClinicalEngine
from backend.app.clinical.evidence_table import (
    CONDITION_KINDS,
    CONFIRMED_BY_TEST_MIN_OBJECTIVE_POINTS,
    LAB_RULE_OUTS,
    SYMPTOM_PATTERN,
    TEST_DEFINED,
)
from unified_cases import SCENARIOS, random_bundle

START = date(2026, 6, 1)
LENGTHS = (1, 5, 29, 30, 31, 45, 60, 90, 120, 180)
LEGACY_FLAG_POINTS = 60.0       # legacy alerts at 60 and above
UNIFIED_NOTABLE_LOGIT = 1.0     # ...which the unified view must at least call "possible"
LEGACY_NEAR_THRESHOLD = 35.0    # a unified strong pattern never sits far below the legacy threshold


def legacy_view(bundle: PatientObservationBundle) -> dict:
    """Runs the legacy engines directly, with exactly the arguments the unified engine uses."""
    today = bundle.as_of
    records = bundle.daily_records
    lifetime = (
        bundle.lifetime_complete_days
        if bundle.lifetime_complete_days is not None
        else evaluate_observation_eligibility(records, today=today)["gate_count_observation_days"]
    )
    kwargs = dict(
        patient_age=bundle.patient_age,
        straw_stage=bundle.straw_stage,
        daily_records=records,
        bleeding_records=bundle.bleeding_records,
        verified_labs=bundle.verified_labs,
        total_recorded_days=lifetime,
        amenorrhea_days=bundle.amenorrhea_days,
        today=today,
        lab_observations=bundle.lab_observations,
        surgical_history=bundle.surgical_history,
        active_medications=bundle.active_medications,
    )
    results, context = DifferentialScreeningEngine.evaluate_patient_differential_with_context(**kwargs)
    return {
        "results": results,
        "context": context,
        "alerts": AnomalyAlertEngine.check_for_anomalies(
            patient_id=bundle.patient_id, doctor_id=None, doctor_name=None, **kwargs
        ),
        "burden": compute_canonical_symptom_score(records, today=today, lifetime_complete_days=lifetime),
        "cycle": predict_next_period(
            bleeding_records=bundle.bleeding_records,
            straw_stage=bundle.straw_stage,
            patient_age=bundle.patient_age,
            surgical_history=bundle.surgical_history,
            active_medications=bundle.active_medications,
            amenorrhea_days=bundle.amenorrhea_days,
            today=today,
        ),
        "labs": normalize_lab_panel(
            verified_labs=bundle.verified_labs, lab_observations=bundle.lab_observations, today=today
        ),
    }


def arbitrate(bundle: PatientObservationBundle) -> list:
    """Returns every rule violation between the unified state and the legacy view (empty = agree)."""
    state = UnifiedClinicalEngine.evaluate_patient(bundle)
    legacy = legacy_view(bundle)
    ctx = legacy["context"]
    conditions = {c.code: c for c in state.conditions}
    violations = []

    # R1 safety
    legacy_tier_a = {a["condition_code"] for a in legacy["alerts"] if a["trigger_type"] == "red_flag"}
    if any(ev["is_tier_a"] for ev in ctx["rule_evaluations"]):
        legacy_tier_a.add("RED_PMB")
    unified_tier_a = {f.code for f in state.tier_a}
    for code in sorted(legacy_tier_a - unified_tier_a):
        violations.append(f"R1 safety: legacy raised {code}, unified state did not")

    # R2 gate: "open" means Tier B actually ran in legacy, nothing looser.
    legacy_open = ctx["tier_executed"] == "A+B"
    unified_open = state.reliability.gate in ("open", "degraded")
    if legacy_open != unified_open:
        violations.append(
            f"R2 gate: unified {state.reliability.gate} but legacy executed {ctx['tier_executed']}"
        )
    if legacy_open and state.reliability.gate != ctx["screening_gate"]:
        violations.append(f"R2 gate: unified {state.reliability.gate} vs legacy {ctx['screening_gate']}")
    if not legacy_open:
        lab_evidence = {ev["condition_code"]: ev for ev in state.legacy.get("lab_only_evaluations", [])}
        for c in state.conditions:
            lab_fact = (
                (CONDITION_KINDS.get(c.code) == TEST_DEFINED or c.code in LAB_RULE_OUTS)
                and c.code in lab_evidence
                and (float(lab_evidence[c.code]["objective_points"]) > 0.0 or c.status == "ruled_out_for_now")
                and c.symptom_logit == 0.0
            )
            if c.status not in ("safety_flag", "not_screened", "not_applicable") and not lab_fact:
                violations.append(f"R2 gate: {c.code} is {c.status} although legacy ran Tier A only")

    # R3 rule-out and exclusions. A fresh normal lab rules a condition out whether or not
    # symptom screening is running, so rule-outs found by the lab-only pass count as well.
    suppressed = ctx["suppressed_rules"]
    expected_ruled = {code for code in suppressed if code in LAB_RULE_OUTS}
    if ctx["tier_executed"] == "A_only":
        expected_ruled |= set(state.legacy.get("lab_only_rule_outs") or {})
    unified_ruled = {c.code for c in state.conditions if c.status == "ruled_out_for_now"}
    if unified_ruled != expected_ruled:
        violations.append(f"R3 rule-out: unified {sorted(unified_ruled)} vs legacy {sorted(expected_ruled)}")
    expected_na = {code for code in suppressed if code not in LAB_RULE_OUTS}
    if bundle.patient_age >= 40:
        expected_na.add("POI_EARLY_MENOPAUSE")
    unified_na = {c.code for c in state.conditions if c.status == "not_applicable"}
    if unified_na != expected_na:
        violations.append(f"R3 exclusions: unified {sorted(unified_na)} vs legacy {sorted(expected_na)}")

    for ev in ctx["rule_evaluations"]:
        c = conditions[ev["condition_code"]]
        # R4 labs
        if ev["objective_points"] >= CONFIRMED_BY_TEST_MIN_OBJECTIVE_POINTS and not ev["is_tier_a"]:
            if c.kind == TEST_DEFINED and c.status != "confirmed_by_test":
                violations.append(f"R4 labs: {c.code} lab-anchored in legacy but {c.status} in unified")
            if c.objective_logit <= 0.0:
                violations.append(f"R4 labs: {c.code} objective evidence lost")
        # R5 reliability
        if not ev["is_tier_a"]:
            applied = ev["symptom_reliability_applied"]
            if abs(state.reliability.legacy_multiplier - applied) > 1e-9:
                violations.append(
                    f"R5 reliability: {c.code} unified {state.reliability.legacy_multiplier} vs legacy {applied}"
                )

    # R6 direction
    tier_a_codes = {ev["condition_code"] for ev in ctx["rule_evaluations"] if ev["is_tier_a"]}
    for result in legacy["results"]:
        if result["condition_code"] in tier_a_codes:
            continue  # Tier A is reported, never scored; R1 already covers it
        c = conditions[result["condition_code"]]
        flagged = result["evidence_strength"] != "preliminary" and result["confidence_score"] >= LEGACY_FLAG_POINTS
        if flagged and c.evidence_logit < UNIFIED_NOTABLE_LOGIT - 1e-9:
            violations.append(
                f"R6 direction: legacy flags {c.code} ({result['confidence_score']}) but unified evidence is "
                f"{c.evidence_logit:.2f}"
            )
    for c in state.conditions:
        if c.kind == SYMPTOM_PATTERN and c.status == "screening_pattern":
            if not c.legacy_emitted and (c.legacy_confidence or 0.0) < LEGACY_NEAR_THRESHOLD:
                violations.append(
                    f"R6 direction: unified calls {c.code} a strong pattern but legacy scored it "
                    f"{c.legacy_confidence}"
                )

    # R7 pass-through
    if state.burden != legacy["burden"]:
        violations.append("R7 pass-through: burden differs from compute_canonical_symptom_score")
    if state.cycle != legacy["cycle"]:
        violations.append("R7 pass-through: cycle differs from predict_next_period")
    if state.lab_audit != legacy["labs"]:
        violations.append("R7 pass-through: labs differ from normalize_lab_panel")
    if state.legacy["differential"] != legacy["results"]:
        violations.append("R7 pass-through: differential differs from DifferentialScreeningEngine")
    if state.legacy["alerts"] != legacy["alerts"]:
        violations.append("R7 pass-through: alerts differ from AnomalyAlertEngine")
    if state.stage_errors:
        violations.append(f"stage errors: {state.stage_errors}")
    return violations


def cohort_patients():
    from backend.app.analytics.cohort_generator import ClinicalCohortGenerator

    cohorts = ClinicalCohortGenerator.generate_all_cohorts(start_date=START, days=180)
    for cid, data in cohorts.items():
        for n in LENGTHS:
            as_of = START + timedelta(days=n - 1)
            cut = as_of.isoformat()
            yield f"{cid}@{n}", build_patient_bundle(
                patient_id=cid,
                as_of=as_of,
                patient_age=data["age"],
                straw_stage=data["straw_stage"],
                daily_records=[r for r in data["daily_records"] if r["date"] <= cut],
                bleeding_records=[r for r in data["bleeding_records"] if r["record_date"] <= cut],
                verified_labs=data["verified_labs"],
                amenorrhea_days=data["amenorrhea_days"],
            )


def scenario_patients():
    for name, builder in SCENARIOS.items():
        yield name, builder()[0]


def random_patients(count=80):
    for seed in range(count):
        yield f"random-{seed}", random_bundle(random.Random(seed), patient_id=f"random-{seed}")


def run_arbitration(patients) -> dict:
    return {label: arbitrate(bundle) for label, bundle in patients}


def test_arbitration_on_the_seven_cohorts():
    report = run_arbitration(cohort_patients())
    assert len(report) == 70
    bad = {label: v for label, v in report.items() if v}
    assert not bad, json.dumps(bad, indent=1)


def test_arbitration_on_the_named_scenarios():
    bad = {label: v for label, v in run_arbitration(scenario_patients()).items() if v}
    assert not bad, json.dumps(bad, indent=1)


def test_arbitration_on_random_patients():
    bad = {label: v for label, v in run_arbitration(random_patients()).items() if v}
    assert not bad, json.dumps(bad, indent=1)


def test_arbitration_exercises_every_rule():
    """Guards the guard: the corpus must actually contain flagged, ruled-out, tier A and
    discounted cases, otherwise the rules above could pass vacuously."""
    seen = {"tier_a": 0, "flagged": 0, "ruled_out": 0, "discounted": 0, "confirmed": 0, "gate_open": 0, "tier_a_only": 0}
    for _, bundle in list(cohort_patients()) + list(scenario_patients()) + list(random_patients()):
        state = UnifiedClinicalEngine.evaluate_patient(bundle)
        seen["tier_a"] += int(bool(state.tier_a))
        seen["flagged"] += sum(c.status == "screening_pattern" for c in state.conditions)
        seen["ruled_out"] += sum(c.status == "ruled_out_for_now" for c in state.conditions)
        seen["confirmed"] += sum(c.status == "confirmed_by_test" for c in state.conditions)
        seen["discounted"] += int(0.0 < state.reliability.r < 1.0)
        seen["gate_open"] += int(state.reliability.gate in ("open", "degraded"))
        seen["tier_a_only"] += int(state.legacy["tier_executed"] == "A_only")
    assert seen["tier_a"] >= 5 and seen["flagged"] >= 5 and seen["ruled_out"] >= 5
    assert seen["confirmed"] >= 5 and seen["discounted"] >= 3 and seen["tier_a_only"] >= 10
    assert seen["gate_open"] >= 20


def test_arbitration_report_can_be_written(tmp_path):
    report = run_arbitration(scenario_patients())
    path = tmp_path / "arbitration_report.json"
    path.write_text(json.dumps({k: v for k, v in report.items() if v} or {"disagreements": 0}, indent=1))
    assert json.loads(path.read_text()) == {"disagreements": 0}


@pytest.mark.parametrize("name", sorted(SCENARIOS))
def test_reliability_parity_on_scenarios(name):
    """R5 stated on its own: the unified engine's legacy multiplier is the legacy number."""
    state = UnifiedClinicalEngine.evaluate_patient(SCENARIOS[name]()[0])
    evaluated = [ev for ev in state.legacy["rule_evaluations"] if not ev["is_tier_a"]]
    if not evaluated:
        pytest.skip("the screening gate is shut in this scenario, so there is no Tier B multiplier")
    for ev in evaluated:
        assert state.reliability.legacy_multiplier == ev["symptom_reliability_applied"]
