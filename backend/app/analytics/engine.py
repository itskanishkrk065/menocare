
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
        min_periods_map: Optional[Dict[int, int]] = None,
    ) -> List[Dict[str, Any]]:
        """Computes simple moving averages over longitudinal daily observations.

        Preserves chronological order and computes trailing SMA over available observation
        points within each calendar window without artificially forward-filling missing days with 0.
        Deduplicates same-day entries (keeping the latest) and skips None/NaN intensities.
        Pass `min_periods_map={7: 3, 30: 10}` to require minimum observation density per window.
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
            mp = max(1, int(min_periods_map.get(w, 1))) if min_periods_map else 1
            df[f"sma_{w}"] = df["intensity"].rolling(f"{w}D", min_periods=mp).mean().round(2)

        df = df.reset_index()
        df["date"] = df["date"].dt.strftime("%Y-%m-%d")

        records = df.to_dict(orient="records")
        for rec in records:
            for key, val in list(rec.items()):
                if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
                    rec[key] = None
        return records

    @staticmethod
    def compute_calendar_ewma(
        time_series: List[Dict[str, Any]],
        half_life_days: float = 10.0,
    ) -> List[Dict[str, Any]]:
        """Computes calendar-time Exponentially Weighted Moving Average over irregular observations.

        For each observed point t_k, updates:
            alpha_k = 1 - 2^(-(t_k - t_{k-1}) / half_life_days)
            ewma_k  = alpha_k * y_k + (1 - alpha_k) * ewma_{k-1}
        Handles arbitrary missing-day gaps without distorting weights or imputing zeros.
        """
        if not time_series or half_life_days <= 0:
            return []

        parsed_by_date: Dict[date, Dict[str, Any]] = {}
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
            raw_d = item["date"]
            if isinstance(raw_d, datetime):
                d_obj = raw_d.date()
            elif isinstance(raw_d, date):
                d_obj = raw_d
            else:
                try:
                    d_obj = date.fromisoformat(str(raw_d)[:10])
                except ValueError:
                    continue
            parsed_by_date[d_obj] = {**item, "date": d_obj.isoformat(), "intensity": fval}

        if not parsed_by_date:
            return []

        out: List[Dict[str, Any]] = []
        prev_d: Optional[date] = None
        ewma_val: Optional[float] = None
        for d_obj in sorted(parsed_by_date.keys()):
            row = dict(parsed_by_date[d_obj])
            y = float(row["intensity"])
            if ewma_val is None or prev_d is None:
                ewma_val = y
            else:
                dt_days = max(1, (d_obj - prev_d).days)
                decay = 2.0 ** (-dt_days / float(half_life_days))
                ewma_val = (1.0 - decay) * y + decay * ewma_val
            prev_d = d_obj
            row["ewma"] = round(ewma_val, 2)
            out.append(row)
        return out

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

    @staticmethod
    def modified_mann_kendall_trend_test(
        values: List[Any],
        dates: Optional[List[Any]] = None,
        *,
        min_n: int = 10,
        min_span_days: int = 14,
        mcid_per_30d: float = 0.4,
    ) -> Dict[str, Any]:
        """Hamed & Rao (1998) autocorrelation-adjusted Mann-Kendall + Theil-Sen slope + MCID.

        Addresses serial autocorrelation in daily symptom tracking (which inflates naive
        Mann-Kendall false-positive trends 3-5x) and requires both statistical significance
        (p < 0.05) AND Minimum Clinically Important Difference (|slope_per_30d| >= mcid_per_30d).
        """
        paired: List[Tuple[float, float]] = []
        if dates is not None and len(dates) == len(values):
            parsed_pairs: List[Tuple[date, float]] = []
            for raw_d, raw_v in zip(dates, values):
                if raw_v is None or isinstance(raw_v, bool):
                    continue
                try:
                    fv = float(raw_v)
                except (TypeError, ValueError):
                    continue
                if math.isnan(fv) or math.isinf(fv):
                    continue
                if isinstance(raw_d, datetime):
                    d_obj = raw_d.date()
                elif isinstance(raw_d, date):
                    d_obj = raw_d
                else:
                    try:
                        d_obj = date.fromisoformat(str(raw_d)[:10])
                    except ValueError:
                        continue
                parsed_pairs.append((d_obj, fv))
            parsed_pairs.sort(key=lambda pair: pair[0])
            if not parsed_pairs:
                return {
                    "trend": "insufficient_data",
                    "p_value": 1.0,
                    "raw_p_value": 1.0,
                    "s_statistic": 0,
                    "z_score": 0.0,
                    "theil_sen_slope_per_30d": 0.0,
                    "meets_mcid": False,
                    "effective_sample_size": 0.0,
                    "span_days": 0,
                    "confidence": "low",
                }
            d0 = parsed_pairs[0][0]
            span_days = (parsed_pairs[-1][0] - d0).days
            paired = [(float((d - d0).days), v) for d, v in parsed_pairs]
        else:
            clean_v: List[float] = []
            for raw_v in values:
                if raw_v is None or isinstance(raw_v, bool):
                    continue
                try:
                    fv = float(raw_v)
                except (TypeError, ValueError):
                    continue
                if math.isnan(fv) or math.isinf(fv):
                    continue
                clean_v.append(fv)
            paired = [(float(i), v) for i, v in enumerate(clean_v)]
            span_days = max(0, len(paired) - 1)

        n = len(paired)
        if n < min_n or span_days < min_span_days:
            return {
                "trend": "insufficient_data",
                "p_value": 1.0,
                "raw_p_value": 1.0,
                "s_statistic": 0,
                "z_score": 0.0,
                "theil_sen_slope_per_30d": 0.0,
                "meets_mcid": False,
                "effective_sample_size": float(n),
                "span_days": span_days,
                "confidence": "low",
            }

        t_arr = np.array([p[0] for p in paired], dtype=float)
        y_arr = np.array([p[1] for p in paired], dtype=float)

        # Kendall's S and Theil-Sen median slope (in units per calendar day)
        s = 0
        slopes: List[float] = []
        for k in range(n - 1):
            for j in range(k + 1, n):
                dy = y_arr[j] - y_arr[k]
                if dy > 0:
                    s += 1
                elif dy < 0:
                    s -= 1
                dt = t_arr[j] - t_arr[k]
                if dt > 0:
                    slopes.append(float(dy / dt))

        sen_slope_per_day = float(np.median(slopes)) if slopes else 0.0
        slope_per_30d = round(sen_slope_per_day * 30.0, 2)

        # Standard tie-corrected variance of S
        _, counts = np.unique(y_arr, return_counts=True)
        ties_term = float(np.sum(counts * (counts - 1) * (2 * counts + 5)))
        var_s = (n * (n - 1) * (2 * n + 5) - ties_term) / 18.0
        if var_s <= 0:
            return {
                "trend": "stable",
                "p_value": 1.0,
                "raw_p_value": 1.0,
                "s_statistic": int(s),
                "z_score": 0.0,
                "theil_sen_slope_per_30d": slope_per_30d,
                "meets_mcid": False,
                "effective_sample_size": float(n),
                "span_days": span_days,
                "confidence": "low",
            }

        # Raw p-value for reference
        z_raw = ((s - 1) if s > 0 else (s + 1) if s < 0 else 0.0) / math.sqrt(var_s)
        raw_p = float(2.0 * (1.0 - stats.norm.cdf(abs(z_raw))))

        # Hamed & Rao (1998): detrend with Theil-Sen slope, rank residuals, compute significant ACF lags
        residuals = y_arr - (sen_slope_per_day * t_arr)
        ranks = stats.rankdata(residuals)
        ranks_centered = ranks - np.mean(ranks)
        denom_acf = float(np.sum(ranks_centered ** 2))
        correction_sum = 0.0
        if denom_acf > 0:
            z_crit = 1.96
            max_lag = min(n - 2, max(1, n // 3))
            for lag in range(1, max_lag + 1):
                r_lag = float(np.sum(ranks_centered[:-lag] * ranks_centered[lag:]) / denom_acf)
                # Only include statistically significant autocorrelation lags (95% CI)
                if abs(r_lag) > z_crit / math.sqrt(n):
                    correction_sum += (n - lag) * (n - lag - 1) * (n - lag - 2) * r_lag

        n_over_nstar = 1.0 + (2.0 / (n * (n - 1) * (n - 2))) * correction_sum
        n_over_nstar = max(1.0, n_over_nstar)  # Never shrink variance below iid baseline
        var_s_mod = var_s * n_over_nstar
        eff_n = round(n / n_over_nstar, 1)

        if s > 0:
            z_mod = (s - 1) / math.sqrt(var_s_mod)
        elif s < 0:
            z_mod = (s + 1) / math.sqrt(var_s_mod)
        else:
            z_mod = 0.0
        p_mod = float(2.0 * (1.0 - stats.norm.cdf(abs(z_mod))))

        meets_mcid = abs(slope_per_30d) >= mcid_per_30d
        if p_mod < 0.05 and meets_mcid:
            trend = "increasing" if s > 0 else "decreasing"
        else:
            trend = "stable"

        return {
            "trend": trend,
            "p_value": round(p_mod, 4),
            "raw_p_value": round(raw_p, 4),
            "s_statistic": int(s),
            "z_score": round(float(z_mod), 2),
            "theil_sen_slope_per_30d": slope_per_30d,
            "meets_mcid": meets_mcid,
            "effective_sample_size": eff_n,
            "span_days": span_days,
            "confidence": "high" if (p_mod < 0.01 and meets_mcid) else ("moderate" if (p_mod < 0.05 and meets_mcid) else "low"),
        }

    @staticmethod
    def apply_bh_fdr(p_values: Sequence[float], alpha: float = 0.10) -> List[Dict[str, Any]]:
        """Benjamini-Hochberg False Discovery Rate adjustment for multiple correlation tests."""
        m = len(p_values)
        if m == 0:
            return []
        indexed = sorted(enumerate(float(p) for p in p_values), key=lambda pair: pair[1])
        q_vals = [1.0] * m
        running_min = 1.0
        for rank_desc in range(m, 0, -1):
            orig_idx, p_val = indexed[rank_desc - 1]
            adj = min(running_min, (p_val * m) / rank_desc)
            running_min = min(1.0, max(0.0, adj))
            q_vals[orig_idx] = round(running_min, 4)
        return [
            {"p_value": round(float(p_values[i]), 4), "q_value": q_vals[i], "significant": q_vals[i] < alpha}
            for i in range(m)
        ]

    @staticmethod
    def wilson_lower_bound(successes: int, trials: int, z: float = 1.96) -> float:
        """Conservative Wilson score 95% CI lower bound for prevalence k / n."""
        if trials <= 0 or successes <= 0:
            return 0.0
        p = min(1.0, successes / trials)
        denom = 1.0 + (z * z) / trials
        center = p + (z * z) / (2.0 * trials)
        margin = z * math.sqrt((p * (1.0 - p) + (z * z) / (4.0 * trials)) / trials)
        return round(max(0.0, (center - margin) / denom), 4)
