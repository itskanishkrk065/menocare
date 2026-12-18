"""NHANES public data: real-population priors for the test-defined conditions.

The National Health and Nutrition Examination Survey (CDC, public domain) examines a
representative sample of the US population. This module uses it to replace guessed priors
with measured prevalences among women aged 40-59, by age band and by whether periods have
stopped (a crude stand-in for menopausal stage), and to measure how well symptoms alone can
rank those conditions.

What it is not: longitudinal, so it says nothing about logging behaviour; it has no hot-flash
or night-sweat items; and "no period in the past 12 months" mixes menopause with
contraception, pregnancy, breast-feeding and hysterectomy. It grounds the priors. It does not
validate the model.

Prevalences are weighted with the examination weight. The intervals are Wilson intervals on
the unweighted counts, which is an approximation: a full survey-design variance needs the
strata and primary sampling units and is left for a proper survey analysis.

Files are cached under ``.data_cache/nhanes`` (not committed) and re-downloaded only if missing.
"""

from __future__ import annotations

import urllib.request
from pathlib import Path
from typing import Dict, List, Optional

import numpy as np
import pandas as pd

from backend.app.clinical.fitted_model import cross_val_predict, evaluate, sigmoid, wilson_interval

BASE_URL = "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/{year}/DataFiles/{file}.xpt"
DEFAULT_CACHE = Path(__file__).resolve().parents[3] / ".data_cache" / "nhanes"
XPORT_HEADER = b"HEADER RECORD*******LIBR"

CYCLES = {
    "2017-2018": {"year": "2017", "suffix": "J", "label": "NHANES 2017-2018"},
    "2011-2012": {"year": "2011", "suffix": "G", "label": "NHANES 2011-2012"},
}

MAIN_FILES = ("DEMO", "GHB", "GLU", "CBC", "FERTIN", "TCHOL", "HDL", "TRIGLY", "MCQ", "DPQ", "SLQ", "RHQ", "DIQ", "BMX")
THYROID_FILES = ("DEMO", "THYROD", "MCQ", "DPQ", "SLQ")

AGE_BANDS = ((40, 49, "40-49"), (50, 59, "50-59"))

# MenoCare's rule thresholds, so the prevalence is "the share the rule would call positive".
TSH_UPPER = 4.5
A1C_PREDIABETES = 5.7
HEMOGLOBIN_LOW = 12.0
FERRITIN_LOW = 30.0
PHQ9_CASE = 10


# ---------------------------------------------------------------------------------------------
# Access
# ---------------------------------------------------------------------------------------------

def fetch(file: str, cycle: str = "2017-2018", cache_dir: Optional[Path] = None) -> Path:
    """Downloads one data file if the cache does not hold a valid copy. Raises if unreachable."""
    spec = CYCLES[cycle]
    cache_dir = Path(cache_dir or DEFAULT_CACHE)
    cache_dir.mkdir(parents=True, exist_ok=True)
    path = cache_dir / f"{spec['year']}_{file}_{spec['suffix']}.xpt"
    valid = path.exists() and path.stat().st_size > 1000 and path.open("rb").read(24) == XPORT_HEADER
    if not valid:
        url = BASE_URL.format(year=spec["year"], file=f"{file}_{spec['suffix']}")
        with urllib.request.urlopen(url, timeout=120) as response, open(path, "wb") as target:
            target.write(response.read())
        if path.open("rb").read(24) != XPORT_HEADER:
            path.unlink()
            raise ValueError(f"{url} did not return an NHANES data file")
    return path


def read_table(file: str, cycle: str = "2017-2018", cache_dir: Optional[Path] = None) -> pd.DataFrame:
    return pd.read_sas(fetch(file, cycle, cache_dir), format="xport")


def _pick(df: pd.DataFrame, *candidates: str) -> Optional[str]:
    for name in candidates:
        if name in df.columns:
            return name
    return None


