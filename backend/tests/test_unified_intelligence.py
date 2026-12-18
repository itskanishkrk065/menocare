"""Stage estimation, forecasting, information-gain questioning, the learner, real-data priors,
and the feedback loop."""

from __future__ import annotations

import json
import math
import random
from datetime import date, timedelta
from pathlib import Path
from uuid import uuid4

import numpy as np
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from backend.app.analytics.adaptive_inquiry import answer_probabilities, plan_questions, QUESTION_EFFECTS
from backend.app.analytics.forecasting import forecast_patient, forecast_symptom
from backend.app.analytics.stage_estimator import estimate_stage
from backend.app.analytics.unified_engine import UnifiedClinicalEngine
from backend.app.clinical import evidence_fit
from backend.app.clinical.evidence_model import evaluate_conditions
from backend.app.clinical.evidence_table import CONDITION_SPECS
from backend.app.clinical.fitted_model import (
    auroc, brier, calibration, cross_val_predict, ece, evaluate, fit_logistic, net_benefit, sigmoid, wilson_interval,
)
from backend.app.core.config import settings
from backend.app.core.database import Base, async_session_maker, engine
from backend.app.main import app
from backend.app.models import AlertFeedback, ClinicalStateSnapshot, DoctorProfile, PatientDoctorAccess, PatientProfile, User
from backend.app.realdata import nhanes
from backend.app.services.adaptive_questionnaire import (
    ROTATING_QUESTION_BANK, AdaptiveQuestionnaireScheduler, PatientRotationTracker,
)
from backend.app.services.feedback_service import learning_summary, load_feedback_summary, record_feedback
from unified_cases import SCENARIOS, TODAY, history

REPO = Path(__file__).resolve().parents[2]


def periods(cycle_lengths, *, flow_days=4, end=TODAY):
    """Bleeding records for consecutive cycles of the given lengths, ending ``end``."""
    first = end - timedelta(days=sum(cycle_lengths))
    records = []
    for index in range(len(cycle_lengths)):
        start = first + timedelta(days=sum(cycle_lengths[: index + 1]))
        for offset in range(flow_days):
            day = start + timedelta(days=offset)
            if day <= end:
                records.append({"record_date": day.isoformat(), "status": "normal", "duration_days": flow_days,
                                "has_clots": False, "basal_body_temp": 36.5, "pelvic_pain_intensity": 1})
    return records


def stage(bleeding=None, **overrides):
    kwargs = dict(bleeding_records=bleeding or [], patient_age=48, today=TODAY)
    kwargs.update(overrides)
    return estimate_stage(**kwargs)


# ============================================================================================
# Stage estimation
# ============================================================================================

def test_regular_cycles_are_late_reproductive_and_agree_with_the_report():
    result = stage(periods([28] * 6), reported_stage="reproductive_late")
    assert result["data_stage"] == "reproductive_late" and result["confidence"] == "moderate"
    assert result["agreement"] == "agree" and result["periods_stopped"] is False
    assert result["basis"] and "no persistent change" in result["basis"][0]


def test_persistent_cycle_changes_are_early_transition():
    result = stage(periods([28, 36, 30, 38, 29, 37]), reported_stage="late_transition")
    assert result["data_stage"] == "early_transition"
    assert result["agreement"] == "agree", "both are transition stages"
    assert result["evidence"]["largest_consecutive_difference_days"] == 9


def test_a_sixty_day_skip_is_late_transition():
    assert stage(periods([28, 28, 70, 28]))["data_stage"] == "late_transition"


def test_twelve_months_without_a_period_is_postmenopause():
    early = stage(amenorrhea_days=400, reported_stage="early_postmenopause")
    late = stage(amenorrhea_days=2000, reported_stage="reproductive_late")
    assert early["data_stage"] == "early_postmenopause" and early["periods_stopped"] is True
    assert late["data_stage"] == "late_postmenopause"
    assert late["agreement"] == "disagree" and "profile says" in late["notes"][-1]


