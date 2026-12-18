"""Synthetic patients for the developer console, the tests and the experiments.

Two kinds live here, and both are deliberately simple:

* ``scenarios``: twelve hand-built patients, each showing one behaviour (day-one red flag,
  flare-only logging, a batch of late-typed days, and so on). The golden tests sign them.
* ``simulate_patient``: a small generative model with known truth and four logger types
  (daily, sporadic, flare-only, batch). The ablation harness measures the model on it.

They are rules written by the same team that wrote the engine. They show how the engine
behaves; they are not evidence about real patients.
"""

from __future__ import annotations

import random
from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Dict, List, Optional

from backend.app.analytics.patient_bundle import PatientObservationBundle, build_patient_bundle
from backend.app.clinical.evidence_table import CONDITION_SPECS

CORE = ("VM_HF", "VM_NS", "SL_SQ", "PS_MD", "PS_AX", "PH_FT")
TODAY = date(2026, 12, 20)
FIXTURE_DIR = "fixtures/unified_cases"

_ROTATING = (
    "ROT_THY_CHL", "ROT_URO_DRY", "ROT_URO_PAIN", "ROT_URO_URG",
    "ROT_CAR_PAL", "ROT_GAS_BLT", "ROT_PS_IRR", "ROT_MET_APP",
)
_NOTES = (
    None, None, None,
    "Slept okay.",
    "No hot flashes today.",
    "Chest pain last night.",
    "Feeling constantly chilled and sluggish.",
    "My leg is not swollen.",
    "Snoring and gasping at night.",
    "Painful intimacy and vaginal dryness.",
    "Persistent pelvic pressure and bloating.",
)


def day_records(
    day: date,
    values: Any = 1,
    *,
    notes: Optional[str] = None,
    extra: Optional[Dict[str, Any]] = None,
    completed_at: Optional[datetime] = None,
) -> List[Dict[str, Any]]:
    """Six complete core answers for one calendar day (latest submission wins semantics apply)."""
    values = {c: values for c in CORE} if isinstance(values, int) else dict(values)
    rows: List[Dict[str, Any]] = []
    for idx, code in enumerate(CORE):
        row: Dict[str, Any] = {"date": day.isoformat(), "question_code": code, "intensity": values.get(code, 1)}
        if idx == 0 and notes:
            row["notes"] = notes
        if completed_at is not None:
            row["completed_at"] = completed_at
            row["assessment_id"] = f"assessment-{day.isoformat()}"
        rows.append(row)
    for code, val in (extra or {}).items():
        row = {"date": day.isoformat(), "question_code": code, "intensity": val}
        if completed_at is not None:
            row["completed_at"] = completed_at
            row["assessment_id"] = f"assessment-{day.isoformat()}"
        rows.append(row)
    return rows


def history(
    n: int,
    *,
    end: date = TODAY,
    value: Any = 1,
    skip: Optional[Callable[[int, date], bool]] = None,
    extra: Optional[Callable[[int, date], Optional[Dict[str, Any]]]] = None,
    notes: Optional[Callable[[int, date], Optional[str]]] = None,
    completed_at: Optional[Callable[[int, date], Optional[datetime]]] = None,
) -> List[Dict[str, Any]]:
    """Records for the last ``n`` calendar days ending at ``end``; offset 0 is ``end``."""
    rows: List[Dict[str, Any]] = []
    for offset in range(n - 1, -1, -1):
        day = end - timedelta(days=offset)
        if skip and skip(offset, day):
            continue
        rows.extend(
            day_records(
                day,
                value(offset, day) if callable(value) else value,
                notes=notes(offset, day) if notes else None,
                extra=extra(offset, day) if extra else None,
                completed_at=completed_at(offset, day) if completed_at else None,
            )
        )
    return rows


def make_bundle(records: List[Dict[str, Any]], **overrides: Any) -> PatientObservationBundle:
    base = dict(
        patient_id="pat-1",
        as_of=TODAY,
        patient_age=48,
        straw_stage="late_transition",
        daily_records=records,
        amenorrhea_days=0,
    )
    base.update(overrides)
    return build_patient_bundle(**base)


def _tsh_labs(**values: float) -> Dict[str, List[Dict[str, Any]]]:
    return {
        "lab_observations": [
            {
                "analyte_name": name,
                "numeric_value": value,
                "unit": "uIU/mL" if name == "TSH" else "ng/dL",
                "report_date": (TODAY - timedelta(days=10)).isoformat(),
            }
            for name, value in values.items()
        ]
    }


