"""Ablation and baseline experiments for the unified evidence model, on synthetic patients.

    .venv/bin/python backend/scripts/unified_ablation.py [--n 800] [--seed 7] [--out results.json]

What this is: a simulation harness. Patients are generated from rules written by the same
team that wrote the model, so a good result shows the mechanics work. It is not evidence
that the model is right on real patients. Use it to check that each part of the model does
what it claims, and to compare against a fitted baseline on identical inputs.

Variants (same patients, same rule outputs):
  unified          the model as shipped
  no_reliability   R forced to 1: symptom evidence is never discounted
  no_gate          the chronic rules run before the 30-day gate, at full trust
  no_lab_rule_out  fresh normal labs no longer rule conditions out
  legacy           the shipped alert rule: confidence 60 or more, not preliminary
  logistic         L2-regularised logistic regression fitted per condition on a separate
                   training sample, using the same inputs (symptom points, objective points, R)

Logger types, because informative missingness is the claim under test:
  daily        every day
  sporadic     logs at random on about a third of days (missing completely at random)
  flare_only   logs almost only on bad days (missing not at random)
  batch        daily for two months, then typed in batches about twelve days late
"""

from __future__ import annotations

import argparse
import json
import random
import sys
from datetime import date
from pathlib import Path
from typing import Dict, List, Sequence, Tuple

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import numpy as np

from backend.app.analytics.differential import DifferentialScreeningEngine
from backend.app.analytics.patient_bundle import PatientObservationBundle
from backend.app.analytics.synthetic_patients import AS_OF, CONDITIONS, FLAG_STATUSES, LOGGERS, simulate_patient
from backend.app.analytics.unified_engine import UnifiedClinicalEngine
from backend.app.clinical.evidence_model import evaluate_conditions, sigmoid
from backend.app.clinical.evidence_table import CONDITION_SPECS, LAB_RULE_OUTS

VARIANTS = ("unified", "no_reliability", "no_gate", "no_lab_rule_out", "legacy", "logistic")


# ---------------------------------------------------------------------------------------------
# Variants
# ---------------------------------------------------------------------------------------------

def evaluate_variants(bundle: PatientObservationBundle) -> Tuple[Dict[str, list], list, float]:
    state = UnifiedClinicalEngine.evaluate_patient(bundle)
    rule_evaluations = state.legacy["rule_evaluations"]
    suppressed = state.legacy["suppressed_rules"]
    tier_b = state.legacy["tier_executed"] == "A+B"
    common = dict(
        gate=state.reliability.gate, gate_reason=state.reliability.gate_reason,
        reporting_bias_suspected=state.reliability.reporting_bias_suspected, patient_age=bundle.patient_age,
        tier_a_codes=[flag.code for flag in state.tier_a],
    )
    out: Dict[str, list] = {
        "unified": state.conditions,
        "no_reliability": evaluate_conditions(rule_evaluations, suppressed_rules=suppressed, r=1.0, tier_b_executed=tier_b, **common),
        "no_lab_rule_out": evaluate_conditions(
            rule_evaluations, suppressed_rules={k: v for k, v in suppressed.items() if k not in LAB_RULE_OUTS},
            r=state.reliability.r, tier_b_executed=tier_b, **common,
        ),
        "legacy": state.legacy["differential"],
    }
    _, ungated = DifferentialScreeningEngine.evaluate_patient_differential_with_context(
        patient_age=bundle.patient_age, straw_stage=bundle.straw_stage, daily_records=bundle.daily_records,
        bleeding_records=bundle.bleeding_records, verified_labs=bundle.verified_labs, total_recorded_days=None,
        amenorrhea_days=bundle.amenorrhea_days, today=bundle.as_of, lab_observations=bundle.lab_observations,
        surgical_history=bundle.surgical_history, active_medications=bundle.active_medications, force_tier_b=True,
    )
    out["no_gate"] = evaluate_conditions(
        ungated["rule_evaluations"], suppressed_rules=ungated["suppressed_rules"], r=1.0, gate="open",
        gate_reason=None, reporting_bias_suspected=False, tier_b_executed=True, patient_age=bundle.patient_age,
    )
    return out, rule_evaluations, state.reliability.r


def flag(variant: str, rows: list, code: str) -> bool:
    if variant == "legacy":
        return any(
            r["condition_code"] == code and r["confidence_score"] >= 60.0 and r["evidence_strength"] != "preliminary"
            for r in rows
        )
    row = next((c for c in rows if c.code == code), None)
    return row is not None and row.status in FLAG_STATUSES


def score(variant: str, rows: list, code: str) -> float:
    if variant == "legacy":
        return max((r["confidence_score"] for r in rows if r["condition_code"] == code), default=0.0)
    row = next((c for c in rows if c.code == code), None)
    return row.evidence_logit if row is not None else 0.0