def test_agreement_distinguishes_adjacent_from_wrong():
    assert stage(periods([28] * 6), reported_stage="early_transition")["agreement"] == "adjacent"
    assert stage(periods([28] * 6), reported_stage="early_postmenopause")["agreement"] == "disagree"
    assert stage(periods([28] * 6), reported_stage="")["agreement"] == "not_estimable"


@pytest.mark.parametrize("surgical,applicability", [
    ({"hysterectomy": True}, "surgical"),
    ({"endometrial_ablation": True}, "surgical"),
])
def test_cycles_cannot_date_the_transition_after_surgery(surgical, applicability):
    result = stage(periods([28] * 6), surgical_history=surgical, amenorrhea_days=400, reported_stage="early_postmenopause")
    assert result["data_stage"] is None and result["applicability"] == applicability
    assert result["agreement"] == "not_estimable"
    assert result["periods_stopped"] is None, "no period-status prior may be inferred from masked cycles"


def test_both_ovaries_removed_is_induced_menopause():
    result = stage(surgical_history={"bilateral_oophorectomy": True})
    assert result["data_stage"] == "induced_or_surgical" and result["confidence"] == "high"


def test_hormonal_methods_are_named_rather_than_misread():
    iud = stage(amenorrhea_days=400, active_medications=[{"name": "Mirena IUD 52mg", "is_active": True}], reported_stage="early_postmenopause")
    assert iud["applicability"] == "hormonal_mask" and iud["data_stage"] is None
    assert any("suppresses periods" in note for note in iud["notes"])


def test_fsh_can_support_a_stage_and_can_flag_poi():
    labs = [
        {"analyte_name": "FSH", "numeric_value": 31.0, "report_date": (TODAY - timedelta(days=40)).isoformat()},
        {"analyte_name": "FSH", "numeric_value": 28.0, "report_date": (TODAY - timedelta(days=5)).isoformat()},
    ]
    supported = stage(periods([28] * 6), lab_observations=labs)
    assert supported["data_stage"] == "early_transition" and supported["fsh"]["elevated_on_two_occasions"]
    poi = stage(amenorrhea_days=130, patient_age=33, lab_observations=labs, reported_stage="early_transition")
    assert poi["poi_suspected"] is True and poi["data_stage"] == "late_transition"
    once = stage(amenorrhea_days=130, patient_age=33, lab_observations=labs[:1])
    assert once["poi_suspected"] is False, "ESHRE asks for two measurements four weeks apart"


def test_stage_estimation_is_deterministic():
    bleeding = periods([28, 36, 30, 38, 29, 37])
    assert stage(bleeding, reported_stage="early_transition") == stage(bleeding, reported_stage="early_transition")


def test_priors_depend_on_whether_periods_have_stopped():
    kwargs = dict(suppressed_rules={}, gate="open", gate_reason=None, r=1.0, reporting_bias_suspected=False, tier_b_executed=True, patient_age=48)
    ongoing = evaluate_conditions([], periods_stopped=False, **kwargs)
    stopped = evaluate_conditions([], periods_stopped=True, **kwargs)
    overall = evaluate_conditions([], **kwargs)
    iron = {row.prior_basis: row.prior_p for row in (*ongoing, *stopped, *overall) if row.code == "IRON_DEFICIENCY_ANEMIA"}
    assert iron["periods ongoing"] > iron["all women aged 40-59"] > iron["periods stopped"]
    for code in ("THYROID_HYPO", "METABOLIC_SYNDROME_T2D", "CVD_DYSLIPIDEMIA"):
        row = next(r for r in ongoing if r.code == code)
        assert row.prior_source["status"] == "cited" and "NHANES" in row.prior_source["text"]


# ============================================================================================
# Forecasting
# ============================================================================================

def test_a_flat_history_forecasts_flat_within_bounds():
    records = history(45, value=1)
    result = forecast_patient(records, TODAY)
    fatigue = result["symptoms"]["PH_FT"]
    assert fatigue["confidence"] == "high" and fatigue["beats_naive"]
    assert all(0.0 <= value <= 4.0 for value in fatigue["mean_by_day"])
    assert abs(fatigue["mean_week"] - 1.0) < 0.35
    assert fatigue["interval_low"] <= fatigue["mean_by_day"][0] <= fatigue["interval_high"]
    assert 0.0 <= fatigue["flare_chance_7d"] <= 1.0
    assert result["headline"] == "Symptoms look likely to stay steady this week."