def _thyroid_symptoms(offset: int, day: date) -> Dict[str, int]:
    # Hot flashes vary from day to day so the answers are not an identical daily pattern.
    return {"VM_HF": 1 + (offset % 2), "VM_NS": 1, "SL_SQ": 1, "PS_MD": 1, "PS_AX": 1, "PH_FT": 3}


def _thyroid_extra(offset: int, day: date) -> Dict[str, int]:
    return {"ROT_THY_CHL": 2}


# ---------------------------------------------------------------------------------------------
# Scenarios. Each returns (bundle, open_alerts, one-line clinical description).
# ---------------------------------------------------------------------------------------------

def scenario_day_one_chest_pain():
    records = day_records(TODAY, 1, notes="Sudden crushing chest pain tonight.")
    return make_bundle(records), None, "First ever check-in reports crushing chest pain: Tier A from day 1."


def scenario_healthy_daily():
    return make_bundle(history(45)), None, "45 calm daily check-ins, no labs: nothing to flag."


def scenario_hypothyroid_no_lab():
    records = history(50, value=_thyroid_symptoms, extra=_thyroid_extra)
    return make_bundle(records), None, "Persistent severe fatigue with cold intolerance and no thyroid lab on file."


def scenario_hypothyroid_normal_tsh():
    records = history(50, value=_thyroid_symptoms, extra=_thyroid_extra)
    alerts = [
        {"id": "alert-thyroid", "trigger_type": "disease_pattern", "condition_code": "THYROID_HYPO", "confidence_score": 70.0},
        {"id": "alert-psych", "trigger_type": "red_flag", "condition_code": "RED_PSYCH", "confidence_score": 95.0},
    ]
    return make_bundle(records, **_tsh_labs(TSH=2.0)), alerts, "Same symptoms, fresh normal TSH: ruled out; the open thyroid alert is stale, the red flag is not."


def scenario_hypothyroid_high_tsh():
    records = history(50, value=_thyroid_symptoms, extra=_thyroid_extra)
    return make_bundle(records, **_tsh_labs(TSH=7.2, **{"Free T4": 0.65})), None, "Same symptoms with TSH 7.2 and low Free T4: confirmed by test."


def scenario_pmb_recent():
    records = history(10)
    bleeding = [{"record_date": (TODAY - timedelta(days=5)).isoformat(), "status": "spotting", "duration_days": 1, "has_clots": False}]
    bundle = make_bundle(
        records, patient_age=55, straw_stage="early_postmenopause", amenorrhea_days=540,
        bleeding_records=bleeding, surgical_history={"amenorrhea_days": 540},
    )
    return bundle, None, "Postmenopausal spotting five days ago: Tier A bleeding flag, both legacy windows agree."


def scenario_pmb_45_days_ago():
    records = history(10)
    bleeding = [{"record_date": (TODAY - timedelta(days=45)).isoformat(), "status": "spotting", "duration_days": 1, "has_clots": False}]
    bundle = make_bundle(
        records, patient_age=55, straw_stage="early_postmenopause", amenorrhea_days=540,
        bleeding_records=bleeding, surgical_history={"amenorrhea_days": 540},
    )
    return bundle, None, "Postmenopausal spotting 45 days ago: only the 90-day legacy window raises it."


def scenario_flare_only_logger():
    """Thirty calm daily weeks, then two months of logging only bad days plus short low stretches."""
    def skip(offset: int, day: date) -> bool:
        if offset >= 66:
            return False
        return not (offset % 11 == 0 or 4 <= offset % 11 <= 7)

    def value(offset: int, day: date) -> int:
        return 3 if offset < 66 and offset % 11 == 0 else 1

    return make_bundle(history(96, value=value, skip=skip)), None, "Flare-only logging: isolated bad days far worse than logged calm stretches."


def scenario_straight_liner():
    return make_bundle(history(45, value=2)), None, "Forty-five identical non-zero answer patterns in a row."


def scenario_backfilled():
    """Forty-five logged days, ten of them typed in four to thirteen days after the fact."""
    typed = datetime(2026, 12, 16, 9, 0, tzinfo=timezone.utc)

    def completed_at(offset: int, day: date) -> Optional[datetime]:
        return typed if 8 <= offset <= 17 else None

    # Answers vary from day to day so that straight-lining does not mix into this scenario.
    return make_bundle(history(45, value=lambda o, d: 1 + (o % 2), completed_at=completed_at)), None, "Ten of forty-five days backfilled: gate still open, evidence discounted."


def scenario_day_29():
    return make_bundle(history(29)), None, "Twenty-nine qualifying days: one short of the gate."


def scenario_day_30():
    return make_bundle(history(30)), None, "Thirty qualifying days: the gate opens."


