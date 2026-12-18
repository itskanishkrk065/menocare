"""App-wide switches for the unified engine, saved in a small JSON file.

The developer console writes them; the engine, the API and the website read them. They are the
one place that decides whether the engine is part of the application at all:

* ``engine`` off: every endpoint the engine added answers "not found", the website shows none of
  its panels, no snapshot is written and triage is exactly the legacy triage. The application
  behaves as it did before the engine existed.
* ``engine`` on: the component switches below it decide how data is processed and what appears.

The file is ``.data_cache/engine_switches.json`` (or ``MENOCARE_SWITCHES_FILE``). Until a switch
is set in the file it takes its value from the environment settings, so deployment
configuration keeps working. Nothing here is clinical logic: every switch only turns a part of
the engine on or off; the part itself is unchanged.
"""

from __future__ import annotations

import json
import os
import threading
from pathlib import Path
from typing import Any, Dict

from backend.app.core.config import settings

TRIAGE_MODES = ("off", "shadow", "on")

# switch -> what it is. Order is the order shown in the console.
BOOL_SWITCHES: Dict[str, str] = {
    "engine": "The unified engine as a whole",
    "panel_patient_note": "Patient panel: where you stand",
    "panel_patient_outlook": "Patient panel: week ahead",
    "panel_doctor_evidence": "Doctor panel: clinical evidence",
    "gate": "30-day screening gate",
    "factor_flare_only": "Reliability factor: flare-only logging",
    "factor_backfill": "Reliability factor: late-typed days",
    "factor_straight_lining": "Reliability factor: identical answers",
    "lab_rule_out": "Lab rule-out",
    "lab_facts_while_paused": "Lab facts while screening is paused",
    "period_priors": "Period-status priors",
    "stage_estimation": "Stage from records",
    "forecast": "Week-ahead forecast",
    "question_ranking": "Question ranking by information gain",
    "feedback_summary": "Clinician feedback summary in the state",
    "fitted_weights_enabled": "Fitted weights (reported alongside)",
    "reconciliation": "Write lab rule-outs to alerts (triage mode on only)",
}
OFF_BY_DEFAULT = frozenset({"question_ranking"})
ENV_BACKED: Dict[str, Any] = {
    "triage_mode": "UNIFIED_TRIAGE_MODE",
    "question_ranking": "INFORMATION_GAIN_QUESTIONING",
    "fitted_weights": "UNIFIED_EVIDENCE_FIT",
}

PRESETS = {
    "original_website": "Original website: the engine is off entirely",
    "website_only": "Show on the website, keep triage untouched (shadow)",
    "everything_on": "Everything on, including triage decided by the unified view",
    "defaults": "Defaults: engine on, website panels on, triage in shadow, question ranking off",
}

_lock = threading.Lock()
_cache: Dict[str, Any] = {"path": None, "mtime": None, "data": None}


def switches_file() -> Path:
    custom = os.getenv("MENOCARE_SWITCHES_FILE", "").strip()
    if custom:
        return Path(custom)
    return Path(__file__).resolve().parents[3] / ".data_cache" / "engine_switches.json"


def forget() -> None:
    """Drops the cached file contents (tests, or after moving the file)."""
    with _lock:
        _cache.update(path=None, mtime=None, data=None)


def _environment_default(key: str) -> Any:
    setting = ENV_BACKED[key]
    value = getattr(settings, setting, None)
    if key == "triage_mode":
        mode = str(value or "shadow").strip().lower()
        return mode if mode in TRIAGE_MODES else "shadow"
    if key == "question_ranking":
        return bool(value)
    return str(value or "")


def defaults() -> Dict[str, Any]:
    values: Dict[str, Any] = {key: key not in OFF_BY_DEFAULT for key in BOOL_SWITCHES}
    values.update({key: _environment_default(key) for key in ENV_BACKED})
    return values


def _validate(values: Dict[str, Any]) -> Dict[str, Any]:
    clean: Dict[str, Any] = {}
    for key, value in values.items():
        if key in BOOL_SWITCHES:
            clean[key] = bool(value)
        elif key == "triage_mode":
            mode = str(value or "").strip().lower()
            if mode not in TRIAGE_MODES:
                raise ValueError(f"triage_mode must be one of {list(TRIAGE_MODES)}")
            clean[key] = mode
        elif key == "fitted_weights":
            clean[key] = str(value or "").strip()
        else:
            raise ValueError(f"Unknown switch '{key}'")
    return clean