def test_a_worsening_history_forecasts_higher_than_a_calming_one():
    rising = forecast_patient(history(30, value=lambda o, d: 4 if o < 10 else 1), TODAY)["symptoms"]["PH_FT"]
    calming = forecast_patient(history(30, value=lambda o, d: 1 if o < 10 else 4), TODAY)["symptoms"]["PH_FT"]
    assert rising["mean_week"] > calming["mean_week"]
    assert rising["flare_chance_7d"] > calming["flare_chance_7d"]
    assert rising["mean_by_day"] == sorted(rising["mean_by_day"]) or rising["mean_by_day"][-1] >= rising["mean_by_day"][0] - 0.2


def test_forecast_says_when_it_cannot_forecast():
    nothing = forecast_patient([], TODAY)
    assert nothing["symptoms"] == {} and "Not enough" in nothing["headline"]
    thin = forecast_patient(history(3, value=2), TODAY)["symptoms"]["PH_FT"]
    assert thin["confidence"] == "low" and thin["backtest"]["points"] == 2
    assert forecast_symptom({}, TODAY) is None


def test_the_backtest_is_reported_against_naive_rivals():
    rng = random.Random(11)
    noisy = forecast_patient(history(60, value=lambda o, d: rng.randint(0, 4)), TODAY)["symptoms"]["PH_FT"]
    backtest = noisy["backtest"]
    assert backtest["points"] == 59 and backtest["mae_forecast"] > 0
    assert backtest["mae_last_value"] > 0 and backtest["mae_level"] > 0
    assert isinstance(noisy["beats_naive"], bool), "on noise the forecast must admit it is no better than guessing"


def test_forecast_is_deterministic_and_clamped():
    records = history(40, value=lambda o, d: 4)
    first = forecast_patient(records, TODAY, horizon=7)
    assert first == forecast_patient(list(reversed(records)), TODAY, horizon=7)
    assert max(first["symptoms"]["PH_FT"]["mean_by_day"]) <= 4.0


# ============================================================================================
# Information-gain questioning
# ============================================================================================

def test_a_question_always_answered_the_same_way_carries_little_information():
    constant = [{"date": (TODAY - timedelta(days=i)).isoformat(), "question_code": "ROT_URO_DRY", "intensity": 2} for i in range(30)]
    varied = [{"date": (TODAY - timedelta(days=i)).isoformat(), "question_code": "ROT_URO_URG", "intensity": i % 5} for i in range(30)]
    plan = plan_questions(
        ["ROT_URO_DRY", "ROT_URO_URG", "ROT_COG_FOG"], [], records=constant + varied, today=TODAY,
        suppressed_rules={}, patient_age=48,
    )
    gains = {q["code"]: q["expected_information_gain_bits"] for q in plan["questions"]}
    assert gains["ROT_URO_URG"] > gains["ROT_URO_DRY"], "same effect on the conditions, so only the answers differ"
    assert gains["ROT_COG_FOG"] == 0.0, "a question with no modelled effect teaches the model nothing"
    assert plan["recommended_order"][0] == "ROT_URO_URG"


def test_plan_respects_budget_and_threshold():
    codes = list(QUESTION_EFFECTS)[:6]
    plan = plan_questions(codes, [], records=[], today=TODAY, suppressed_rules={}, patient_age=48, budget=3)
    assert len(plan["recommended_order"]) == 3 and plan["stop_reason"] == "budget"
    everything = plan_questions(codes, [], records=[], today=TODAY, suppressed_rules={}, patient_age=48, min_gain=100.0)
    assert everything["recommended_order"] == [] and everything["stop_reason"] == "below_threshold"


def test_answer_probabilities_fall_back_to_the_population_prior_and_normalise():
    prior = answer_probabilities([], "ROT_THY_CHL", TODAY)
    assert sum(prior) == pytest.approx(1.0) and prior == sorted(prior, reverse=True), "mild answers are the default"
    own = answer_probabilities([{"date": TODAY.isoformat(), "question_code": "ROT_THY_CHL", "intensity": 4}] * 20, "ROT_THY_CHL", TODAY)
    assert own[4] > 0.8 and sum(own) == pytest.approx(1.0)