def _merge(tables: Dict[str, pd.DataFrame]) -> pd.DataFrame:
    merged = None
    for table in tables.values():
        keep = [c for c in table.columns if c == "SEQN" or c in _USED_COLUMNS]
        part = table[keep]
        merged = part if merged is None else merged.merge(part, on="SEQN", how="left")
    return merged


# ---------------------------------------------------------------------------------------------
# Cohorts
# ---------------------------------------------------------------------------------------------

def _women_40_59(demo: pd.DataFrame) -> pd.Series:
    return (demo["RIAGENDR"] == 2) & (demo["RIDAGEYR"] >= 40) & (demo["RIDAGEYR"] <= 59) & (demo["RIDSTATR"] == 2)


def _add_common(df: pd.DataFrame, weight: str) -> pd.DataFrame:
    df = df[df["WTMEC2YR"] > 0].copy()
    df["weight"] = df[weight]
    df["age_band"] = np.select([df["RIDAGEYR"] <= 49], ["40-49"], default="50-59")
    return df


_USED_COLUMNS = {
    "SEQN", "RIAGENDR", "RIDAGEYR", "RIDSTATR", "WTMEC2YR", "WTSA2YR", "BMXBMI",
    "LBXGH", "LBXGLU", "LBXHGB", "LBXFER", "LBXTC", "LBDHDD", "LBXTR", "LBDLDL", "LBXTSH1", "LBXT4F",
    "MCQ160M", "MCQ170M", "MCQ160L", "DIQ010", "DIQ160", "SLQ050", "RHQ031",
    *(f"DPQ0{i}0" for i in range(1, 10)),
}


def main_cohort(cache_dir: Optional[Path] = None) -> pd.DataFrame:
    """Women aged 40-59 examined in 2017-2018, with labs, PHQ-9, sleep and menstrual history."""
    tables = {name: read_table(name, "2017-2018", cache_dir) for name in MAIN_FILES}
    merged = _merge(tables)
    df = _add_common(merged[_women_40_59(merged)], "WTMEC2YR")

    phq_items = [f"DPQ0{i}0" for i in range(1, 10)]
    valid = df[phq_items].apply(lambda s: s.between(0, 3))
    df["phq9"] = df[phq_items].sum(axis=1).where(valid.all(axis=1))
    df["ferritin"] = df["LBXFER"] if "LBXFER" in df.columns else np.nan

    # No menstrual period in the past 12 months (RHQ031 = 2), the crude menopause proxy.
    df["periods_stopped"] = df["RHQ031"].eq(2).where(df["RHQ031"].isin([1, 2]))
    df["sleep_trouble"] = df["SLQ050"].where(df["SLQ050"].between(0, 5))

    df["dysglycemia"] = (df["LBXGH"] >= A1C_PREDIABETES).where(df["LBXGH"].notna())
    df["anemia"] = (df["LBXHGB"] < HEMOGLOBIN_LOW).where(df["LBXHGB"].notna())
    df["iron_deficiency"] = (df["ferritin"] < FERRITIN_LOW).where(df["ferritin"].notna())
    combined = ((df["anemia"] == 1) | (df["iron_deficiency"] == 1)).astype(float)
    combined[df["anemia"].isna() & df["iron_deficiency"].isna()] = np.nan
    df["anemia_or_iron_deficiency"] = combined
    df["dyslipidemia"] = (
        (df["LBDLDL"] >= 130) | (df["LBXTC"] >= 200) | (df["LBXTR"] >= 150) | (df["LBDHDD"] < 50)
    ).where(df[["LBDLDL", "LBXTC", "LBXTR", "LBDHDD"]].notna().any(axis=1))
    df["depression_phq9"] = (df["phq9"] >= PHQ9_CASE).where(df["phq9"].notna())
    df["osteoporosis_reported"] = df["MCQ160L"].eq(1).where(df["MCQ160L"].isin([1, 2]))
    df["thyroid_problem_reported"] = df["MCQ160M"].eq(1).where(df["MCQ160M"].isin([1, 2]))
    df["diabetes_reported"] = df["DIQ010"].eq(1).where(df["DIQ010"].isin([1, 2]))
    return df