SCENARIOS = {
    "day_one_chest_pain": scenario_day_one_chest_pain,
    "healthy_daily": scenario_healthy_daily,
    "hypothyroid_no_lab": scenario_hypothyroid_no_lab,
    "hypothyroid_normal_tsh": scenario_hypothyroid_normal_tsh,
    "hypothyroid_high_tsh": scenario_hypothyroid_high_tsh,
    "pmb_recent": scenario_pmb_recent,
    "pmb_45_days_ago": scenario_pmb_45_days_ago,
    "flare_only_logger": scenario_flare_only_logger,
    "straight_liner": scenario_straight_liner,
    "backfilled": scenario_backfilled,
    "day_29": scenario_day_29,
    "day_30": scenario_day_30,
}


# ---------------------------------------------------------------------------------------------
# Random patients (seeded), for property and parity tests.
# ---------------------------------------------------------------------------------------------

def random_bundle(rng: random.Random, patient_id: str = "random") -> PatientObservationBundle:
    n = rng.randint(1, 120)
    adherence = rng.choice([1.0, 0.9, 0.7, 0.5, 0.3])
    base = rng.choice([0, 1, 2])
    worsening = rng.random() < 0.3

    def value(offset: int, day: date) -> Dict[str, int]:
        lift = 1 if worsening and offset < 10 else 0
        return {c: max(0, min(4, base + lift + rng.randint(-1, 1))) for c in CORE}

    def skip(offset: int, day: date) -> bool:
        return rng.random() > adherence

    def extra(offset: int, day: date) -> Optional[Dict[str, int]]:
        code = rng.choice(_ROTATING)
        return {code: rng.randint(0, 4)} if rng.random() < 0.6 else None

    def notes(offset: int, day: date) -> Optional[str]:
        return rng.choice(_NOTES)

    stage = rng.choice(["reproductive_late", "early_transition", "late_transition", "early_postmenopause", "induced_or_surgical"])
    age = rng.choice([33, 38, 45, 48, 55, 62])

    bleeding: List[Dict[str, Any]] = []
    cycle = rng.randint(24, 42)
    period = rng.randint(2, 6)
    for offset in range(n - 1, -1, -1):
        day = TODAY - timedelta(days=offset)
        in_period = (n - 1 - offset) % cycle < period
        status = rng.choice(["light", "normal", "normal", "heavy"]) if in_period else (
            "spotting" if rng.random() < 0.05 else "none"
        )
        bleeding.append({
            "record_date": day.isoformat(),
            "status": status,
            "duration_days": period if in_period else 0,
            "has_clots": in_period and rng.random() < 0.3,
            "basal_body_temp": round(36.4 + rng.random() * 0.5, 1),
            "pelvic_pain_intensity": rng.randint(1, 3) if in_period else 0,
        })

    labs: Dict[str, List[Dict[str, Any]]] = {}
    if rng.random() < 0.7:
        pool = {"TSH": (0.3, 8.0), "Hemoglobin": (8.5, 15.0), "Ferritin": (10.0, 120.0), "HbA1c": (4.8, 7.5),
                "Fasting Glucose": (80.0, 140.0), "FSH": (3.0, 60.0), "LH": (2.0, 20.0)}
        chosen = [name for name in pool if rng.random() < 0.6]
        labs["lab_observations"] = [
            {
                "analyte_name": name,
                "numeric_value": round(rng.uniform(*pool[name]), 1),
                "unit": "",
                "report_date": (TODAY - timedelta(days=rng.randint(0, 400))).isoformat(),
            }
            for name in chosen
        ]

    surgical: Dict[str, Any] = {}
    if rng.random() < 0.25:
        surgical["hysterectomy"] = True
    if rng.random() < 0.2:
        surgical["amenorrhea_days"] = rng.randint(30, 600)

    medications: List[Dict[str, Any]] = []
    if rng.random() < 0.25:
        medications.append({"name": rng.choice(["Estradiol 1 mg", "Kliovance", "Sertraline 50 mg", "Levothyroxine 75 mcg"]),
                            "is_active": True, "created_at": (TODAY - timedelta(days=rng.randint(1, 200))).isoformat()})

    return make_bundle(
        history(n, value=value, skip=skip, extra=extra, notes=notes),
        patient_id=patient_id,
        patient_age=age,
        straw_stage=stage,
        bleeding_records=bleeding,
        surgical_history=surgical,
        active_medications=medications,
        amenorrhea_days=int(surgical.get("amenorrhea_days", 0)),
        **labs,
    )


# ---------------------------------------------------------------------------------------------
# JSON round-trip for golden fixtures.
# ---------------------------------------------------------------------------------------------