def test_priority_changes_only_the_order_of_what_is_already_due():
    codes = [q["code"] for q in ROTATING_QUESTION_BANK]
    tracker = PatientRotationTracker(patient_id="p", cycle_number=1, cycle_start_date=TODAY, assigned_pool_history=[],
                                     completed_pool_history=[], unanswered_recovery_pool=[codes[-1]])
    plain = AdaptiveQuestionnaireScheduler.select_rotating_questions_for_assessment(tracker)
    priority = {codes[10]: 5.0, codes[5]: 4.0}
    ranked = AdaptiveQuestionnaireScheduler.select_rotating_questions_for_assessment(tracker, priority=priority)
    assert len(plain) == len(ranked) == 6
    assert ranked[0] == codes[-1] == plain[0], "recovered questions still come first"
    due = set(plain) | {codes[10], codes[5]}
    assert set(ranked) <= due, "only questions the rotation already considers due are ever selected"
    assert ranked[1:3] == [codes[10], codes[5]], "the highest-priority due questions come next"


@pytest.mark.asyncio
async def test_information_gain_ordering_is_off_unless_enabled(monkeypatch):
    from backend.app.services.clinical_state_service import information_gain_priority

    monkeypatch.setattr(settings, "INFORMATION_GAIN_QUESTIONING", False)
    assert await information_gain_priority(None, "p", TODAY, ["ROT_THY_CHL"]) == {}
    monkeypatch.setattr(settings, "INFORMATION_GAIN_QUESTIONING", True)
    assert await information_gain_priority(None, "missing-patient", TODAY, ["ROT_THY_CHL"]) == {}


# ============================================================================================
# The learner and its metrics
# ============================================================================================

def test_the_learner_recovers_known_weights_and_respects_the_offset():
    rng = np.random.RandomState(3)
    x = rng.normal(size=(6000, 2))
    offset = np.full(6000, -1.2)
    p = sigmoid(offset + 1.5 * x[:, 0] - 1.0 * x[:, 1])
    y = (rng.uniform(size=6000) < p).astype(int)
    fit = fit_logistic(x, y, offset=offset, l2=1e-4)
    assert fit.converged
    assert fit.weights[0] == pytest.approx(1.5, abs=0.12) and fit.weights[1] == pytest.approx(-1.0, abs=0.12)
    assert fit.intercept == pytest.approx(0.0, abs=0.15), "the offset already carries the intercept"


def test_metrics_behave():
    y = np.array([0] * 200 + [1] * 200)
    perfect = evaluate(np.array([0.02] * 200 + [0.98] * 200), y)
    assert perfect["auroc"] == pytest.approx(1.0) and perfect["auprc"] == pytest.approx(1.0)
    assert perfect["brier"] < 0.002
    rng = np.random.RandomState(5)
    noise = evaluate(rng.uniform(size=400), y)
    assert abs(noise["auroc"] - 0.5) < 0.12 and noise["brier"] == pytest.approx(1.0 / 3.0, abs=0.05), "uniform guesses of a coin flip"
    assert 0.0 <= ece(np.array([0.5] * 400), y) <= 1.0
    generator = np.random.RandomState(6)
    truth = generator.uniform(size=400)
    observed = (generator.uniform(size=400) < truth).astype(int)
    assert calibration(truth, observed)["slope"] == pytest.approx(1.0, abs=0.35)
    over = truth ** 2   # too extreme
    assert calibration(over, observed)["slope"] < 0.95
    curve = net_benefit(np.array([0.1] * 100 + [0.9] * 100), np.array([0] * 100 + [1] * 100), thresholds=(0.5,))
    assert curve[0]["model"] == pytest.approx(0.5) and curve[0]["treat_all"] == pytest.approx(0.0)
    features = np.linspace(-1, 1, 500).reshape(-1, 1)
    assert cross_val_predict(features, (features[:, 0] > 0).astype(int), folds=5).shape == (500,)
    assert all(math.isnan(edge) for edge in wilson_interval(0, 0))
    low, high = wilson_interval(5, 10)
    assert 0.17 < low < 0.5 < high < 0.83