def thyroid_cohort(cache_dir: Optional[Path] = None) -> pd.DataFrame:
    """Women aged 40-59 examined in 2011-2012, the last cycle with serum TSH and free T4."""
    tables = {name: read_table(name, "2011-2012", cache_dir) for name in THYROID_FILES}
    merged = _merge(tables)
    df = _add_common(merged[_women_40_59(merged)], "WTSA2YR")
    phq_items = [f"DPQ0{i}0" for i in range(1, 10)]
    valid = df[phq_items].apply(lambda s: s.between(0, 3))
    df["phq9"] = df[phq_items].sum(axis=1).where(valid.all(axis=1))
    df["sleep_trouble"] = df["SLQ050"].where(df["SLQ050"].between(0, 5))
    df["hypothyroid_lab"] = (df["LBXTSH1"] > TSH_UPPER).where(df["LBXTSH1"].notna())
    df["thyroid_problem_reported"] = df["MCQ160M"].eq(1).where(df["MCQ160M"].isin([1, 2]))
    return df


# ---------------------------------------------------------------------------------------------
# Estimation
# ---------------------------------------------------------------------------------------------

def effective_n(weights) -> float:
    """Kish effective sample size: the number of people a weighted estimate is really worth."""
    w = np.asarray(weights, dtype=float)
    return float(w.sum() ** 2 / (w ** 2).sum()) if len(w) and (w ** 2).sum() > 0 else 0.0


def weighted_prevalence(df: pd.DataFrame, flag: str, group: Optional[str] = None) -> List[Dict[str, object]]:
    """Weighted prevalence of ``flag`` overall and by group.

    The interval is a Wilson interval placed around the weighted estimate using the effective
    sample size. NHANES oversamples groups with higher prevalence, so the unweighted share can
    sit well above the population estimate; centring the interval on it would mislead.
    """
    rows: List[Dict[str, object]] = []

    def one(part: pd.DataFrame, label: str, value: object) -> None:
        valid = part[part[flag].notna()]
        yes = valid[valid[flag] == 1]
        prevalence = float(yes["weight"].sum() / valid["weight"].sum()) if len(valid) else float("nan")
        n_effective = effective_n(valid["weight"])
        low, high = wilson_interval(round(prevalence * n_effective), round(n_effective)) if len(valid) else (float("nan"), float("nan"))
        rows.append({
            "flag": flag, "group": label, "value": value, "n": int(len(valid)), "cases": int(len(yes)),
            "prevalence": prevalence, "effective_n": round(n_effective, 1),
            "unweighted": float(len(yes) / len(valid)) if len(valid) else float("nan"),
            "ci_low": low, "ci_high": high,
        })

    one(df, "all", "all")
    if group:
        for value in sorted(v for v in df[group].dropna().unique()):
            one(df[df[group] == value], group, value)
    return rows


def symptom_only_discrimination(df: pd.DataFrame, flag: str, features: List[str]) -> Dict[str, object]:
    """How well symptoms and basic facts rank the condition, with nothing a lab would tell.

    Out-of-fold predictions from an L2 logistic regression, so the numbers are for unseen people.
    """
    columns = [f for f in features if f in df.columns]
    data = df[df[flag].notna() & df[columns].notna().all(axis=1)]
    y = data[flag].astype(int).to_numpy()
    if y.sum() < 25 or len(y) - y.sum() < 25:
        return {"flag": flag, "features": columns, "n": int(len(y)), "note": "too few cases to estimate"}
    x = data[columns].astype(float).to_numpy()
    x = (x - x.mean(axis=0)) / np.where(x.std(axis=0) == 0, 1.0, x.std(axis=0))
    out_of_fold = cross_val_predict(x, y, l2=1e-2, folds=5, seed=0)
    metrics = evaluate(sigmoid(out_of_fold), y)
    return {
        "flag": flag, "features": columns, "n": metrics["n"], "cases": metrics["positives"],
        "auroc": metrics["auroc"], "auprc": metrics["auprc"], "brier": metrics["brier"],
        "calibration_slope": metrics["calibration_slope"],
    }


