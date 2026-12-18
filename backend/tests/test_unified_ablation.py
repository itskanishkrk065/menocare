"""The ablation harness must stay runnable: every variant must remain computable.

This is a smoke test of the experiment, not a check of its numbers (they depend on the
synthetic population and are far too small to mean anything at this size).
"""

from __future__ import annotations

import importlib.util
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "unified_ablation.py"


def _load():
    spec = importlib.util.spec_from_file_location("unified_ablation", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.mark.parametrize("logger", ["daily", "sporadic", "flare_only", "batch"])
def test_every_variant_is_computable_for_every_logger_type(logger):
    module = _load()
    bundle, truth = module.simulate_patient(module.random.Random(3), logger, "ablation-1")
    variants, rule_evaluations, r = module.evaluate_variants(bundle)
    assert set(variants) == {"unified", "no_reliability", "no_gate", "no_lab_rule_out", "legacy"}
    assert len(variants["unified"]) == 15 and len(variants["no_gate"]) == 15
    assert set(truth) == set(module.CONDITIONS)
    if logger == "batch":
        assert r < 1.0, "late-typed history is discounted, but the gate still opens"


def test_harness_runs_end_to_end():
    module = _load()
    report = module.run(n=30, seed=1, quiet=True)
    assert set(report["variants"]) == set(module.VARIANTS)
    assert set(report["by_logger"]) == set(module.LOGGERS)
    for metrics in report["variants"].values():
        assert {"call_rate", "sensitivity", "false_positive_rate", "auroc"} <= set(metrics)
