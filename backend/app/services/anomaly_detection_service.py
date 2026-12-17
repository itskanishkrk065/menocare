"""Clinical Trend Anomaly Detection Service.

Analyzes longitudinal patient data, establishes individual historical baselines,
handles irregular check-ins without imputing missing data as zero, distinguishes
isolated spikes from persistent clinical changes, and provides evidence-backed flags.
"""

import math
import statistics
from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Optional, Any
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from backend.app.models import (
    ClinicalTrendAnomaly, Assessment, Response, BleedingRecord, PatientProfile
)
from backend.app.analytics.anomaly import AnomalyAlertEngine
from backend.app.analytics.eligibility import is_backfilled_completion
from backend.app.analytics.overview_summary import (
    CODE_ALIASES,
    NON_SYMPTOM_CORE_CODES,
    SYMPTOM_CATALOG,
)


def _is_non_symptom_code(code: str) -> bool:
    """Returns True for bleeding/adaptive/MRS metadata codes that are not daily symptom intensities."""
    return code in NON_SYMPTOM_CORE_CODES or code.startswith(("ADAPT_", "MRS_"))


def _display_name_for_code(code: str) -> str:
    """Maps canonical core and rotating symptom codes to human-readable labels."""
    meta = SYMPTOM_CATALOG.get(code)
    if meta:
        return meta["name"]
    return code.replace("CORE_", "").replace("ROT_", "").replace("_", " ").title()


