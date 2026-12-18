"""Deterministic Clinical Lab Normalization, Unit Conversion (US <-> SI), Freshness TTL, RCV & Rule-Out Engine.

Pure-Python module solving real-world laboratory data hazards:
1. Chronological latest-wins ordering across multiple uploaded reports (preserving previous
   verified value for serial Reference Change Value / RCV evaluation).
2. Deterministic US <-> SI unit conversion (e.g., Estradiol pmol/L -> pg/mL, Fasting Glucose
   mmol/L -> mg/dL, Lipids mmol/L -> mg/dL, Hemoglobin g/L -> g/dL, Vitamin D nmol/L -> ng/mL,
   Free T4 pmol/L -> ng/dL, Testosterone nmol/L -> ng/dL).
3. Biomarker Freshness TTL weighting:
   - Dynamic blood analytes: 0-180 days = 1.0 (fresh), 181-365 days = 0.5 (aging), >365 days = 0.0 (expired).
   - Structural diagnostics (DEXA T-score, Sleep Study AHI): 0-730 days = 1.0, >730 days = 0.0.
4. Biological Variation Reference Change Value (RCV) serial-change evaluation so clinicians
   distinguish true deterioration from analytical/intra-individual wobble.
5. Negative (Rule-Out) Lab Evidence: fresh normal objective labs explicitly suppress contradictory
   symptom-only chronic screening flags.
"""

from datetime import date, datetime
import math
from typing import Any, Dict, List, Optional, Tuple


# Canonical analyte keys -> accepted case-insensitive spelling aliases
ANALYTE_ALIASES: Dict[str, Tuple[str, ...]] = {
    "lh": ("lh", "luteinizing hormone", "s.lh", "serum lh"),
    "fsh": ("fsh", "follicle stimulating hormone", "s.fsh", "serum fsh"),
    "tsh": ("tsh", "thyroid stimulating hormone", "s.tsh", "thyrotropin", "ultrasensitive tsh"),
    "free_t4": ("free t4", "ft4", "free thyroxine", "free_t4"),
    "hemoglobin": ("hemoglobin", "hb", "haemoglobin", "total hb"),
    "ferritin": ("ferritin", "serum ferritin", "s.ferritin"),
    "estradiol": ("estradiol", "e2", "s.estradiol", "serum estradiol"),
    "testosterone": ("testosterone", "total testosterone", "s.testosterone"),
    "fasting_glucose": ("fasting glucose", "glucose", "fasting blood sugar", "fbg", "fbs"),
    "hba1c": ("hba1c", "a1c", "glycated hemoglobin", "glycosylated hemoglobin"),
    "total_cholesterol": ("total cholesterol", "cholesterol total", "cholesterol", "serum cholesterol"),
    "ldl": ("ldl", "ldl cholesterol", "ldl-c"),
    "hdl": ("hdl", "hdl cholesterol", "hdl-c"),
    "triglycerides": ("triglycerides", "triglyceride", "serum triglycerides", "tg"),
    "vit_d3": ("vitamin d3", "vit d", "vit d3", "25-oh vitamin d", "vitamin d total", "vitamin d"),
    "dexa_t_score": ("dexa t-score", "dexa t score", "t-score", "dexa"),
    "ca125": ("ca-125", "ca125"),
    "ahi": ("ahi", "apnea-hypopnea index"),
}

_ALIAS_TO_CANONICAL: Dict[str, str] = {
    alias: canon for canon, aliases in ANALYTE_ALIASES.items() for alias in aliases
}

# Canonical units expected by DifferentialScreeningEngine thresholds
CANONICAL_UNITS: Dict[str, str] = {
    "lh": "mIU/mL",
    "fsh": "mIU/mL",
    "tsh": "uIU/mL",
    "free_t4": "ng/dL",
    "hemoglobin": "g/dL",
    "ferritin": "ng/mL",
    "estradiol": "pg/mL",
    "testosterone": "ng/dL",
    "fasting_glucose": "mg/dL",
    "hba1c": "%",
    "total_cholesterol": "mg/dL",
    "ldl": "mg/dL",
    "hdl": "mg/dL",
    "triglycerides": "mg/dL",
    "vit_d3": "ng/mL",
    "dexa_t_score": "SD",
    "ca125": "U/mL",
    "ahi": "events/h",
}

# Structural / slow-changing diagnostics retain full validity up to 24 months (730 days)
STRUCTURAL_ANALYTES = frozenset({"dexa_t_score", "ahi"})

DYNAMIC_FRESH_DAYS = 180
DYNAMIC_AGING_DAYS = 365
STRUCTURAL_FRESH_DAYS = 730

