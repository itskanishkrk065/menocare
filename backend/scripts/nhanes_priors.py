"""Measures the priors of the test-defined conditions in NHANES (real, public, cross-sectional).

    .venv/bin/python backend/scripts/nhanes_priors.py [--out docs/experiments/nhanes-priors.json]

Downloads the needed NHANES files into .data_cache/nhanes on first use (about 60 MB).
The numbers it prints are what the priors in backend/app/clinical/evidence_table.py cite.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from backend.app.realdata.nhanes import build_report, format_report

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", default=None, help="write the full report as JSON to this path")
    args = parser.parse_args()
    report = build_report()
    print(format_report(report))
    if args.out:
        Path(args.out).write_text(json.dumps(report, indent=1, sort_keys=True) + "\n")
        print(f"\nFull report written to {args.out}")
