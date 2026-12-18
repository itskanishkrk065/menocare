"""Powers the developer console: run the engine on synthetic patients and switch parts off.

Nothing here reads or writes the database, and no real patient is involved. The point is to
make the engine legible: pick a synthetic patient, read what the engine says and why, then
switch a part off and see exactly which numbers move.

The switches are per request. The running application is never affected.
"""

from __future__ import annotations

import dataclasses
import random
from datetime import date, timedelta
from functools import lru_cache
from typing import Any, Dict, List, Optional, Sequence, Tuple

from backend.app.analytics.adaptive_inquiry import answer_outcomes, plan_questions
from backend.app.analytics.cohort_generator import ClinicalCohortGenerator
from backend.app.analytics.differential import DifferentialScreeningEngine
from backend.app.analytics.eligibility import (
    POSTMENOPAUSAL_STAGES,
    REPRODUCTIVE_OR_TRANSITION_STAGES,
    normalize_straw_stage,
)
from backend.app.analytics.forecasting import forecast_patient
from backend.app.analytics.patient_bundle import PatientObservationBundle
from backend.app.analytics.reliability import Reliability, compute_reliability
from backend.app.analytics.synthetic_patients import LOGGERS, SCENARIOS, simulate_patient
from backend.app.analytics.unified_engine import UnifiedClinicalEngine
from backend.app.clinical.evidence_model import ConditionEvidence, evaluate_conditions
from backend.app.clinical.evidence_table import LAB_RULE_OUTS
from backend.app.services.adaptive_questionnaire import ROTATING_QUESTION_BANK

COHORT_START = date(2026, 6, 1)

# key, label, what the part does (shown in the console when it is switched off)
PARTS: Tuple[Tuple[str, str, str], ...] = (
    ("reliability", "Reliability discount",
     "Symptom evidence is scaled by R, a 0-to-1 weight for how trustworthy the log is. Off: every log is trusted equally."),
    ("gate", "30-day screening gate",
     "Chronic rules run only after 30 qualifying check-in days (plus recent density). Off: they run from day one."),
    ("lab_rule_out", "Lab rule-out",
     "A fresh normal lab argues against the condition it tests. Off: normal labs are ignored."),
    ("period_priors", "Period-status priors",
     "For iron deficiency and mood, the starting probability differs by whether periods have stopped (NHANES). Off: one figure for all."),
    ("backfill", "Backfill factor",
     "Days typed in more than 72 hours late lower R. Off: late days count like same-day ones."),
    ("straight_lining", "Straight-lining factor",
     "Ten or more identical non-zero answer patterns in a row lower R. Off: identical answers are taken at face value."),
    ("flare_only", "Flare-only factor",
     "Logging only on bad days lowers R. Off: logged days are assumed to be typical."),
)


def catalog() -> Dict[str, Any]:
    return {
        "scenarios": [
            {"name": name, "description": builder()[2]}
            for name, builder in SCENARIOS.items()
        ],
        "cohorts": [{"name": name, "label": data["name"]} for name, data in _cohorts().items()],
        "loggers": list(LOGGERS),
        "parts": [{"key": key, "label": label, "explanation": text} for key, label, text in PARTS],
        "questions": [
            {"code": q["code"], "name": str(q.get("text") or q.get("name") or q["code"])} for q in ROTATING_QUESTION_BANK
        ],
    }


@lru_cache(maxsize=1)
def _cohorts() -> Dict[str, Dict[str, Any]]:
    return ClinicalCohortGenerator.generate_all_cohorts(start_date=COHORT_START, days=180)