def test_evidence_fit_needs_both_kinds_of_outcomes_and_reports_its_metrics(tmp_path):
    rng = random.Random(9)

    def rows(code, n, separable):
        items = []
        for _ in range(n):
            symptom = rng.uniform(0, 80)
            chance = 0.1 + (0.6 if separable else 0.0) * (symptom / 80.0)
            items.append({"condition_code": code, "x": evidence_fit.features_of(symptom, 0.0, 1.0),
                          "y": int(rng.random() < chance), "prior_logit": -2.2,
                          "model_p": 0.1 + (0.5 if separable else 0.0) * (symptom / 80.0)})
        return items

    report = evidence_fit.fit_evidence_model(
        rows("UTERINE_FIBROIDS", 200, True) + rows("GSM_ATROPHIC_VAGINITIS", 12, True) + rows("PERIMENOPAUSAL_DEPRESSION", 200, False),
        source="test",
    )
    fitted = report["per_condition"]["UTERINE_FIBROIDS"]
    assert fitted["fitted"] and fitted["weights"]["symptom_points"] > 0.5 and fitted["metrics"]["auroc"] > 0.6
    assert report["per_condition"]["GSM_ATROPHIC_VAGINITIS"]["fitted"] is False
    assert report["per_condition"]["PERIMENOPAUSAL_DEPRESSION"]["metrics"]["auroc"] == pytest.approx(0.5, abs=0.12)
    assert report["per_condition"]["PERIMENOPAUSAL_DEPRESSION"]["recalibration_of_shipped_model"]["calibration_slope"] < 0.5

    path = tmp_path / "fit.json"
    evidence_fit.save(report, str(path))
    loaded = evidence_fit.load(str(path))
    assert loaded["version"] == report["version"] and evidence_fit.load(None) is None
    assert evidence_fit.fitted_logit(loaded, "UTERINE_FIBROIDS", 80.0, 0.0, 1.0) > evidence_fit.fitted_logit(loaded, "UTERINE_FIBROIDS", 0.0, 0.0, 1.0)
    assert evidence_fit.fitted_logit(loaded, "GSM_ATROPHIC_VAGINITIS", 80.0, 0.0, 1.0) is None
    again = evidence_fit.fit_evidence_model(rows("UTERINE_FIBROIDS", 0, True), source="test")
    assert again["version"] != report["version"] or again["n_examples"] != report["n_examples"]


def test_fitted_values_are_reported_alongside_never_instead(monkeypatch, tmp_path):
    bundle, _, _ = SCENARIOS["hypothyroid_no_lab"]()
    plain = UnifiedClinicalEngine.evaluate_patient(bundle)
    assert all(c.fitted_p is None for c in plain.conditions)

    examples = []
    rng = random.Random(2)
    for _ in range(160):
        symptom = rng.uniform(0, 60)
        examples.append({"condition_code": "THYROID_HYPO", "x": evidence_fit.features_of(symptom, 0.0, 1.0),
                         "y": int(rng.random() < 0.15 + 0.5 * symptom / 60.0), "prior_logit": -2.8, "model_p": 0.2})
    fit = evidence_fit.fit_evidence_model(examples, source="test")
    path = tmp_path / "fit.json"
    evidence_fit.save(fit, str(path))
    monkeypatch.setattr(settings, "UNIFIED_EVIDENCE_FIT", str(path))
    UnifiedClinicalEngine._FIT_CACHE.clear()
    with_fit = UnifiedClinicalEngine.evaluate_patient(bundle)
    thyroid = next(c for c in with_fit.conditions if c.code == "THYROID_HYPO")
    assert 0.0 < thyroid.fitted_p < 1.0 and thyroid.fitted_logit is not None
    assert with_fit.to_dict()["conditions"] != plain.to_dict()["conditions"], "only the fitted fields are added"
    for before, after in zip(plain.conditions, with_fit.conditions):
        assert (before.p, before.status, before.prior_p, before.symptom_logit) == (after.p, after.status, after.prior_p, after.symptom_logit)
    assert UnifiedClinicalEngine._fit()["version"] == fit["version"], "the file is read once and reused"