def _stored() -> Dict[str, Any]:
    path = switches_file()
    try:
        mtime = path.stat().st_mtime
    except OSError:
        return {}
    if _cache["path"] == str(path) and _cache["mtime"] == mtime and _cache["data"] is not None:
        return dict(_cache["data"])
    try:
        data = _validate(json.loads(path.read_text()) or {})
    except (ValueError, OSError):
        data = {}
    with _lock:
        _cache.update(path=str(path), mtime=mtime, data=dict(data))
    return dict(data)


def current() -> Dict[str, Any]:
    """Every switch with its effective value: file over environment over default."""
    merged = defaults()
    merged.update(_stored())
    return merged


def engine_on() -> bool:
    try:
        return bool(current()["engine"])
    except Exception:  # noqa: BLE001 - a damaged switch file must not take the application down
        return False


def triage_mode() -> str:
    return current()["triage_mode"] if engine_on() else "off"


def update(changes: Dict[str, Any]) -> Dict[str, Any]:
    """Validates, saves and returns every switch. Raises ValueError for an unknown or invalid one."""
    clean = _validate(changes or {})
    with _lock:
        merged = dict(_stored())
        merged.update(clean)
        path = switches_file()
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(path.suffix + ".tmp")
        temporary.write_text(json.dumps(merged, indent=1, sort_keys=True) + "\n")
        os.replace(temporary, path)
        _cache.update(path=None, mtime=None, data=None)
    return current()


def reset() -> Dict[str, Any]:
    with _lock:
        path = switches_file()
        try:
            path.unlink()
        except OSError:
            pass
        _cache.update(path=None, mtime=None, data=None)
    return current()


def apply_preset(name: str) -> Dict[str, Any]:
    if name == "defaults":
        return reset()
    if name == "original_website":
        return update({"engine": False})
    if name == "website_only":
        return update({
            "engine": True, "panel_patient_note": True, "panel_patient_outlook": True, "panel_doctor_evidence": True,
            "triage_mode": "shadow", "question_ranking": False,
        })
    if name == "everything_on":
        return update({
            "engine": True, "panel_patient_note": True, "panel_patient_outlook": True, "panel_doctor_evidence": True,
            "triage_mode": "on", "question_ranking": True, "reconciliation": True, "gate": True,
            "factor_flare_only": True, "factor_backfill": True, "factor_straight_lining": True, "lab_rule_out": True,
            "lab_facts_while_paused": True, "period_priors": True, "stage_estimation": True, "forecast": True,
            "feedback_summary": True, "fitted_weights_enabled": True,
        })
    raise ValueError(f"Unknown preset '{name}'. Choose one of {sorted(PRESETS)}.")


def option_values() -> Dict[str, Any]:
    """The switches in the shape the engine takes (``UnifiedClinicalEngine.evaluate_patient``)."""
    switches = current()
    disabled = tuple(
        name for name, key in (("flare_only", "factor_flare_only"), ("backfill", "factor_backfill"),
                               ("straight_lining", "factor_straight_lining")) if not switches[key]
    )
    return {
        "enforce_gate": bool(switches["gate"]),
        "lab_rule_out": bool(switches["lab_rule_out"]),
        "lab_facts_while_paused": bool(switches["lab_facts_while_paused"]),
        "period_priors": bool(switches["period_priors"]),
        "stage_estimation": bool(switches["stage_estimation"]),
        "feedback_summary": bool(switches["feedback_summary"]),
        "fitted_weights": bool(switches["fitted_weights_enabled"]),
        "disabled_factors": disabled,
    }


def website() -> Dict[str, Any]:
    """What the website shows right now, for the console and for the website itself."""
    switches = current()
    on = bool(switches["engine"])
    panels = {
        "patient_note": on and bool(switches["panel_patient_note"]),
        "patient_outlook": on and bool(switches["panel_patient_outlook"]) and bool(switches["forecast"]),
        "doctor_evidence": on and bool(switches["panel_doctor_evidence"]),
    }
    return {
        "engine": on,
        "panels": panels,
        "forecast": on and bool(switches["forecast"]),
        "stage": on and bool(switches["stage_estimation"]),
        "triage_mode": triage_mode(),
        "question_ranking": on and bool(switches["question_ranking"]),
    }