def load_patient(spec: Dict[str, Any]) -> Tuple[PatientObservationBundle, Dict[str, Any]]:
    """A synthetic patient chosen by the console: a named scenario, a cohort, or a seeded random one."""
    kind = str(spec.get("kind") or "scenario")
    meta: Dict[str, Any] = {"kind": kind}
    if kind == "cohort":
        cohorts = _cohorts()
        name = str(spec.get("name") or next(iter(cohorts)))
        data = cohorts[name]
        days = max(1, min(180, int(spec.get("days") or 180)))
        as_of = COHORT_START + timedelta(days=days - 1)
        cut = as_of.isoformat()
        bundle = dataclasses.replace(
            SCENARIOS["healthy_daily"]()[0],
            patient_id=name, as_of=as_of, patient_age=data["age"], straw_stage=data["straw_stage"],
            daily_records=[dict(r) for r in data["daily_records"] if r["date"] <= cut],
            bleeding_records=[dict(r) for r in data["bleeding_records"] if r["record_date"] <= cut],
            verified_labs=dict(data["verified_labs"]), lab_observations=[], active_medications=[],
            surgical_history={}, amenorrhea_days=int(data["amenorrhea_days"]), lifetime_complete_days=None,
        )
        meta.update(name=name, description=f"{data['name']} at day {days} of 180")
    elif kind == "random":
        logger = str(spec.get("logger") or "daily")
        seed = int(spec.get("seed") or 1)
        bundle, truth = simulate_patient(random.Random(seed), logger, f"random-{seed}")
        meta.update(name=f"random-{logger}-{seed}", logger=logger, seed=seed,
                    description=f"Generated patient (seed {seed}), {logger.replace('_', ' ')} logger",
                    truth=[code for code, present in truth.items() if present])
    else:
        name = str(spec.get("name") or "healthy_daily")
        bundle, _alerts, description = SCENARIOS[name]()
        meta.update(name=name, description=description)
    later = max(0, min(400, int(spec.get("days_later") or 0)))
    if later:
        bundle = dataclasses.replace(bundle, as_of=bundle.as_of + timedelta(days=later))
        meta["days_later"] = later
    return bundle, meta


def _periods_stopped(bundle: PatientObservationBundle, stage: Dict[str, Any]) -> Optional[bool]:
    stopped = stage.get("periods_stopped")
    if stopped is not None:
        return bool(stopped)
    reported = normalize_straw_stage(bundle.straw_stage)
    if reported in POSTMENOPAUSAL_STAGES:
        return True
    if reported in REPRODUCTIVE_OR_TRANSITION_STAGES:
        return False
    return None


def _ungated(bundle: PatientObservationBundle) -> Dict[str, Any]:
    _, ctx = DifferentialScreeningEngine.evaluate_patient_differential_with_context(
        patient_age=bundle.patient_age, straw_stage=bundle.straw_stage, daily_records=bundle.daily_records,
        bleeding_records=bundle.bleeding_records, verified_labs=bundle.verified_labs, total_recorded_days=None,
        amenorrhea_days=bundle.amenorrhea_days, today=bundle.as_of, lab_observations=bundle.lab_observations,
        surgical_history=bundle.surgical_history, active_medications=bundle.active_medications, force_tier_b=True,
    )
    return ctx


def _view(reliability: Reliability, conditions: Sequence[ConditionEvidence], summary: Dict[str, str]) -> Dict[str, Any]:
    flags = ("screening_pattern", "confirmed_by_test", "possible_pattern", "ruled_out_for_now", "safety_flag")
    return {
        "reliability": reliability.to_dict(),
        "patient_summary": dict(summary),
        "conditions": [
            {
                "code": c.code, "name": c.name, "kind": c.kind, "status": c.status, "status_reason": c.status_reason,
                "p": round(c.p, 4), "band_low": round(c.band_low, 4), "band_high": round(c.band_high, 4),
                "prior_p": round(c.prior_p, 4), "prior_basis": c.prior_basis,
                "symptom_logit": round(c.symptom_logit, 4), "objective_logit": round(c.objective_logit, 4),
                "lab_logit": round(c.lab_logit, 4), "symptom_points": c.symptom_points, "objective_points": c.objective_points,
                "testing_recommended": c.testing_recommended, "data_adequacy": c.data_adequacy,
                "criteria": list(c.legacy_criteria), "workup": c.recommended_workup,
                "notable": c.status in flags or c.testing_recommended,
            }
            for c in conditions
        ],
        "notable": sorted(c.code for c in conditions if c.status in flags or c.testing_recommended),
    }