class AnomalyDetectionService:
    """Interpretable statistical anomaly detection engine for longitudinal symptom trajectories."""

    DETECTION_VERSION: str = "robust_mad_v3"
    MIN_OBSERVATION_DAYS: int = 30  # Mandatory 30-day buffer before statistical anomaly detection
    MIN_BASELINE_WINDOW_DAYS: int = 14  # Minimum baseline observations inside bounded comparison window
    MAX_BASELINE_LOOKBACK_DAYS: int = 60  # Never fall back to stale >60-day historical baselines
    MAX_RECENCY_DAYS: int = 7  # Latest observation must be within 7 days of detection_date
    MAX_CONSECUTIVE_GAP_DAYS: int = 4  # Max calendar gap between consecutive entries for sustained shift
    MAX_RECENT_CLUSTER_SPAN_DAYS: int = 5  # Max total span across recent 3-day cluster
    DEDUP_COOLDOWN_DAYS: int = 7

    @classmethod
    def calculate_baseline(cls, values: List[float]) -> Dict[str, Any]:
        """Calculates baseline statistics on observed days only. Does NOT impute missing days as zero."""
        if not values:
            return {"mean": 0.0, "std_dev": 0.0, "sample_count": 0, "non_zero_count": 0}

        n = len(values)
        mean_val = sum(values) / n
        if n > 1:
            variance = sum((x - mean_val) ** 2 for x in values) / (n - 1)
            std_dev = math.sqrt(variance)
        else:
            std_dev = 0.0

        non_zeros = sum(1 for x in values if x > 0)

        return {
            "mean": round(mean_val, 2),
            "std_dev": round(std_dev, 2),
            "sample_count": n,
            "non_zero_count": non_zeros,
        }

    @classmethod
    def evaluate_symptom_anomalies(
        cls,
        patient_id: str,
        daily_records: List[Dict[str, Any]],
        detection_date: date,
        comparison_period_days: int = 30,
    ) -> List[Dict[str, Any]]:
        """Scans daily records for persistent shifts or acute statistical spikes.

        Distinguishes:
        - Persistent change: Elevated severity (delta >= 1.5) sustained for >=3 consecutive
          calendar-spaced observations (<= 4 days apart) with recent_avg >= 2.5.
        - Acute spike: Severe recent jump (intensity >= 3 and delta >= 2.5).
        """
        anomalies: List[Dict[str, Any]] = []
        detection_iso = detection_date.isoformat()

        # Group valid symptom responses by canonical code & date (same-day dedup keeps latest)
        by_symptom_date: Dict[str, Dict[str, Dict[str, Any]]] = {}
        distinct_dates = set()

        for rec in daily_records:
            raw_d = rec.get("date")
            raw_code = rec.get("question_code")
            raw_intensity = rec.get("intensity")

            if not raw_d or not raw_code:
                continue
            if _is_non_symptom_code(str(raw_code)):
                continue
            if raw_intensity is None or isinstance(raw_intensity, bool):
                continue
            try:
                intensity_val = float(raw_intensity)
            except (TypeError, ValueError):
                continue

            if isinstance(raw_d, datetime):
                d_str = raw_d.date().isoformat()
            elif isinstance(raw_d, date):
                d_str = raw_d.isoformat()
            else:
                d_str = str(raw_d)[:10]

            try:
                parsed_d = date.fromisoformat(d_str)
            except ValueError:
                continue

            # Ignore future-dated records and backfilled (>72h late) records for acute trend anomalies
            if d_str > detection_iso:
                continue
            if is_backfilled_completion(parsed_d, rec.get("completed_at")):
                continue

            canonical_code = CODE_ALIASES.get(str(raw_code), str(raw_code))
            distinct_dates.add(d_str)
            by_symptom_date.setdefault(canonical_code, {})[d_str] = {
                **rec,
                "date": d_str,
                "parsed_date": parsed_d,
                "intensity": intensity_val,
            }

        # Check total recorded observation days
        if len(distinct_dates) < cls.MIN_OBSERVATION_DAYS:
            # Insufficient baseline data: do not fabricate false-positive anomalies
            return []

        # Bounded baseline window cutoff (at least comparison_period_days, capped at MAX_BASELINE_LOOKBACK_DAYS)
        lookback_days = min(cls.MAX_BASELINE_LOOKBACK_DAYS, max(comparison_period_days, 30))
        cutoff_date = (detection_date - timedelta(days=lookback_days)).isoformat()

        for code, date_map in by_symptom_date.items():
            entries = [date_map[d] for d in sorted(date_map.keys())]
            if len(entries) < cls.MIN_OBSERVATION_DAYS:
                continue

            # Separate baseline period from recent window (last 3 observations)
            recent_entries = entries[-3:]

            # Recency safeguard: latest observation must be within <= 7 days of detection_date
            latest_entry_date: date = recent_entries[-1]["parsed_date"]
            if (detection_date - latest_entry_date).days > cls.MAX_RECENCY_DAYS:
                continue

            # Bounded baseline only: NEVER silently fall back to stale 4-month-old entries
            baseline_entries = [e for e in entries[:-3] if e["date"] >= cutoff_date]
            if len(baseline_entries) < cls.MIN_BASELINE_WINDOW_DAYS:
                continue

            baseline_values = [float(e["intensity"]) for e in baseline_entries]
            recent_values = [float(e["intensity"]) for e in recent_entries]

            baseline_stats = cls.calculate_baseline(baseline_values)
            mean_b = baseline_stats["mean"]
            std_b = baseline_stats["std_dev"]
            recent_avg = sum(recent_values) / len(recent_values)
            delta = recent_avg - mean_b

            # Robust Median + MAD modified z-score shared with AnomalyAlertEngine
            robust = AnomalyAlertEngine._robust_spike_metrics(baseline_values, recent_values)
            if robust is None:
                continue
            b_med, r_med, r_delta, mod_z = robust
            baseline_stats["median"] = round(b_med, 2)

            sym_name = _display_name_for_code(code)

            # Verify calendar spacing for persistent shift (<= 4d step gap and <= 5d cluster span)
            recent_dates = [e["parsed_date"] for e in recent_entries]
            cluster_span = (recent_dates[-1] - recent_dates[0]).days if len(recent_dates) >= 2 else 0
            is_calendar_consecutive = (
                len(recent_dates) >= 3
                and cluster_span <= cls.MAX_RECENT_CLUSTER_SPAN_DAYS
                and all(
                    (recent_dates[i] - recent_dates[i - 1]).days <= cls.MAX_CONSECUTIVE_GAP_DAYS
                    for i in range(1, len(recent_dates))
                )
            )

            # 1. PERSISTENT SHIFT: elevated severity sustained across >=3 clustered observations
            is_sustained_elevation = (
                is_calendar_consecutive
                and all(v >= (mean_b + 1.5) for v in recent_values)
                and recent_avg >= 2.5
                and mod_z >= AnomalyAlertEngine.SPIKE_MIN_MODIFIED_Z
            )

            if is_sustained_elevation:
                z_score = round((recent_avg - mean_b) / std_b, 2) if std_b > 0 else None
                anomalies.append({
                    "patient_id": patient_id,
                    "observation_type": f"{code.lower()}_persistent_elevation",
                    "detection_date": detection_date,
                    "comparison_period_days": comparison_period_days,
                    "historical_baseline": {
                        **baseline_stats,
                        "observation_frequency_days": len(distinct_dates),
                    },
                    "current_observation": {
                        "observed_recent_mean": round(recent_avg, 2),
                        "observed_recent_median": round(r_med, 2),
                        "delta": round(delta, 2),
                        "z_score": z_score,
                        "modified_z": round(mod_z, 2),
                        "consecutive_elevated_days": len(recent_values),
                        "is_persistent": True,
                    },
                    "detection_method_version": cls.DETECTION_VERSION,
                    "reason_for_flagging": (
                        f"Sustained elevation in {sym_name}: average severity escalated from historical "
                        f"baseline of {mean_b:.1f} to {recent_avg:.1f} (+{delta:.1f} delta) across "
                        f"{len(recent_values)} consecutive check-ins."
                    ),
                    "relevant_source_records": [
                        {"date": e["date"], "intensity": e["intensity"], "code": code}
                        for e in recent_entries
                    ],
                })
            # 2. SUSTAINED 2-DAY ESCALATION (eliminates single-day isolated spike false positives)
            elif (
                len(recent_entries) >= 2
                and (recent_dates[-1] - recent_dates[-2]).days <= cls.MAX_CONSECUTIVE_GAP_DAYS
                and recent_values[-1] >= 3.0
                and recent_values[-2] >= 3.0
                and r_delta >= AnomalyAlertEngine.SPIKE_MIN_DELTA
                and mod_z >= AnomalyAlertEngine.SPIKE_MIN_MODIFIED_Z
            ):
                two_day_avg = round((recent_values[-1] + recent_values[-2]) / 2.0, 2)
                anomalies.append({
                    "patient_id": patient_id,
                    "observation_type": f"{code.lower()}_acute_escalation",
                    "detection_date": detection_date,
                    "comparison_period_days": comparison_period_days,
                    "historical_baseline": baseline_stats,
                    "current_observation": {
                        "observed_value": two_day_avg,
                        "delta": round(two_day_avg - mean_b, 2),
                        "modified_z": round(mod_z, 2),
                        "is_persistent": False,
                    },
                    "detection_method_version": cls.DETECTION_VERSION,
                    "reason_for_flagging": (
                        f"Sustained 2-day escalation in {sym_name}: averaged {two_day_avg:.1f}/4 across "
                        f"{recent_entries[-2]['date']} and {recent_entries[-1]['date']} "
                        f"(baseline median: {b_med:.1f}, modified z: {mod_z:.1f})."
                    ),
                    "relevant_source_records": [
                        {"date": e["date"], "intensity": e["intensity"], "code": code}
                        for e in recent_entries[-2:]
                    ],
                })

        return anomalies

    @classmethod
    async def scan_and_persist_anomalies(
        cls,
        db: AsyncSession,
        patient_id: str,
        detection_date: date,
        doctor_id: Optional[str] = None,
    ) -> List[ClinicalTrendAnomaly]:
        """Runs longitudinal scan and persists any new non-duplicate anomalies."""
        # 1. Fetch historical responses up to detection_date in chronological order
        res = await db.execute(
            select(Response, Assessment.assessment_date)
            .join(Assessment, Response.assessment_id == Assessment.id)
            .where(
                Assessment.patient_id == patient_id,
                Assessment.assessment_date <= detection_date,
            )
            .order_by(Assessment.assessment_date.asc(), Assessment.completed_at.asc())
        )
        all_res = res.all()
        daily_records = [
            {
                "question_code": r.Response.question_code,
                "intensity": r.Response.intensity,
                "date": r.assessment_date.isoformat() if hasattr(r.assessment_date, "isoformat") else str(r.assessment_date),
            }
            for r in all_res
        ]

        detected = cls.evaluate_symptom_anomalies(patient_id, daily_records, detection_date)
        persisted: List[ClinicalTrendAnomaly] = []
        cooldown_cutoff = detection_date - timedelta(days=cls.DEDUP_COOLDOWN_DAYS)

        for item in detected:
            # 7-day cooldown across unreviewed, acknowledged, dismissed, and action_taken states:
            # - prevents dismissed false positives from immediately re-spamming
            # - allows genuinely new shifts >7 days later to fire instead of being permanently blocked
            existing = await db.execute(
                select(ClinicalTrendAnomaly).where(
                    ClinicalTrendAnomaly.patient_id == patient_id,
                    ClinicalTrendAnomaly.observation_type == item["observation_type"],
                    ClinicalTrendAnomaly.detection_date >= cooldown_cutoff,
                    ClinicalTrendAnomaly.detection_date <= detection_date,
                    ClinicalTrendAnomaly.status.in_(["unreviewed", "acknowledged", "dismissed", "action_taken"]),
                )
            )
            if not existing.scalars().first():
                anomaly_obj = ClinicalTrendAnomaly(
                    patient_id=patient_id,
                    doctor_id=doctor_id,
                    observation_type=item["observation_type"],
                    detection_date=item["detection_date"],
                    comparison_period_days=item["comparison_period_days"],
                    historical_baseline=item["historical_baseline"],
                    current_observation=item["current_observation"],
                    detection_method_version=item["detection_method_version"],
                    reason_for_flagging=item["reason_for_flagging"],
                    relevant_source_records=item["relevant_source_records"],
                    status="unreviewed",
                )
                db.add(anomaly_obj)
                persisted.append(anomaly_obj)

        if persisted:
            await db.commit()

        return persisted