# Two-sided 95% Reference Change Value (RCV %) derived from biological + analytical variation
# (Westgard / EFLM biological variation database estimates).
ANALYTE_RCV_PCT: Dict[str, float] = {
    "tsh": 45.0,
    "free_t4": 18.0,
    "ferritin": 40.0,
    "hemoglobin": 8.0,
    "hba1c": 7.0,
    "fasting_glucose": 15.0,
    "total_cholesterol": 17.0,
    "ldl": 22.0,
    "hdl": 20.0,
    "triglycerides": 45.0,
    "estradiol": 45.0,
    "fsh": 35.0,
    "lh": 40.0,
    "vit_d3": 30.0,
    "testosterone": 28.0,
    "ca125": 35.0,
}

# Directions considered clinically worsening for serial RCV alerts
WORSENING_DIRECTION: Dict[str, str] = {
    "tsh": "up",
    "free_t4": "down",
    "hemoglobin": "down",
    "ferritin": "down",
    "fasting_glucose": "up",
    "hba1c": "up",
    "total_cholesterol": "up",
    "ldl": "up",
    "hdl": "down",
    "triglycerides": "up",
    "vit_d3": "down",
    "fsh": "up",
    "estradiol": "down",
    "ca125": "up",
}


def _safe_float(val: Any) -> Optional[float]:
    if val is None or isinstance(val, bool):
        return None
    try:
        num = float(val)
    except (TypeError, ValueError):
        return None
    if math.isnan(num) or math.isinf(num):
        return None
    return num


def _parse_date(raw: Any) -> Optional[date]:
    if isinstance(raw, datetime):
        return raw.date()
    if isinstance(raw, date):
        return raw
    if isinstance(raw, str):
        text = raw.strip()
        if len(text) >= 10:
            try:
                return date.fromisoformat(text[:10])
            except ValueError:
                return None
    return None


def canonicalize_analyte_name(raw_name: Optional[str]) -> Optional[str]:
    """Maps any accepted spelling of a biomarker to its canonical internal key."""
    if not raw_name or not isinstance(raw_name, str):
        return None
    cleaned = raw_name.strip().lower()
    if cleaned in _ALIAS_TO_CANONICAL:
        return _ALIAS_TO_CANONICAL[cleaned]
    return None


def _clean_unit(raw_unit: Optional[str]) -> str:
    if not raw_unit or not isinstance(raw_unit, str):
        return ""
    return (
        raw_unit.strip()
        .lower()
        .replace("µ", "u")
        .replace("μ", "u")
        .replace(" ", "")
    )


def convert_to_canonical_unit(
    canon_key: str,
    value: float,
    raw_unit: Optional[str],
) -> Tuple[float, str, bool]:
    """Converts an analyte reading from SI (or alternate) units into canonical clinical units.

    Returns:
        (converted_value, unit_used, was_converted)
    """
    u = _clean_unit(raw_unit)
    target_unit = CANONICAL_UNITS.get(canon_key, raw_unit or "")
    if not u:
        return value, target_unit, False

    if canon_key == "estradiol":
        if u in ("pmol/l", "pmoll"):
            return round(value / 3.671, 2), "pg/mL", True
        if u in ("ng/l", "pg/ml"):
            return value, "pg/mL", False

    elif canon_key == "fasting_glucose":
        if u in ("mmol/l", "mmoll"):
            return round(value * 18.018, 2), "mg/dL", True
        if u in ("mg/dl", "mgdl"):
            return value, "mg/dL", False

    elif canon_key in ("total_cholesterol", "ldl", "hdl"):
        if u in ("mmol/l", "mmoll"):
            return round(value * 38.67, 2), "mg/dL", True
        if u in ("mg/dl", "mgdl"):
            return value, "mg/dL", False

    elif canon_key == "triglycerides":
        if u in ("mmol/l", "mmoll"):
            return round(value * 88.57, 2), "mg/dL", True
        if u in ("mg/dl", "mgdl"):
            return value, "mg/dL", False

    elif canon_key == "hemoglobin":
        if u in ("g/l", "gl"):
            return round(value / 10.0, 2), "g/dL", True
        if u in ("mmol/l", "mmoll"):
            return round(value * 1.611, 2), "g/dL", True
        if u in ("g/dl", "gdl", "gm/dl", "g%"):
            return value, "g/dL", False

    elif canon_key == "vit_d3":
        if u in ("nmol/l", "nmoll"):
            return round(value / 2.496, 2), "ng/mL", True
        if u in ("ng/ml", "ug/l"):
            return value, "ng/mL", False

    elif canon_key == "free_t4":
        if u in ("pmol/l", "pmoll"):
            return round(value / 12.87, 3), "ng/dL", True
        if u in ("ng/dl", "ngdl"):
            return value, "ng/dL", False

    elif canon_key == "testosterone":
        if u in ("nmol/l", "nmoll"):
            return round(value * 28.84, 2), "ng/dL", True
        if u in ("ng/ml", "ug/l"):
            return round(value * 100.0, 2), "ng/dL", True
        if u in ("ng/dl", "ngdl"):
            return value, "ng/dL", False

    elif canon_key == "hba1c":
        if u in ("mmol/mol", "mmolmol"):
            # IFCC mmol/mol -> NGSP %
            return round((0.09148 * value) + 2.152, 2), "%", True
        if u in ("%", "pct", "percent"):
            return value, "%", False

    elif canon_key == "ferritin":
        # ug/L and ng/mL are numerically 1:1
        if u in ("ug/l", "ng/ml", "pmol/l"):
            if u == "pmol/l":
                return round(value / 2.247, 2), "ng/mL", True
            return value, "ng/mL", False

    return value, target_unit, False