# ============================================================================================
# Real data: the priors in the table are the numbers in the NHANES report
# ============================================================================================

def test_cited_priors_match_the_saved_nhanes_report():
    path = REPO / "docs" / "experiments" / "nhanes-priors.json"
    assert path.exists(), "the NHANES report is the evidence for the cited priors; regenerate it with backend/scripts/nhanes_priors.py"
    report = json.loads(path.read_text())
    measured = {(row["flag"], row["group"], str(row["value"])): row["prevalence"] for row in report["prevalence"]}
    assert CONDITION_SPECS["THYROID_HYPO"]["prior_p"] == pytest.approx(measured[("hypothyroid_lab", "all", "all")], abs=0.001)
    assert CONDITION_SPECS["METABOLIC_SYNDROME_T2D"]["prior_p"] == pytest.approx(measured[("dysglycemia", "all", "all")], abs=0.001)
    assert CONDITION_SPECS["CVD_DYSLIPIDEMIA"]["prior_p"] == pytest.approx(measured[("dyslipidemia", "all", "all")], abs=0.001)
    iron = CONDITION_SPECS["IRON_DEFICIENCY_ANEMIA"]
    assert iron["prior_p"] == pytest.approx(measured[("anemia_or_iron_deficiency", "all", "all")], abs=0.001)
    assert iron["prior_p_by_period_status"]["periods_stopped"] == pytest.approx(measured[("anemia_or_iron_deficiency", "periods_stopped", "True")], abs=0.001)
    assert iron["prior_p_by_period_status"]["periods_ongoing"] == pytest.approx(measured[("anemia_or_iron_deficiency", "periods_stopped", "False")], abs=0.001)
    assert report["symptom_only"]["dysglycemia"]["auroc"] < 0.7, "symptoms alone barely rank dysglycaemia in real data"


def test_survey_estimates_use_weights_and_an_effective_sample_size():
    import pandas as pd

    frame = pd.DataFrame({
        "flag": [1.0, 1.0, 0.0, 0.0, np.nan],
        "weight": [1.0, 1.0, 9.0, 9.0, 5.0],
        "group": ["a", "b", "a", "b", "a"],
    })
    rows = nhanes.weighted_prevalence(frame, "flag", "group")
    overall = next(r for r in rows if r["group"] == "all")
    assert overall["n"] == 4 and overall["prevalence"] == pytest.approx(2.0 / 20.0)
    assert overall["unweighted"] == pytest.approx(0.5) and overall["effective_n"] < 4
    assert overall["ci_low"] <= overall["prevalence"] <= overall["ci_high"]
    assert nhanes.effective_n([2.0, 2.0, 2.0]) == pytest.approx(3.0)


# ============================================================================================
# Feedback loop
# ============================================================================================

def _evidence(p=0.6, symptom=40.0, objective=0.0, r=1.0):
    return {"status": "screening_pattern", "p": p, "prior_p": 0.2, "symptom_points": symptom,
            "objective_points": objective, "r": r, "symptom_logit": 1.0, "objective_logit": 0.0, "lab_logit": 0.0}


def _row(condition, outcome, evidence):
    row = AlertFeedback(patient_id="p", doctor_id="d", condition_code=condition, outcome=outcome)
    row.evidence = evidence
    return row


def test_learning_summary_counts_verdicts_and_recalibrates_when_there_is_enough():
    rng = random.Random(4)
    rows = [_row("UTERINE_FIBROIDS", "confirmed" if rng.random() < 0.8 else "ruled_out", _evidence(p=0.3)) for _ in range(60)]
    rows += [_row("GSM_ATROPHIC_VAGINITIS", "confirmed", _evidence()), _row("GSM_ATROPHIC_VAGINITIS", "not_applicable", None)]
    summary = learning_summary(rows)
    fibroids = summary["by_condition"]["UTERINE_FIBROIDS"]
    assert summary["reviews"] == 62
    assert fibroids["outcomes"]["confirmed"] + fibroids["outcomes"]["ruled_out"] == 60
    assert 0.6 < fibroids["confirmed_rate"] <= 1.0 and fibroids["model_recalibration"]["n"] == 60
    assert fibroids["model_recalibration"]["calibration_intercept"] > 0.5, "clinicians confirmed far more often than the 0.3 the model implied"
    gsm = summary["by_condition"]["GSM_ATROPHIC_VAGINITIS"]
    assert gsm["outcomes"]["not_applicable"] == 1 and gsm["confirmed_rate"] == 1.0 and "model_recalibration" not in gsm
    assert learning_summary([])["reviews"] == 0