def _jsonable(value: Any) -> Any:
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, list):
        return [_jsonable(v) for v in value]
    if isinstance(value, dict):
        return {k: _jsonable(v) for k, v in value.items()}
    return value


def bundle_to_json(bundle: PatientObservationBundle) -> Dict[str, Any]:
    return _jsonable({
        "patient_id": bundle.patient_id,
        "as_of": bundle.as_of,
        "patient_age": bundle.patient_age,
        "straw_stage": bundle.straw_stage,
        "amenorrhea_days": bundle.amenorrhea_days,
        "lifetime_complete_days": bundle.lifetime_complete_days,
        "clock_source": bundle.clock_source,
        "daily_records": bundle.daily_records,
        "bleeding_records": bundle.bleeding_records,
        "verified_labs": bundle.verified_labs,
        "lab_observations": bundle.lab_observations,
        "active_medications": bundle.active_medications,
        "surgical_history": bundle.surgical_history,
    })


def bundle_from_json(data: Dict[str, Any]) -> PatientObservationBundle:
    fields = {k: v for k, v in data.items() if k != "type"}
    fields["as_of"] = date.fromisoformat(fields["as_of"])
    return build_patient_bundle(**fields)


# ---------------------------------------------------------------------------------------------
# Generative model with known truth (used by the ablation harness and the console)
# ---------------------------------------------------------------------------------------------

AS_OF = date(2027, 6, 30)  # after the backfill guard took effect, so late entries are detected
CONDITIONS = (
    "THYROID_HYPO", "PERIMENOPAUSAL_DEPRESSION", "OBSTRUCTIVE_SLEEP_APNEA", "IRON_DEFICIENCY_ANEMIA",
    "METABOLIC_SYNDROME_T2D", "GSM_ATROPHIC_VAGINITIS", "UTERINE_FIBROIDS", "PCOD_PCOS",
)
LOGGERS = ("daily", "sporadic", "flare_only", "batch")
FLAG_STATUSES = ("screening_pattern", "confirmed_by_test")


def _clamp(value: int) -> int:
    return max(0, min(4, value))


# ---------------------------------------------------------------------------------------------
# Generative model
# ---------------------------------------------------------------------------------------------

