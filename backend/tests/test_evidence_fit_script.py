"""The script that fits the weights from stored verdicts must run, even with nothing to learn from."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

from backend.app.core.database import Base, engine

REPO = Path(__file__).resolve().parents[2]
SCRIPT = REPO / "backend" / "scripts" / "fit_evidence_model.py"


@pytest.mark.asyncio
async def test_fit_script_runs_and_writes_a_valid_file_with_no_verdicts(tmp_path):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    out = tmp_path / "weights" / "evidence-fit.json"
    result = subprocess.run(
        [sys.executable, str(SCRIPT), "--out", str(out)],
        cwd=str(REPO), capture_output=True, text=True, timeout=120,
    )
    assert result.returncode == 0, result.stderr[-1500:]
    saved = json.loads(out.read_text())
    assert saved["format"] == "menocare-evidence-fit/1" and saved["source"] == "alert_feedback"
    assert saved["n_examples"] == 0 and saved["per_condition"] == {}
    assert "changes nothing" in result.stdout
