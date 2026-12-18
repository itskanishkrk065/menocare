"""Fits the evidence model's weights from labelled outcomes instead of hand-setting them.

The shipped model maps each rule's evidence to log-odds with fixed curves. This module learns
that mapping: per condition, a logistic regression on the same inputs the model sees (symptom
points, objective points, reliability) with the log prior as a fixed offset. On a small sample
the L2 penalty keeps the fitted weights close to "no effect"; as labelled outcomes accumulate
they take over.

It also recalibrates the shipped model: a logistic regression of the outcome on the model's own
log-odds gives the slope and intercept by which it is over- or under-confident.

Labels come from clinicians (``alert_feedback``), never from the model's own output.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence

import numpy as np

from backend.app.clinical.fitted_model import cross_val_predict, evaluate, fit_logistic, logit, sigmoid

FEATURES = ("symptom_points", "objective_points", "reliability")
FEATURE_SCALE = 50.0          # the legacy alert threshold, so one unit is "a full alert's worth of points"
MIN_ROWS_PER_CONDITION = 40
MIN_EACH_CLASS = 10
L2 = 1e-2


def features_of(symptom_points: float, objective_points: float, reliability: float) -> List[float]:
    return [float(symptom_points) / FEATURE_SCALE, float(objective_points) / FEATURE_SCALE, float(reliability)]


def example_from_evidence(condition_code: str, evidence: Dict[str, Any], outcome: str, prior_p: float) -> Optional[Dict[str, Any]]:
    """One labelled example from a stored condition row and a clinician's verdict.

    ``not_applicable`` verdicts carry no information about the weights and are skipped.
    """
    if outcome not in ("confirmed", "ruled_out", "false_alarm") or not evidence:
        return None
    try:
        symptom = float(evidence["symptom_points"])
        objective = float(evidence["objective_points"])
        reliability = float(evidence["r"])
    except (KeyError, TypeError, ValueError):
        return None
    return {
        "condition_code": condition_code,
        "x": features_of(symptom, objective, reliability),
        "y": 1 if outcome == "confirmed" else 0,
        "prior_logit": logit(float(evidence.get("prior_p", prior_p))),
        "model_p": evidence.get("p"),
    }


def fit_condition(examples: Sequence[Dict[str, Any]], *, l2: float = L2) -> Optional[Dict[str, Any]]:
    """Fits one condition if there is enough labelled evidence of both kinds."""
    labels = np.array([e["y"] for e in examples], dtype=int)
    if len(examples) < MIN_ROWS_PER_CONDITION or labels.sum() < MIN_EACH_CLASS or len(labels) - labels.sum() < MIN_EACH_CLASS:
        return None
    x = np.array([e["x"] for e in examples], dtype=float)
    offset = np.array([e["prior_logit"] for e in examples], dtype=float)
    fit = fit_logistic(x, labels, offset=offset, l2=l2, feature_names=FEATURES)
    # Out-of-fold predictions, so the metrics describe unseen patients.
    out_of_fold = cross_val_predict(x, labels, offset=offset, l2=l2, folds=5, seed=0)
    result = fit.to_dict()
    result["metrics"] = evaluate(sigmoid(out_of_fold), labels)
    return result


def recalibrate(examples: Sequence[Dict[str, Any]]) -> Optional[Dict[str, float]]:
    """How far the shipped model's probabilities are from the observed rate (slope below 1: overconfident)."""
    rows = [e for e in examples if e.get("model_p") not in (None, 0.0, 1.0)]
    if len(rows) < MIN_ROWS_PER_CONDITION:
        return None
    p = np.array([float(e["model_p"]) for e in rows])
    y = np.array([e["y"] for e in rows], dtype=int)
    if y.sum() < MIN_EACH_CLASS or len(y) - y.sum() < MIN_EACH_CLASS:
        return None
    lp = logit_of(p).reshape(-1, 1)
    slope = fit_logistic(lp, y, l2=1e-6).weights[0]
    intercept = fit_logistic(np.zeros((len(y), 0)), y, offset=slope * lp[:, 0], l2=1e-6).intercept
    return {"calibration_intercept": float(intercept), "calibration_slope": float(slope), "n": int(len(y))}


def logit_of(p: np.ndarray) -> np.ndarray:
    p = np.clip(np.asarray(p, dtype=float), 1e-6, 1.0 - 1e-6)
    return np.log(p / (1.0 - p))


def fit_evidence_model(examples: Iterable[Dict[str, Any]], *, source: str, l2: float = L2) -> Dict[str, Any]:
    by_condition: Dict[str, List[Dict[str, Any]]] = {}
    for example in examples:
        by_condition.setdefault(example["condition_code"], []).append(example)
    per_condition: Dict[str, Any] = {}
    for code, rows in sorted(by_condition.items()):
        fitted = fit_condition(rows, l2=l2)
        if fitted is None:
            per_condition[code] = {"fitted": False, "n": len(rows), "reason": "not enough labelled outcomes of both kinds"}
            continue
        fitted["fitted"] = True
        fitted["recalibration_of_shipped_model"] = recalibrate(rows)
        per_condition[code] = fitted
    digest = hashlib_sha256(json.dumps({k: {kk: vv for kk, vv in v.items() if kk != "metrics"} for k, v in per_condition.items()}, sort_keys=True, default=str))[:12]
    return {
        "format": "menocare-evidence-fit/1",
        "source": source,
        "fitted_at": datetime.now(timezone.utc).isoformat(),
        "feature_names": list(FEATURES),
        "feature_scale": FEATURE_SCALE,
        "l2": l2,
        "n_examples": sum(len(v) for v in by_condition.values()),
        "per_condition": per_condition,
        "version": digest,
    }


def hashlib_sha256(text: str) -> str:
    import hashlib

    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def fitted_logit(fit_report: Dict[str, Any], condition_code: str, symptom_points: float, objective_points: float, reliability: float) -> Optional[float]:
    """Log-odds under the fitted weights, or ``None`` when this condition has no usable fit."""
    entry = (fit_report or {}).get("per_condition", {}).get(condition_code)
    if not entry or not entry.get("fitted"):
        return None
    weights = entry["weights"]
    values = features_of(symptom_points, objective_points, reliability)
    return float(entry["intercept"] + sum(float(weights[name]) * value for name, value in zip(FEATURES, values)))


def save(fit_report: Dict[str, Any], path: str) -> None:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(fit_report, indent=1, sort_keys=True) + "\n")


def load(path: Optional[str]) -> Optional[Dict[str, Any]]:
    if not path:
        return None
    target = Path(path)
    if not target.exists():
        return None
    report = json.loads(target.read_text())
    return report if report.get("format") == "menocare-evidence-fit/1" else None
