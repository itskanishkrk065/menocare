"""Fits the evidence model's weights from clinicians' stored verdicts.

    .venv/bin/python backend/scripts/fit_evidence_model.py --out docs/models/evidence-fit.json

Each verdict (confirmed / ruled out / false alarm) is paired with what the model said at the
time, as stored in ``alert_feedback``. Conditions with too few verdicts of both kinds are
reported as not fitted and keep the shipped weights. The result is a weights file the unified
engine reports alongside the shipped probabilities (setting ``UNIFIED_EVIDENCE_FIT``); it
never replaces them on its own.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from sqlalchemy import select

from backend.app.clinical import evidence_fit
from backend.app.core.database import async_session_maker
from backend.app.clinical.evidence_table import CONDITION_SPECS
from backend.app.models import AlertFeedback


async def collect() -> list:
    examples = []
    async with async_session_maker() as session:
        rows = (await session.execute(select(AlertFeedback))).scalars().all()
        for row in rows:
            prior = CONDITION_SPECS.get(str(row.condition_code), {}).get("prior_p", 0.1)
            example = evidence_fit.example_from_evidence(str(row.condition_code), dict(row.evidence or {}), str(row.outcome), float(prior))
            if example is not None:
                examples.append(example)
    return examples


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", required=True, help="where to write the weights file")
    args = parser.parse_args()
    examples = asyncio.run(collect())
    report = evidence_fit.fit_evidence_model(examples, source="alert_feedback")
    evidence_fit.save(report, args.out)
    print(f"{len(examples)} labelled verdicts -> {args.out} (version {report['version']})")
    for code, entry in sorted(report["per_condition"].items()):
        if entry.get("fitted"):
            metrics = entry["metrics"]
            print(f"  {code:28s} fitted on {entry['n']:4d} verdicts  AUROC {metrics['auroc']:.2f}  Brier {metrics['brier']:.3f}  cal. slope {metrics['calibration_slope']:.2f}")
        else:
            print(f"  {code:28s} not fitted: {entry.get('reason')} ({entry.get('n')} verdicts)")
    if not any(entry.get("fitted") for entry in report["per_condition"].values()):
        print("No condition has enough verdicts of both kinds yet; the file records that and changes nothing.")