def compute_freshness_weight(
    canon_key: str,
    report_date: Optional[date],
    today: date,
) -> Tuple[float, str, Optional[int]]:
    """Computes TTL freshness weight for a lab reading.

    Returns:
        (weight, status_label, age_days)
        - Undated legacy readings (unit tests passing flat Dict[str, float]) retain weight=1.0 ("undated").
        - Future-dated readings (> today) are ignored (weight=0.0, "future").
    """
    if report_date is None:
        return 1.0, "undated", None

    age_days = (today - report_date).days
    if age_days < 0:
        return 0.0, "future", age_days

    if canon_key in STRUCTURAL_ANALYTES:
        if age_days <= STRUCTURAL_FRESH_DAYS:
            return 1.0, "fresh", age_days
        return 0.0, "expired", age_days

    if age_days <= DYNAMIC_FRESH_DAYS:
        return 1.0, "fresh", age_days
    if age_days <= DYNAMIC_AGING_DAYS:
        return 0.5, "aging", age_days
    return 0.0, "expired", age_days


def normalize_lab_panel(
    *,
    verified_labs: Optional[Dict[str, float]] = None,
    lab_observations: Optional[List[Dict[str, Any]]] = None,
    today: Optional[date] = None,
) -> Dict[str, Any]:
    """Normalizes flat and/or rich dated lab records into a structured clinical lab state.

    Supports both:
    - `lab_observations`: list of dicts with keys `analyte_name`, `numeric_value`, optional
      `unit`, `report_date`, `created_at`. Sorted chronologically so newest valid lab wins.
    - `verified_labs`: legacy flat `{analyte_name: numeric_value}` dict (used as fallback for
      any analyte not already supplied in `lab_observations`).

    Returns:
        {
          "active": {canon_key: {...latest non-expired record with value, weight, status, rcv...}},
          "expired": [list of expired lab notices],
          "aging": [list of aging lab notices],
          "rcv_alerts": [list of significant serial lab deteriorations exceeding RCV],
          "conversions": [list of SI->US conversions performed],
        }
    """
    effective_today = today if today is not None else date.today()
    grouped: Dict[str, List[Dict[str, Any]]] = {}
    conversions: List[Dict[str, Any]] = []

    if lab_observations:
        for idx, obs in enumerate(lab_observations):
            if not isinstance(obs, dict):
                continue
            canon = canonicalize_analyte_name(obs.get("analyte_name") or obs.get("name"))
            if not canon:
                continue
            raw_num = _safe_float(obs.get("numeric_value") if "numeric_value" in obs else obs.get("value"))
            if raw_num is None:
                continue

            r_date = _parse_date(obs.get("report_date")) or _parse_date(obs.get("created_at"))
            if r_date is not None and r_date > effective_today:
                continue

            raw_unit = obs.get("unit")
            conv_val, canon_unit, was_converted = convert_to_canonical_unit(canon, raw_num, raw_unit)
            if was_converted:
                conversions.append({
                    "analyte": canon,
                    "original_value": raw_num,
                    "original_unit": raw_unit,
                    "canonical_value": conv_val,
                    "canonical_unit": canon_unit,
                })

            weight, freshness, age_days = compute_freshness_weight(canon, r_date, effective_today)
            grouped.setdefault(canon, []).append({
                "analyte": canon,
                "display_name": str(obs.get("analyte_name") or obs.get("name") or canon),
                "value": conv_val,
                "unit": canon_unit,
                "report_date": r_date,
                "age_days": age_days,
                "weight": weight,
                "freshness": freshness,
                "_order": idx,
            })

    # Fallback: add any analyte from legacy flat dict not present in rich lab_observations
    if verified_labs:
        for raw_name, raw_val in verified_labs.items():
            canon = canonicalize_analyte_name(raw_name)
            if not canon or canon in grouped:
                continue
            num = _safe_float(raw_val)
            if num is None:
                continue
            grouped[canon] = [{
                "analyte": canon,
                "display_name": str(raw_name),
                "value": num,
                "unit": CANONICAL_UNITS.get(canon, ""),
                "report_date": None,
                "age_days": None,
                "weight": 1.0,
                "freshness": "undated",
                "_order": 0,
            }]

    active: Dict[str, Dict[str, Any]] = {}
    expired: List[Dict[str, Any]] = []
    aging: List[Dict[str, Any]] = []
    rcv_alerts: List[Dict[str, Any]] = []

    for canon, records in grouped.items():
        # Sort chronologically ascending (undated first, then oldest -> newest, tie-break by input order)
        records.sort(key=lambda r: (r["report_date"] is not None, r["report_date"] or date.min, r["_order"]))
        latest = records[-1]

        # Serial RCV evaluation if we have at least 2 distinct dated readings and latest is fresh/aging
        rcv_info: Optional[Dict[str, Any]] = None
        if len(records) >= 2 and latest["weight"] > 0.0:
            prev = records[-2]
            prev_val = prev["value"]
            curr_val = latest["value"]
            rcv_threshold = ANALYTE_RCV_PCT.get(canon)
            if rcv_threshold and prev_val != 0:
                pct_change = ((curr_val - prev_val) / abs(prev_val)) * 100.0
                exceeds_rcv = abs(pct_change) >= rcv_threshold
                worsen_dir = WORSENING_DIRECTION.get(canon)
                is_worsening = (
                    exceeds_rcv
                    and (
                        (worsen_dir == "up" and pct_change > 0)
                        or (worsen_dir == "down" and pct_change < 0)
                    )
                )
                rcv_info = {
                    "previous_value": prev_val,
                    "previous_date": prev["report_date"].isoformat() if prev["report_date"] else None,
                    "current_value": curr_val,
                    "current_date": latest["report_date"].isoformat() if latest["report_date"] else None,
                    "pct_change": round(pct_change, 1),
                    "rcv_threshold_pct": rcv_threshold,
                    "exceeds_rcv": exceeds_rcv,
                    "is_clinically_worsening": is_worsening,
                }
                if is_worsening:
                    rcv_alerts.append({
                        "analyte": canon,
                        "display_name": latest["display_name"],
                        "unit": latest["unit"],
                        **rcv_info,
                    })

        entry = {
            "analyte": canon,
            "display_name": latest["display_name"],
            "value": latest["value"],
            "unit": latest["unit"],
            "report_date": latest["report_date"].isoformat() if latest["report_date"] else None,
            "age_days": latest["age_days"],
            "weight": latest["weight"],
            "freshness": latest["freshness"],
            "rcv": rcv_info,
        }

        if latest["weight"] <= 0.0:
            expired.append({
                "analyte": canon,
                "display_name": latest["display_name"],
                "value": latest["value"],
                "unit": latest["unit"],
                "report_date": entry["report_date"],
                "age_days": latest["age_days"],
                "message": (
                    f"{latest['display_name']} result from {entry['report_date']} is over "
                    f"{24 if canon in STRUCTURAL_ANALYTES else 12} months old — excluded from active screening; consider repeat testing."
                ),
            })
        else:
            active[canon] = entry
            if latest["freshness"] == "aging":
                aging.append({
                    "analyte": canon,
                    "display_name": latest["display_name"],
                    "report_date": entry["report_date"],
                    "age_days": latest["age_days"],
                    "message": (
                        f"{latest['display_name']} is {latest['age_days']} days old (6–12 months) — applied at reduced weight; consider repeat lab."
                    ),
                })

    return {
        "active": active,
        "expired": expired,
        "aging": aging,
        "rcv_alerts": rcv_alerts,
        "conversions": conversions,
    }


def is_fresh_normal_lab(
    active_labs: Dict[str, Dict[str, Any]],
    canon_key: str,
    *,
    min_val: Optional[float] = None,
    max_val: Optional[float] = None,
) -> bool:
    """Returns True when an active, full-weight (fresh or undated) lab is strictly within normal range."""
    entry = active_labs.get(canon_key)
    if not entry or entry.get("weight", 0.0) < 1.0:
        return False
    val = entry["value"]
    if min_val is not None and val < min_val:
        return False
    if max_val is not None and val > max_val:
        return False
    return True