def simulate_patient(rng: random.Random, logger: str, patient_id: str) -> Tuple[PatientObservationBundle, Dict[str, bool]]:
    """One patient with known conditions. Prevalence is raised above the priors so every
    condition has enough cases to measure."""
    truth = {code: rng.random() < min(0.55, CONDITION_SPECS[code]["prior_p"] * 2.5) for code in CONDITIONS}
    base = {code: rng.choice([0, 1, 1, 2]) for code in CORE}
    cycle = rng.randint(26, 38)
    period = rng.randint(4, 6)

    records: List[dict] = []
    bleeding: List[dict] = []
    for offset in range(179, -1, -1):
        day = AS_OF - timedelta(days=offset)
        t = 179 - offset

        if truth["UTERINE_FIBROIDS"]:
            bleeding_day = (t % cycle) < 10
            status, clots, pain = ("heavy", rng.random() < 0.6, 3) if bleeding_day else ("none", False, 1)
        elif truth["PCOD_PCOS"]:
            bleeding_day = any(start <= t < start + 11 for start in (20, 80, 140))
            status, clots, pain = ("heavy", bleeding_day, 2) if bleeding_day else ("none", False, 0)
        else:
            bleeding_day = (t % cycle) < period
            status = rng.choice(["light", "normal", "normal", "heavy"]) if bleeding_day else "none"
            clots, pain = False, 1 if bleeding_day else 0
        bleeding.append({
            "record_date": day.isoformat(), "status": status,
            "duration_days": (t % cycle) + 1 if bleeding_day else 0, "has_clots": clots,
            "basal_body_temp": 36.5, "pelvic_pain_intensity": pain,
        })

        values = {code: _clamp(base[code] + rng.randint(-1, 1)) for code in CORE}
        extra: Dict[str, int] = {}
        notes: List[str] = []
        if truth["THYROID_HYPO"]:
            values["PH_FT"] = _clamp(values["PH_FT"] + 2)
            if rng.random() < 0.8:
                extra["ROT_THY_CHL"] = rng.randint(2, 3)
            if rng.random() < 0.08:
                notes.append("Feeling cold and sluggish all day")
        if truth["PERIMENOPAUSAL_DEPRESSION"]:
            values["PS_MD"] = _clamp(values["PS_MD"] + 2)
            values["SL_SQ"] = _clamp(values["SL_SQ"] + 1)
            values["PH_FT"] = _clamp(values["PH_FT"] + 1)
            if rng.random() < 0.6:
                extra["ROT_PS_IRR"] = rng.randint(3, 4)
            if rng.random() < 0.08:
                notes.append("Feeling depressed and hopeless")
        if truth["OBSTRUCTIVE_SLEEP_APNEA"]:
            values["SL_SQ"] = _clamp(values["SL_SQ"] + 2)
            values["PH_FT"] = _clamp(values["PH_FT"] + 2)
            if rng.random() < 0.12:
                notes.append("Snoring and gasping at night")
        if truth["IRON_DEFICIENCY_ANEMIA"]:
            values["PH_FT"] = _clamp(values["PH_FT"] + (3 if bleeding_day else 1))
        if truth["METABOLIC_SYNDROME_T2D"]:
            values["PH_FT"] = _clamp(values["PH_FT"] + 1)
            if rng.random() < 0.6:
                extra["ROT_MET_APP"] = rng.randint(3, 4)
            if rng.random() < 0.08:
                notes.append("Sugar cravings and always hungry")
        if truth["GSM_ATROPHIC_VAGINITIS"]:
            if rng.random() < 0.85:
                extra["ROT_URO_DRY"] = rng.randint(2, 3)
            if rng.random() < 0.5:
                extra["ROT_URO_PAIN"] = rng.randint(2, 3)
            if rng.random() < 0.4:
                extra["ROT_URO_URG"] = rng.randint(2, 3)
            if rng.random() < 0.10:
                notes.append("Vaginal dryness and painful intimacy")
        if truth["UTERINE_FIBROIDS"] and rng.random() < 0.08:
            notes.append("Pelvic pressure and bloating")
        if truth["PCOD_PCOS"] and rng.random() < 0.08:
            notes.append("Jawline acne and hair thinning")

        burden = sum(values.values())
        if logger == "daily":
            logged = True
        elif logger == "sporadic":
            logged = rng.random() < 0.35
        elif logger == "flare_only":
            logged = rng.random() < (0.9 if burden >= 11 else 0.04)
        else:
            logged = True
        if not logged:
            continue
        late = timedelta(days=12) if logger == "batch" and t >= 60 else timedelta(0)
        completed = datetime.combine(day, time(20, 0), tzinfo=timezone.utc) + late
        for code in CORE:
            row = {"date": day.isoformat(), "question_code": code, "intensity": values[code],
                   "completed_at": completed, "assessment_id": f"a-{day.isoformat()}"}
            if code == "VM_HF" and notes:
                row["notes"] = " ".join(notes)
            records.append(row)
        for code, value in extra.items():
            records.append({"date": day.isoformat(), "question_code": code, "intensity": value,
                            "completed_at": completed, "assessment_id": f"a-{day.isoformat()}"})

    labs: List[dict] = []
    if rng.random() < 0.6:
        drawn = (AS_OF - timedelta(days=rng.randint(10, 60))).isoformat()

        def lab(name: str, value: float) -> None:
            labs.append({"analyte_name": name, "numeric_value": value, "unit": "", "report_date": drawn})

        lab("TSH", round(rng.uniform(5.0, 12.0) if truth["THYROID_HYPO"] and rng.random() > 0.05 else rng.uniform(0.5, 4.0), 1))
        dysglycemic = truth["METABOLIC_SYNDROME_T2D"] and rng.random() > 0.10
        lab("HbA1c", round(rng.uniform(5.8, 8.5) if dysglycemic else rng.uniform(4.8, 5.4), 1))
        lab("Fasting Glucose", round(rng.uniform(105, 160) if dysglycemic else rng.uniform(80, 95), 0))
        anemic = truth["IRON_DEFICIENCY_ANEMIA"] and rng.random() > 0.10
        lab("Hemoglobin", round(rng.uniform(9.0, 11.5) if anemic else rng.uniform(12.6, 15.0), 1))
        lab("Ferritin", round(rng.uniform(8, 25) if anemic else rng.uniform(60, 200), 0))
        if truth["PCOD_PCOS"] and rng.random() < 0.8:
            lab("LH", round(rng.uniform(14, 20), 1))
            lab("FSH", round(rng.uniform(4, 7), 1))
            lab("Testosterone", round(rng.uniform(60, 95), 1))

    bundle = build_patient_bundle(
        patient_id=patient_id, as_of=AS_OF, patient_age=38 if truth["PCOD_PCOS"] else 48,
        straw_stage="early_transition", daily_records=records, bleeding_records=bleeding,
        lab_observations=labs,
    )
    return bundle, truth