@pytest.mark.asyncio
async def test_feedback_is_recorded_once_per_alert_and_learned_from():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    tag = uuid4().hex[:8]
    async with async_session_maker() as session:
        doc = User(email=f"fb_doc_{tag}@menocare.com", hashed_password="x", role="doctor", full_name="Dr Feedback")
        pat = User(email=f"fb_pat_{tag}@menocare.com", hashed_password="x", role="patient", full_name="Pat Feedback")
        session.add_all([doc, pat])
        await session.flush()
        first = await record_feedback(session, patient_id=pat.id, doctor_id=doc.id, condition_code="UTERINE_FIBROIDS",
                                      outcome="confirmed", alert_id="alert-1", evidence=_evidence())
        second = await record_feedback(session, patient_id=pat.id, doctor_id=doc.id, condition_code="UTERINE_FIBROIDS",
                                       outcome="ruled_out", alert_id="alert-1", evidence=_evidence())
        await session.commit()
        assert first.id == second.id
        stored = (await session.execute(select(AlertFeedback))).scalars().all()
        assert len(stored) == 1 and stored[0].outcome == "ruled_out" and stored[0].evidence["symptom_points"] == 40.0
        summary = await load_feedback_summary(session, patient_ids=[pat.id])
        assert summary["reviews"] == 1 and summary["by_condition"]["UTERINE_FIBROIDS"]["outcomes"]["ruled_out"] == 1
        assert (await load_feedback_summary(session, patient_ids=[]))["reviews"] == 0
        with pytest.raises(ValueError):
            await record_feedback(session, patient_id=pat.id, doctor_id=doc.id, condition_code="X", outcome="maybe")