def _with_part_off(state, bundle: PatientObservationBundle, key: str) -> Dict[str, Any]:
    """The same patient with one part of the model switched off."""
    rel = state.reliability
    evaluations = list(state.legacy["rule_evaluations"])
    suppressed = {**state.legacy["suppressed_rules"], **state.legacy.get("lab_only_rule_outs", {})}
    lab_only = list(state.legacy.get("lab_only_evaluations") or [])
    tier_b = state.legacy["tier_executed"] == "A+B"
    gate = rel.gate
    periods = _periods_stopped(bundle, state.stage)

    if key in ("backfill", "straight_lining", "flare_only"):
        new_reliability = compute_reliability(
            bundle.daily_records, today=bundle.as_of, lifetime_complete_days=bundle.lifetime_complete_days, disabled=(key,)
        )
        r = new_reliability.r
    else:
        new_reliability = dataclasses.replace(rel, disabled=(key,))
        r = rel.r
    if key == "reliability":
        r = 1.0 if rel.gate in ("open", "degraded") else 0.0
    if key == "gate":
        ungated = _ungated(bundle)
        evaluations = list(ungated["rule_evaluations"])
        suppressed = dict(ungated["suppressed_rules"])
        lab_only, tier_b, gate, r = [], True, "open", 1.0
        new_reliability = dataclasses.replace(new_reliability, gate="open", gate_reason="The gate is switched off in the console.")
    if key == "lab_rule_out":
        suppressed = {code: reason for code, reason in suppressed.items() if code not in LAB_RULE_OUTS}
    conditions = evaluate_conditions(
        evaluations, suppressed_rules=suppressed, gate=gate, gate_reason=rel.gate_reason, r=r,
        reporting_bias_suspected=rel.reporting_bias_suspected, tier_b_executed=tier_b,
        patient_age=bundle.patient_age, periods_stopped=None if key == "period_priors" else periods,
        lab_only_evaluations=lab_only,
    )
    return _view(new_reliability, conditions, state.patient_summary)


def _question_plan(bundle: PatientObservationBundle) -> Dict[str, Any]:
    ctx = _ungated(bundle)
    names = {q["code"]: str(q.get("text") or q.get("name") or q["code"]) for q in ROTATING_QUESTION_BANK}
    plan = plan_questions(
        [q["code"] for q in ROTATING_QUESTION_BANK], ctx["rule_evaluations"], records=bundle.daily_records,
        today=bundle.as_of, suppressed_rules=ctx["suppressed_rules"], patient_age=bundle.patient_age, names=names,
        tier_a_codes=[ev["condition_code"] for ev in ctx["rule_evaluations"] if ev["is_tier_a"]],
    )
    top = [item["code"] for item in plan["questions"][:4]]
    plan["answers"] = {
        code: answer_outcomes(
            code, ctx["rule_evaluations"], records=bundle.daily_records, today=bundle.as_of,
            suppressed_rules=ctx["suppressed_rules"], patient_age=bundle.patient_age,
        )
        for code in top
    }
    return plan


def evaluate(bundle: PatientObservationBundle, parts_off: Sequence[str] = ()) -> Dict[str, Any]:
    """The full engine output for one synthetic patient, plus the same patient with parts off."""
    state = UnifiedClinicalEngine.evaluate_patient(bundle)
    return {
        "as_of": bundle.as_of.isoformat(),
        "baseline": _view(state.reliability, state.conditions, state.patient_summary),
        "variants": {key: _with_part_off(state, bundle, key) for key in parts_off if key in {part[0] for part in PARTS}},
        "stage": dict(state.stage),
        "tier_a": [flag.to_dict() for flag in state.tier_a],
        "burden": dict(state.burden),
        "trends": dict(state.trends),
        "triage_evidence": dict(state.triage_evidence),
        "question_plan": _question_plan(bundle),
        "forecast": forecast_patient(bundle.daily_records, bundle.as_of, horizon=7),
        "full": state.to_dict(),
    }