def build_report(cache_dir: Optional[Path] = None) -> Dict[str, object]:
    main = main_cohort(cache_dir)
    thyroid = thyroid_cohort(cache_dir)

    main_flags = (
        "dysglycemia", "anemia", "iron_deficiency", "anemia_or_iron_deficiency", "dyslipidemia",
        "depression_phq9", "osteoporosis_reported", "thyroid_problem_reported", "diabetes_reported",
    )
    prevalence = []
    for flag in main_flags:
        prevalence += weighted_prevalence(main, flag, "age_band")
        prevalence += weighted_prevalence(main, flag, "periods_stopped")
    prevalence += weighted_prevalence(thyroid, "hypothyroid_lab", "age_band")
    prevalence += weighted_prevalence(thyroid, "thyroid_problem_reported")

    symptoms = {
        "dysglycemia": symptom_only_discrimination(main, "dysglycemia", ["sleep_trouble", "phq9", "RIDAGEYR", "periods_stopped"]),
        "depression_phq9_is_the_outcome_so_only_sleep_and_age": symptom_only_discrimination(
            main, "depression_phq9", ["sleep_trouble", "RIDAGEYR", "periods_stopped"]
        ),
        "hypothyroid_lab": symptom_only_discrimination(thyroid, "hypothyroid_lab", ["sleep_trouble", "phq9", "RIDAGEYR"]),
    }
    return {
        "source": {
            "survey": "National Health and Nutrition Examination Survey (CDC, public domain)",
            "cycles": ["2017-2018 (labs, PHQ-9, sleep, menstrual history)", "2011-2012 (serum TSH and free T4)"],
            "population": "women aged 40-59 who were examined, with a positive examination weight",
            "thresholds": {
                "dysglycemia": f"HbA1c >= {A1C_PREDIABETES}%", "anemia": f"haemoglobin < {HEMOGLOBIN_LOW} g/dL",
                "iron_deficiency": f"ferritin < {FERRITIN_LOW} ng/mL", "hypothyroid_lab": f"TSH > {TSH_UPPER} uIU/mL",
                "depression_phq9": f"PHQ-9 >= {PHQ9_CASE}", "dyslipidemia": "LDL >= 130 or total cholesterol >= 200 or triglycerides >= 150 or HDL < 50",
            },
            "method": "Weighted with the examination weight; Wilson interval around the weighted estimate at the Kish effective sample size (approximate; no strata or PSU design).",
            "periods_stopped": "RHQ031 = 2: no menstrual period in the past 12 months (mixes menopause with contraception, pregnancy and hysterectomy)",
        },
        "n_main": int(len(main)), "n_thyroid": int(len(thyroid)),
        "prevalence": prevalence,
        "symptom_only": symptoms,
    }


def format_report(report: Dict[str, object]) -> str:
    lines = [
        f"NHANES: {report['n_main']} women aged 40-59 (2017-2018) and {report['n_thyroid']} (2011-2012, thyroid).",
        "Weighted prevalence (population estimate); brackets are approximate 95% Wilson intervals using the effective sample size.",
        "",
        f"{'condition':30s} {'group':16s} {'value':>5s} {'n':>4s} {'prev':>7s}  interval",
    ]
    for row in report["prevalence"]:
        lines.append(
            f"{row['flag']:30s} {row['group']:16s} {str(row['value']):>5s} {row['n']:4d} {row['prevalence'] * 100:6.1f}%  "
            f"[{row['ci_low'] * 100:4.1f}, {row['ci_high'] * 100:4.1f}]  (unweighted {row['unweighted'] * 100:4.1f}%)"
        )
    lines += ["", "Symptoms only (out-of-fold logistic regression; 0.5 is no better than chance):"]
    for name, block in report["symptom_only"].items():
        if "auroc" in block:
            lines.append(f"  {name:58s} AUROC {block['auroc']:.2f}  AUPRC {block['auprc']:.2f}  n={block['n']}")
        else:
            lines.append(f"  {name:58s} {block.get('note')}")
    return "\n".join(lines)