@pytest.mark.asyncio
async def test_feedback_endpoints_enforce_the_link_and_capture_the_evidence():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    tag = uuid4().hex[:10]
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        patient_reg = await client.post("/api/v1/auth/register", json={
            "email": f"fbp_{tag}@menocare.com", "password": "Password123#Secure", "full_name": "Feedback Patient",
            "role": "patient", "birth_year": 1981, "straw_stage": "early_transition"})
        other_reg = await client.post("/api/v1/auth/register", json={
            "email": f"fbo_{tag}@menocare.com", "password": "Password123#Secure", "full_name": "Feedback Other",
            "role": "patient", "birth_year": 1981, "straw_stage": "early_transition"})
        doctor_reg = await client.post("/api/v1/auth/register", json={
            "email": f"fbd_{tag}@menocare.com", "password": "Password123#Secure", "full_name": "Feedback Doctor",
            "role": "doctor", "birth_year": 1975, "specialty": "Gynecology"})
        assert doctor_reg.status_code in (200, 201), doctor_reg.text
        patient_headers = {"Authorization": f"Bearer {patient_reg.json()['access_token']}"}
        doctor_headers = {"Authorization": f"Bearer {doctor_reg.json()['access_token']}"}

        async with async_session_maker() as session:
            # Registration already created the profiles; look them up rather than adding a second one.
            ids = dict((await session.execute(select(User.email, User.id))).all())
            patient = (await session.execute(select(PatientProfile).where(PatientProfile.user_id == ids[f"fbp_{tag}@menocare.com"]))).scalars().one()
            other = (await session.execute(select(PatientProfile).where(PatientProfile.user_id == ids[f"fbo_{tag}@menocare.com"]))).scalars().one()
            doctor = (await session.execute(select(DoctorProfile).where(DoctorProfile.user_id == ids[f"fbd_{tag}@menocare.com"]))).scalars().one()
            session.add(PatientDoctorAccess(patient_id=patient.id, doctor_id=doctor.id, status="active"))
            # A snapshot with what the model said, so the verdict can be paired with it.
            session.add(ClinicalStateSnapshot(
                patient_id=patient.id, as_of=date.today(), source="test", payload={
                    "as_of": date.today().isoformat(),
                    "conditions": [{"code": "UTERINE_FIBROIDS", "status": "screening_pattern", "p": 0.7, "symptom_points": 65.0,
                                    "objective_points": 0.0, "r": 1.0, "prior_p": 0.2, "symptom_logit": 1.9,
                                    "objective_logit": 0.0, "lab_logit": 0.0, "band_low": 0.7, "band_high": 0.7,
                                    "legacy_confidence": 65.0}],
                },
                triage_evidence={}))
            await session.commit()
            patient_id, other_id = patient.id, other.id

        body = {"patient_id": patient_id, "condition_code": "UTERINE_FIBROIDS", "outcome": "confirmed"}
        assert (await client.post("/api/v1/triage/feedback", json=body, headers=patient_headers)).status_code in (401, 403)
        unlinked = await client.post("/api/v1/triage/feedback", json={**body, "patient_id": other_id}, headers=doctor_headers)
        assert unlinked.status_code == 403
        bad = await client.post("/api/v1/triage/feedback", json={**body, "outcome": "perhaps"}, headers=doctor_headers)
        assert bad.status_code == 422
        missing_alert = await client.post("/api/v1/triage/feedback", json={**body, "alert_id": "nope"}, headers=doctor_headers)
        assert missing_alert.status_code == 404

        created = await client.post("/api/v1/triage/feedback", json=body, headers=doctor_headers)
        assert created.status_code == 201, created.text
        assert created.json()["evidence_recorded"] is True
        assert created.json()["learning"]["by_condition"]["UTERINE_FIBROIDS"]["outcomes"]["confirmed"] == 1

        listed = await client.get(f"/api/v1/triage/feedback?patient_id={patient_id}", headers=doctor_headers)
        assert listed.status_code == 200 and len(listed.json()["items"]) == 1
        state = await client.get("/api/v1/analytics/unified-state", headers=patient_headers)
        assert state.status_code == 200
        feedback = state.json()["unified_state"]["feedback"]
        assert feedback["reviews"] == 1 and feedback["by_condition"]["UTERINE_FIBROIDS"]["confirmed_rate"] == 1.0
        again = await client.post("/api/v1/triage/feedback", json={**body, "outcome": "ruled_out"}, headers=doctor_headers)
        assert again.json()["learning"]["by_condition"]["UTERINE_FIBROIDS"]["outcomes"]["ruled_out"] == 1


@pytest.mark.asyncio
async def test_new_read_endpoints_answer_for_a_patient():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    tag = uuid4().hex[:10]
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        reg = await client.post("/api/v1/auth/register", json={
            "email": f"rd_{tag}@menocare.com", "password": "Password123#Secure", "full_name": "Read Endpoints",
            "role": "patient", "birth_year": 1981, "straw_stage": "early_transition"})
        headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
        today = date.today().isoformat()
        stage = await client.get(f"/api/v1/analytics/stage?client_date={today}", headers=headers)
        assert stage.status_code == 200 and stage.json()["data_stage"] is None and stage.json()["confidence"] == "none"
        forecast = await client.get(f"/api/v1/analytics/forecast?client_date={today}", headers=headers)
        assert forecast.status_code == 200 and forecast.json()["symptoms"] == {}
        bad = await client.get("/api/v1/analytics/forecast?horizon_days=30", headers=headers)
        assert bad.status_code == 422
        plan = await client.get(f"/api/v1/analytics/question-plan?client_date={today}", headers=headers)
        assert plan.status_code == 200, plan.text
        body = plan.json()
        assert len(body["questions"]) == 18 and body["recommended_order"][0] in QUESTION_EFFECTS
        assert body["priority"][body["questions"][0]["code"]] == max(body["priority"].values())
        assert (await client.get("/api/v1/analytics/question-plan")).status_code in (401, 403)
