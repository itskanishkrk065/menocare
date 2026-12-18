"""A small, dependency-free learner for the evidence model, and the metrics to report it honestly.

    logit P(y = 1 | x) = offset + b + w . x

The offset is what makes this "the evidence model with fitted weights" rather than a generic
classifier: it carries the log prior, so the weights only have to learn how far each unit of
evidence should move the odds. L2 regularisation shrinks them towards "no effect", which keeps
small samples honest.

The metrics are the ones a clinical prediction model is expected to report (TRIPOD+AI):
discrimination (AUROC, AUPRC), overall accuracy (Brier), calibration (intercept, slope,
expected calibration error) and clinical usefulness (decision-curve net benefit).

Nothing here is random except the cross-validation split, which is seeded.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np


def sigmoid(x):
    x = np.asarray(x, dtype=float)
    out = np.empty_like(x)
    positive = x >= 0
    out[positive] = 1.0 / (1.0 + np.exp(-x[positive]))
    e = np.exp(x[~positive])
    out[~positive] = e / (1.0 + e)
    return out


def logit(p: float) -> float:
    p = min(1.0 - 1e-12, max(1e-12, float(p)))
    return math.log(p / (1.0 - p))


@dataclass(frozen=True)
class LogisticFit:
    intercept: float
    weights: Tuple[float, ...]
    l2: float
    n: int
    positives: int
    iterations: int
    converged: bool
    feature_names: Tuple[str, ...] = ()

    def to_dict(self) -> Dict[str, object]:
        return {
            "intercept": round(self.intercept, 6),
            "weights": {name: round(w, 6) for name, w in zip(self.feature_names or (f"x{i}" for i in range(len(self.weights))), self.weights)},
            "l2": self.l2, "n": self.n, "positives": self.positives,
            "iterations": self.iterations, "converged": self.converged,
        }

    def decision(self, x: Sequence[Sequence[float]], offset: Optional[Sequence[float]] = None) -> np.ndarray:
        matrix = np.atleast_2d(np.asarray(x, dtype=float))
        values = self.intercept + matrix @ np.asarray(self.weights, dtype=float)
        if offset is not None:
            values = values + np.asarray(offset, dtype=float)
        return values


def fit_logistic(
    x: Sequence[Sequence[float]],
    y: Sequence[int],
    *,
    offset: Optional[Sequence[float]] = None,
    l2: float = 1e-2,
    iterations: int = 50,
    feature_names: Sequence[str] = (),
    tolerance: float = 1e-8,
) -> LogisticFit:
    """L2-regularised logistic regression by Newton's method (second-order, so few iterations).

    ``offset`` is added to the linear predictor with a fixed coefficient of one. The intercept
    is not penalised, so a constant offset is simply absorbed by it when the data say so.
    """
    matrix = np.asarray(x, dtype=float)
    if matrix.ndim == 1:
        matrix = matrix.reshape(-1, 1)
    labels_raw = np.asarray(y, dtype=float)
    if matrix.size == 0:
        matrix = matrix.reshape(len(labels_raw), 0)
    if matrix.size == 0:
        matrix = matrix.reshape(len(labels_raw), 0)
    labels = np.asarray(y, dtype=float)
    n, k = matrix.shape
    if n == 0:
        return LogisticFit(0.0, (0.0,) * k, l2, 0, 0, 0, True, tuple(feature_names))
    # A feature that never varies duplicates the intercept and makes the problem ill-conditioned
    # (Newton's method can then run away), so such columns are left out and get a weight of zero.
    spread = matrix.std(axis=0) if k else np.zeros(0)
    keep = [index for index in range(k) if spread[index] > 1e-12]
    reduced = matrix[:, keep]
    prior = np.zeros(n) if offset is None else np.asarray(offset, dtype=float)
    design = np.hstack([np.ones((n, 1)), reduced])
    ridge = l2 * np.eye(len(keep) + 1)
    ridge[0, 0] = 0.0

    def loss(w: np.ndarray) -> float:
        z = design @ w + prior
        return float(np.sum(np.logaddexp(0.0, z) - labels * z) + 0.5 * w @ ridge @ w)

    weights = np.zeros(len(keep) + 1)
    current = loss(weights)
    converged = False
    used = 0
    for used in range(1, iterations + 1):
        p = sigmoid(design @ weights + prior)
        gradient = design.T @ (p - labels) + ridge @ weights
        curvature = np.clip(p * (1.0 - p), 1e-6, None)
        hessian = (design * curvature[:, None]).T @ design + ridge
        step = np.linalg.solve(hessian, gradient)
        # Take the full Newton step only if it lowers the loss; otherwise shorten it.
        scale = 1.0
        while scale > 1e-6:
            candidate = weights - scale * step
            candidate_loss = loss(candidate)
            if candidate_loss <= current + 1e-12:
                break
            scale *= 0.5
        moved = float(np.max(np.abs(scale * step))) if len(step) > 1 else 0.0
        weights, current = candidate, candidate_loss
        if moved < tolerance:
            converged = True
            break
    full = np.zeros(k)
    if keep:
        full[np.array(keep)] = weights[1:]
    return LogisticFit(
        intercept=float(weights[0]), weights=tuple(float(w) for w in full), l2=l2, n=int(n),
        positives=int(labels.sum()), iterations=used, converged=converged, feature_names=tuple(feature_names),
    )


def cross_val_predict(
    x: Sequence[Sequence[float]],
    y: Sequence[int],
    *,
    offset: Optional[Sequence[float]] = None,
    l2: float = 1e-2,
    folds: int = 5,
    seed: int = 0,
) -> np.ndarray:
    """Out-of-fold linear predictors (stratified by a shuffled index; every row predicted once)."""
    matrix = np.asarray(x, dtype=float)
    labels = np.asarray(y, dtype=int)
    n = len(labels)
    folds = max(2, min(folds, n))
    order = np.random.RandomState(seed).permutation(n)
    out = np.zeros(n)
    for index in range(folds):
        test = sorted(order[index::folds])
        train = np.setdiff1d(order, test)
        fit = fit_logistic(matrix[train], labels[train], offset=None if offset is None else np.asarray(offset)[train], l2=l2)
        out[test] = fit.decision(matrix[test], None if offset is None else np.asarray(offset)[test])
    return out


# ---------------------------------------------------------------------------------------------
# Metrics
# ---------------------------------------------------------------------------------------------

def _ranks(values: np.ndarray) -> np.ndarray:
    order = np.argsort(values, kind="mergesort")
    sorted_values = values[order]
    ranks = np.empty(len(values), dtype=float)
    start = 0
    while start < len(values):
        end = start
        while end + 1 < len(values) and sorted_values[end + 1] == sorted_values[start]:
            end += 1
        ranks[order[start:end + 1]] = 0.5 * (start + end) + 1.0
        start = end + 1
    return ranks


def auroc(scores: Sequence[float], labels: Sequence[int]) -> float:
    values = np.asarray(scores, dtype=float)
    y = np.asarray(labels, dtype=float)
    positives = y.sum()
    negatives = len(y) - positives
    if positives == 0 or negatives == 0:
        return float("nan")
    return float((_ranks(values)[y == 1].sum() - positives * (positives + 1) / 2.0) / (positives * negatives))


def auprc(scores: Sequence[float], labels: Sequence[int]) -> float:
    """Area under the precision-recall curve (step-wise, by descending score)."""
    values = np.asarray(scores, dtype=float)
    y = np.asarray(labels, dtype=float)
    total = y.sum()
    if total == 0:
        return float("nan")
    order = np.argsort(-values, kind="mergesort")
    tp = np.cumsum(y[order])
    fp = np.cumsum(1.0 - y[order])
    precision = tp / np.maximum(tp + fp, 1e-12)
    recall = tp / total
    return float(np.sum(np.diff(np.concatenate([[0.0], recall])) * precision))


def brier(p: Sequence[float], labels: Sequence[int]) -> float:
    return float(np.mean((np.asarray(p, dtype=float) - np.asarray(labels, dtype=float)) ** 2))


def ece(p: Sequence[float], labels: Sequence[int], bins: int = 10) -> float:
    """Expected calibration error: the weighted gap between predicted and observed rates."""
    values = np.asarray(p, dtype=float)
    y = np.asarray(labels, dtype=float)
    edges = np.linspace(0.0, 1.0, bins + 1)
    which = np.clip(np.digitize(values, edges[1:-1]), 0, bins - 1)
    total = 0.0
    for index in range(bins):
        mask = which == index
        if mask.any():
            total += mask.mean() * abs(y[mask].mean() - values[mask].mean())
    return float(total)


def calibration(p: Sequence[float], labels: Sequence[int]) -> Dict[str, float]:
    """Calibration intercept and slope: regress the outcome on logit(p) with a slope-free intercept.

    A calibrated model has intercept 0 and slope 1. A slope below 1 means the predictions
    are too extreme (overconfident).
    """
    values = np.asarray(p, dtype=float)
    y = np.asarray(labels, dtype=float)
    if y.sum() < 10 or len(y) - y.sum() < 10:
        return {"intercept": float("nan"), "slope": float("nan")}
    lp = np.log(values / (1.0 - values)).reshape(-1, 1)
    slope = fit_logistic(lp, y, l2=1e-6).weights[0]
    offset = slope * lp[:, 0]
    intercept = fit_logistic(np.zeros((len(y), 0)), y, offset=offset, l2=1e-6).intercept
    return {"intercept": float(intercept), "slope": float(slope)}


def net_benefit(p: Sequence[float], labels: Sequence[int], thresholds: Sequence[float]) -> List[Dict[str, float]]:
    """Decision curve: net benefit of acting on the model, against treating all or none."""
    values = np.asarray(p, dtype=float)
    y = np.asarray(labels, dtype=float)
    n = max(len(y), 1)
    curve = []
    for threshold in thresholds:
        odds = threshold / (1.0 - threshold)
        called = values >= threshold
        model = (y[called].sum() - (~y[called].astype(bool)).sum() * odds) / n
        everyone = (y.sum() - (n - y.sum()) * odds) / n
        curve.append({
            "threshold": float(threshold),
            "model": float(model),
            "treat_all": float(everyone),
            "treat_none": 0.0,
        })
    return curve


def evaluate(p: Sequence[float], labels: Sequence[int], *, thresholds: Optional[Sequence[float]] = None) -> Dict[str, object]:
    values = np.asarray(p, dtype=float)
    y = np.asarray(labels, dtype=int)
    scores = np.log(values / (1.0 - values))
    return {
        "n": int(len(y)),
        "positives": int(y.sum()),
        "auroc": auroc(scores, y),
        "auprc": auprc(scores, y),
        "brier": brier(values, y),
        "ece": ece(values, y),
        "calibration_intercept": calibration(values, y)["intercept"],
        "calibration_slope": calibration(values, y)["slope"],
        "net_benefit": net_benefit(values, y, thresholds or (0.05, 0.10, 0.20, 0.30, 0.50)),
    }


def wilson_interval(successes: int, trials: int, z: float = 1.96) -> Tuple[float, float]:
    """Wilson score interval for a proportion (unweighted)."""
    if trials == 0:
        return (float("nan"), float("nan"))
    share = successes / trials
    denominator = 1.0 + z * z / trials
    centre = share + z * z / (2 * trials)
    margin = z * math.sqrt(share * (1.0 - share) / trials + z * z / (4.0 * trials * trials))
    return (max(0.0, (centre - margin) / denominator), min(1.0, (centre + margin) / denominator))


def decision_curve_max_gap(curve: List[Dict[str, float]]) -> Optional[float]:
    """Largest gap by which the model's net benefit falls below "treat everyone" (negative is fine)."""
    gaps = [row["model"] - row["treat_all"] for row in curve if row["treat_all"] > 0.0]
    return float(min(gaps)) if gaps else None