def features(rule_evaluations: list, code: str, r: float) -> List[float]:
    row = next((ev for ev in rule_evaluations if ev["condition_code"] == code), None)
    if row is None:
        return [0.0, 0.0, r]
    return [row["symptom_points"] / 50.0, row["objective_points"] / 50.0, r]


# ---------------------------------------------------------------------------------------------
# Metrics and the fitted baseline
# ---------------------------------------------------------------------------------------------

def fit_logistic(x: np.ndarray, y: np.ndarray, l2: float = 1e-2, iterations: int = 30) -> np.ndarray:
    """L2-regularised logistic regression by Newton's method (no external learner needed)."""
    x1 = np.hstack([np.ones((len(x), 1)), x])
    w = np.zeros(x1.shape[1])
    ridge = l2 * np.eye(x1.shape[1])
    ridge[0, 0] = 0.0
    for _ in range(iterations):
        z = x1 @ w
        p = 1.0 / (1.0 + np.exp(-z))
        gradient = x1.T @ (p - y) + ridge @ w
        weights = np.clip(p * (1.0 - p), 1e-6, None)
        hessian = (x1 * weights[:, None]).T @ x1 + ridge
        w -= np.linalg.solve(hessian, gradient)
    return w


def auroc(scores: Sequence[float], labels: Sequence[int]) -> float:
    order = np.argsort(np.asarray(scores, dtype=float), kind="mergesort")
    sorted_scores = np.asarray(scores, dtype=float)[order]
    ranks = np.empty(len(scores), dtype=float)
    start = 0
    while start < len(scores):
        end = start
        while end + 1 < len(scores) and sorted_scores[end + 1] == sorted_scores[start]:
            end += 1
        ranks[order[start:end + 1]] = 0.5 * (start + end) + 1.0
        start = end + 1
    y = np.asarray(labels, dtype=float)
    positives = y.sum()
    negatives = len(y) - positives
    if positives == 0 or negatives == 0:
        return float("nan")
    return float((ranks[y == 1].sum() - positives * (positives + 1) / 2.0) / (positives * negatives))


def calibration_slope(logits: Sequence[float], labels: Sequence[int]) -> float:
    """Slope of y on logit(p) in a logistic fit: 1.0 is calibrated, below 1 is overconfident."""
    x = np.asarray(logits, dtype=float).reshape(-1, 1)
    y = np.asarray(labels, dtype=float)
    if y.sum() < 10 or len(y) - y.sum() < 10 or np.std(x) < 1e-9:
        return float("nan")
    return float(fit_logistic(x, y)[1])


def confusion(calls: np.ndarray, truth: np.ndarray) -> Dict[str, float]:
    if len(calls) == 0:
        return {"call_rate": float("nan"), "sensitivity": float("nan"), "false_positive_rate": float("nan")}
    tp = float(np.sum(calls & truth)); fp = float(np.sum(calls & ~truth))
    fn = float(np.sum(~calls & truth)); tn = float(np.sum(~calls & ~truth))
    return {
        "call_rate": float(np.mean(calls)),
        "sensitivity": tp / (tp + fn) if tp + fn else float("nan"),
        "false_positive_rate": fp / (fp + tn) if fp + tn else float("nan"),
    }


# ---------------------------------------------------------------------------------------------
# The experiment
# ---------------------------------------------------------------------------------------------

