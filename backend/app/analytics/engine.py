
"""Deterministic analytics engine for longitudinal menopause symptom tracking.

Computes:
- Moving averages (SMA-7, SMA-30) over irregularly sampled days without false zero imputation
- Non-parametric Mann-Kendall monotonic trend test (S-statistic, variance, z-score, p-value)
- Descriptive central tendencies (Mean, Median, Interquartile Range, Frequency Distribution)
- Tracking adherence and completeness percentages
- Spearman rank correlation matrix between symptom pairs and lab markers
"""

import math
from datetime import date, datetime, timedelta
from typing import Dict, List, Optional, Sequence, Tuple, Any
import numpy as np
import pandas as pd
from scipy import stats


class DeterministicAnalyticsEngine:
    """100% deterministic, testable analytics engine with zero LLM dependence."""

    @staticmethod
    def calculate_adherence_rate(recorded_dates: List[date], start_date: date, end_date: date) -> float:
        """Calculates tracking adherence percentage within a defined date window."""
        total_eligible_days = (end_date - start_date).days + 1
        if total_eligible_days <= 0:
            return 0.0
        clamped_dates = set()
        for d in recorded_dates:
            if d is None:
                continue
            d_val = d.date() if isinstance(d, datetime) else d
            if start_date <= d_val <= end_date:
                clamped_dates.add(d_val)
        adherence = (len(clamped_dates) / total_eligible_days) * 100.0
        return round(min(100.0, max(0.0, adherence)), 1)

    @staticmethod
    def compute_moving_averages(
        time_series: List[Dict[str, Any]],
        window_sizes: Sequence[int] = (7, 30),
    ) -> List[Dict[str, Any]]:
        """Computes simple moving averages over longitudinal daily observations.

        Preserves chronological order and computes trailing SMA over available observation
        points within each calendar window without artificially forward-filling missing days with 0.
        Deduplicates same-day entries (keeping the latest) and skips None/NaN intensities.
        """
        if not time_series:
            return []

        cleaned_rows: List[Dict[str, Any]] = []
        for item in time_series:
            if not isinstance(item, dict) or item.get("date") is None:
                continue
            raw_val = item.get("intensity")
            if raw_val is None or isinstance(raw_val, bool):
                continue
            try:
                fval = float(raw_val)
            except (TypeError, ValueError):
                continue
            if math.isnan(fval) or math.isinf(fval):
                continue
            row_copy = dict(item)
            row_copy["intensity"] = int(fval) if isinstance(raw_val, int) else fval
            cleaned_rows.append(row_copy)

        if not cleaned_rows:
            return []

        df = pd.DataFrame(cleaned_rows)
        df["date"] = pd.to_datetime(df["date"], errors="coerce")
        df = df.dropna(subset=["date"])
        if df.empty:
            return []

        # Stable sort preserves submission order for same-day rows so keep="last" retains latest
        df = df.sort_values("date", kind="mergesort")
        df = df.drop_duplicates(subset=["date"], keep="last").reset_index(drop=True)

        # Set date as index for rolling time-based calculations
        df = df.set_index("date")

        # Rolling time window means over recorded observations respecting window_sizes
        valid_windows = [int(w) for w in window_sizes if int(w) > 0]
        if not valid_windows:
            valid_windows = [7, 30]
        for w in valid_windows:
            df[f"sma_{w}"] = df["intensity"].rolling(f"{w}D", min_periods=1).mean().round(2)

        df = df.reset_index()
        df["date"] = df["date"].dt.strftime("%Y-%m-%d")

        records = df.to_dict(orient="records")
        for rec in records:
            for key, val in list(rec.items()):
                if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
                    rec[key] = None
        return records

    @staticmethod
    def mann_kendall_trend_test(values: List[float]) -> Dict[str, Any]:
        """Calculates non-parametric Mann-Kendall monotonic trend test.

        Returns:
            trend: 'increasing', 'decreasing', or 'stable'
            p_value: two-tailed p-value
            s_statistic: Kendall's S
            z_score: Standardized test statistic
        """
        clean_values: List[float] = []
        for v in values:
            if v is None or isinstance(v, bool):
                continue
            try:
                fv = float(v)
            except (TypeError, ValueError):
                continue
            if math.isnan(fv) or math.isinf(fv):
                continue
            clean_values.append(fv)

        n = len(clean_values)
        if n < 4:
            return {
                "trend": "insufficient_data",
                "p_value": 1.0,
                "s_statistic": 0,
                "z_score": 0.0,
                "confidence": "low",
            }

        s = 0
        for k in range(n - 1):
            for j in range(k + 1, n):
                diff = clean_values[j] - clean_values[k]
                if diff > 0:
                    s += 1
                elif diff < 0:
                    s -= 1

        # Calculate variance of S with tie corrections
        unique_vals, counts = np.unique(clean_values, return_counts=True)
        ties_term = np.sum(counts * (counts - 1) * (2 * counts + 5))
        var_s = (n * (n - 1) * (2 * n + 5) - ties_term) / 18.0

        if s > 0:
            z = (s - 1) / math.sqrt(var_s) if var_s > 0 else 0.0
        elif s < 0:
            z = (s + 1) / math.sqrt(var_s) if var_s > 0 else 0.0
        else:
            z = 0.0

        # Two-tailed p-value from standard normal
        p_value = 2.0 * (1.0 - stats.norm.cdf(abs(z)))

        # Determine clinical trajectory
        if p_value < 0.05:
            if s > 0:
                trend = "increasing"
            else:
                trend = "decreasing"
        else:
            trend = "stable"

        return {
            "trend": trend,
            "p_value": round(float(p_value), 4),
            "s_statistic": int(s),
            "z_score": round(float(z), 2),
            "confidence": "high" if p_value < 0.01 else ("moderate" if p_value < 0.05 else "low"),
        }

    @staticmethod
    def calculate_symptom_metrics(intensities: List[Any]) -> Dict[str, Any]:
        """Computes descriptive central tendencies for ordinal 0-4 intensity."""
        clean_vals: List[float] = []
        for v in intensities:
            if v is None or isinstance(v, bool):
                continue
            try:
                fv = float(v)
            except (TypeError, ValueError):
                continue
            if math.isnan(fv) or math.isinf(fv):
                continue
            clean_vals.append(fv)

        if not clean_vals:
            return {
                "mean_intensity": 0.0,
                "mean_when_present": 0.0,
                "median_intensity": 0.0,
                "iqr": 0.0,
                "presence_rate_pct": 0.0,
                "max_intensity": 0,
                "severity_distribution": {0: 0, 1: 0, 2: 0, 3: 0, 4: 0},
            }

        arr = np.array(clean_vals, dtype=float)
        symptom_present = arr[arr > 0]

        q75, q25 = np.percentile(arr, [75, 25])
        iqr = q75 - q25

        rounded = np.round(arr)
        counts = {i: int(np.sum(rounded == i)) for i in range(5)}
        presence_rate = (len(symptom_present) / len(arr)) * 100.0

        return {
            "mean_intensity": round(float(np.mean(arr)), 2),
            "mean_when_present": round(float(np.mean(symptom_present)), 2) if len(symptom_present) > 0 else 0.0,
            "median_intensity": round(float(np.median(arr)), 1),
            "iqr": round(float(iqr), 1),
            "presence_rate_pct": round(presence_rate, 1),
            "max_intensity": int(np.max(arr)),
            "severity_distribution": counts,
        }

    @staticmethod
    def compute_cross_correlations(series_a: List[Any], series_b: List[Any]) -> Optional[Dict[str, Any]]:
        """Calculates Spearman rank-order correlation coefficient between two numeric series."""
        if len(series_a) != len(series_b):
            return None

        paired_a: List[float] = []
        paired_b: List[float] = []
        for a, b in zip(series_a, series_b):
            if a is None or b is None or isinstance(a, bool) or isinstance(b, bool):
                continue
            try:
                fa = float(a)
                fb = float(b)
            except (TypeError, ValueError):
                continue
            if math.isnan(fa) or math.isinf(fa) or math.isnan(fb) or math.isinf(fb):
                continue
            paired_a.append(fa)
            paired_b.append(fb)

        if len(paired_a) < 5:
            return None

        # Filter out cases with zero variance
        if np.std(paired_a) == 0 or np.std(paired_b) == 0:
            return {
                "rho": 0.0,
                "p_value": 1.0,
                "strength": "none",
                "clinical_disclaimer": "Correlation does not imply physiological causation.",
            }

        rho, p_val = stats.spearmanr(paired_a, paired_b)
        if rho is None or p_val is None or math.isnan(float(rho)) or math.isnan(float(p_val)):
            return {
                "rho": 0.0,
                "p_value": 1.0,
                "strength": "none",
                "clinical_disclaimer": "Correlation does not imply physiological causation.",
            }

        rho_f = float(rho)
        p_val_f = float(p_val)
        strength = "none"
        abs_rho = abs(rho_f)
        if abs_rho >= 0.7:
            strength = "strong"
        elif abs_rho >= 0.4:
            strength = "moderate"
        elif abs_rho >= 0.2:
            strength = "weak"

        return {
            "rho": round(rho_f, 3),
            "p_value": round(p_val_f, 4),
            "strength": strength,
            "clinical_disclaimer": "Correlation does not imply physiological causation.",
        }