def run(n: int = 800, seed: int = 7, quiet: bool = False) -> Dict[str, object]:
    rng = random.Random(seed)
    codes = list(CONDITIONS)
    splits: Dict[str, list] = {}
    for split in ("train", "test"):
        patients = []
        for index in range(n):
            logger = LOGGERS[index % len(LOGGERS)]
            bundle, truth = simulate_patient(rng, logger, f"{split}-{index}")
            variants, rule_evaluations, r = evaluate_variants(bundle)
            patients.append({
                "logger": logger,
                "truth": np.array([int(truth[c]) for c in codes]),
                "variants": variants,
                "r": r,
                "x": np.array([features(rule_evaluations, c, r) for c in codes]),
            })
        splits[split] = patients

    report: Dict[str, object] = {"n_train": n, "n_test": n, "seed": seed, "as_of": AS_OF.isoformat(), "variants": {}, "by_logger": {}}

    # Fitted baseline: one logistic regression per condition, on the training sample.
    fitted = {}
    for k, code in enumerate(codes):
        x = np.vstack([p["x"][k] for p in splits["train"]])
        y = np.array([p["truth"][k] for p in splits["train"]])
        if 25 <= y.sum() <= len(y) - 25:
            fitted[code] = fit_logistic(x, y)

    # Matched call rate: the baseline flags the same share of training patients as the model.
    thresholds = {}
    for code, weights in fitted.items():
        k = codes.index(code)
        train_scores = np.array([float(np.array([1.0, *p["x"][k]]) @ weights) for p in splits["train"]])
        model_rate = float(np.mean([flag("unified", p["variants"]["unified"], code) for p in splits["train"]]))
        thresholds[code] = float(np.quantile(train_scores, 1.0 - model_rate)) if 0.0 < model_rate < 1.0 else None

    for variant in VARIANTS:
        calls, truth, scores, probs, logits = [], [], [], [], []
        for p in splits["test"]:
            for k, code in enumerate(codes):
                if variant == "logistic":
                    if code not in fitted or thresholds.get(code) is None:
                        continue  # too few cases in training to fit, or nothing to match
                    logit = float(np.array([1.0, *p["x"][k]]) @ fitted[code])
                    calls.append(logit >= thresholds[code])
                    scores.append(logit)
                    logits.append(logit)
                    probs.append(sigmoid(logit))
                else:
                    calls.append(flag(variant, p["variants"][variant], code))
                    scores.append(score(variant, p["variants"][variant], code))
                    if variant != "legacy":
                        row = next(c for c in p["variants"][variant] if c.code == code)
                        logits.append(row.posterior_logit)
                        probs.append(row.p)
                truth.append(bool(p["truth"][k]))
        truth_arr = np.array(truth, dtype=bool)
        metrics = confusion(np.array(calls, dtype=bool), truth_arr)
        metrics["auroc"] = auroc(scores, truth_arr.astype(int))
        if probs:
            probs_arr = np.array(probs)
            metrics["brier"] = float(np.mean((probs_arr - truth_arr) ** 2))
            metrics["calibration_slope"] = calibration_slope(logits, truth_arr.astype(int))
        report["variants"][variant] = metrics

    for logger in LOGGERS:
        block = {}
        for variant in ("unified", "no_reliability", "no_gate", "legacy"):
            calls, truth = [], []
            for p in splits["test"]:
                if p["logger"] != logger:
                    continue
                for k, code in enumerate(codes):
                    truth.append(bool(p["truth"][k])); calls.append(flag(variant, p["variants"][variant], code))
            metrics = confusion(np.array(calls, dtype=bool), np.array(truth, dtype=bool))
            metrics["screens_open_share"] = float(np.mean([
                any(c.status not in ("not_screened", "not_applicable") for c in p["variants"]["unified"]) for p in splits["test"] if p["logger"] == logger
            ]))
            block[variant] = metrics
        report["by_logger"][logger] = block

    if not quiet:
        print_report(report)
    return report


def _fmt(value: float) -> str:
    return "   n/a" if value != value else f"{value:6.3f}"


def print_report(report: Dict[str, object]) -> None:
    print(f"\nSynthetic ablation: {report['n_test']} test patients per run, seed {report['seed']}. Simulation, not evidence.")
    print("\nOverall (all conditions pooled; the logistic baseline calls at the model's own rate)")
    print(f"{'variant':16s} {'calls':>6s} {'sens':>6s} {'FPR':>6s} {'AUROC':>6s} {'Brier':>6s} {'cal.slope':>9s}")
    for variant in VARIANTS:
        m = report["variants"][variant]
        print(f"{variant:16s} {_fmt(m['call_rate']):>6s} {_fmt(m['sensitivity']):>6s} {_fmt(m['false_positive_rate']):>6s} "
              f"{_fmt(m['auroc']):>6s} {_fmt(m.get('brier', float('nan'))):>6s} {_fmt(m.get('calibration_slope', float('nan'))):>9s}")
    print("\nBy logger type (false positive rate / sensitivity); 'screening open' = share past the 30-day gate")
    print(f"{'logger':11s} {'open':>5s} " + " ".join(f"{v:>26s}" for v in ("unified", "no_reliability", "no_gate", "legacy")))
    for logger in LOGGERS:
        block = report["by_logger"][logger]
        cells = " ".join(
            f"{_fmt(block[v]['false_positive_rate'])} FPR {_fmt(block[v]['sensitivity'])} sens" for v in ("unified", "no_reliability", "no_gate", "legacy")
        )
        print(f"{logger:11s} {_fmt(block['unified']['screens_open_share']):>5s} {cells}")
    print("\nRead it as: a calibration slope near 1 means the numbers behave like probabilities on this")
    print("synthetic population; well below 1 means overconfident. None of this transfers to real patients.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--n", type=int, default=800, help="patients per split (training and test)")
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--out", type=str, default=None, help="write the full report as JSON to this path")
    args = parser.parse_args()
    result = run(n=args.n, seed=args.seed)
    if args.out:
        Path(args.out).write_text(json.dumps(result, indent=1, sort_keys=True))
        print(f"\nFull report written to {args.out}")
