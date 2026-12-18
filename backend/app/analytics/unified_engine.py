"""The unified clinical engine: one clock, one pass over the data, one output.

The engine does not replace the existing engines. It runs each exactly once against one
``PatientObservationBundle`` and assembles what they say into a single ``UnifiedClinicalState``:

  Stage 1  data quality   30-day eligibility, continuity, reliability weight R
  Stage 2  trajectory     EWMA burden, autocorrelation-corrected trend, robust shift
  Stage 3  evidence       Tier A red flags (deterministic) and the 15-condition evidence table
  Stage 4  outputs        triage evidence, alert reconciliation, a plain-language patient summary

Design rules, each with a test behind it:

* Tier A is the union of what the two legacy Tier A implementations raise, so the unified
  view can only be more sensitive than either, never less.
* The legacy differential engine's rule points are re-expressed, never recomputed, so the
  two views cannot drift apart.
* Symptom evidence is scaled by R; objective evidence and Tier A never are.
* Each stage is isolated: one failing engine degrades the state and says so, it never
  silently empties it.
* The patient summary carries words and a next step, never a probability.

Deterministic: identical bundle in, identical state out.
"""

from __future__ import annotations

import os
import dataclasses
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any, Callable, Dict, List, Mapping, Optional, Sequence, Tuple

from backend.app.analytics.anomaly import AnomalyAlertEngine
from backend.app.analytics.canonical_score import compute_canonical_symptom_score
from backend.app.analytics.cycle_predictor import predict_next_period
from backend.app.analytics.differential import DifferentialScreeningEngine
from backend.app.analytics.eligibility import (
    REQUIRED_DIAGNOSTIC_OBSERVATION_DAYS,
    evaluate_observation_eligibility,
    parse_record_date,
    parse_valid_intensity,
)
from backend.app.analytics.engine import DeterministicAnalyticsEngine
from backend.app.analytics.lab_normalizer import normalize_lab_panel
from backend.app.analytics.overview_summary import CODE_ALIASES, CORE_CANONICAL_CODES
from backend.app.analytics.patient_bundle import PatientObservationBundle
from backend.app.analytics.reliability import Reliability, compute_reliability
from backend.app.analytics.stage_estimator import estimate_stage
from backend.app.analytics.eligibility import (
    POSTMENOPAUSAL_STAGES,
    REPRODUCTIVE_OR_TRANSITION_STAGES,
    normalize_straw_stage,
)
from backend.app.clinical import evidence_fit
from backend.app.clinical.evidence_model import ConditionEvidence, evaluate_conditions
from backend.app.clinical.evidence_table import LAB_RULE_OUTS, UNIFIED_ENGINE_VERSION, UNIFIED_SCHEMA_VERSION
from backend.app.clinical.instruments import RED_FLAG_INDICATORS

TREND_WINDOW_DAYS = 90
PROBABILITY_STATUS = "uncalibrated_evidence_score"

_SEVERITY_RANK = {"emergency": 3, "urgent": 2, "warning": 1}
_SYMPTOM_NAMES = {
    "VM_HF": "Hot Flashes",
    "VM_NS": "Night Sweats",
    "SL_SQ": "Sleep Disruption",
    "PS_MD": "Mood",
    "PS_AX": "Anxiety",
    "PH_FT": "Fatigue",
}


@dataclass(frozen=True)
class EngineOptions:
    """App-wide choices about how the engine processes data (see ``services/engine_switches.py``).

    The defaults are the full model. Every switch exists so the developer console can show the
    website with one part of the engine removed, and turn it back on; the part itself never
    changes. Production keeps the defaults.
    """
    enforce_gate: bool = True
    lab_rule_out: bool = True
    lab_facts_while_paused: bool = True
    period_priors: bool = True
    stage_estimation: bool = True
    feedback_summary: bool = True
    fitted_weights: bool = True
    disabled_factors: Tuple[str, ...] = ()


@dataclass(frozen=True)
class RedFlag:
    code: str
    title: str
    severity: str
    confidence: float
    evidence: str
    recommended_action: str
    sources: Tuple[str, ...]
    recency_window_days: Optional[Dict[str, int]] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "code": self.code,
            "title": self.title,
            "severity": self.severity,
            "confidence": round(self.confidence, 1),
            "evidence": self.evidence,
            "recommended_action": self.recommended_action,
            "sources": list(self.sources),
            "recency_window_days": self.recency_window_days,
        }


@dataclass
class UnifiedClinicalState:
    schema_version: str
    engine_version: str
    patient_id: str
    as_of: date
    clock_source: str
    reliability: Reliability
    eligibility: Dict[str, Any]
    burden: Dict[str, Any]
    trends: Dict[str, Dict[str, Any]]
    robust_shift: Optional[Dict[str, Any]]
    freeze_acute_spikes: bool
    tier_a: List[RedFlag]
    conditions: List[ConditionEvidence]
    cycle: Dict[str, Any]
    stage: Dict[str, Any]
    feedback: Dict[str, Any]
    lab_audit: Dict[str, Any]
    legacy: Dict[str, Any]
    alert_reconciliation: Dict[str, Any]
    triage_evidence: Dict[str, Any]
    patient_summary: Dict[str, str]
    lab_rule_outs_while_paused: Dict[str, str] = field(default_factory=dict)
    stage_errors: Dict[str, str] = field(default_factory=dict)
    options: EngineOptions = field(default_factory=EngineOptions)

    @property
    def degraded(self) -> bool:
        return bool(self.stage_errors)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "schema_version": self.schema_version,
            "engine_version": self.engine_version,
            "patient_id": self.patient_id,
            "as_of": self.as_of.isoformat(),
            "clock_source": self.clock_source,
            "probability_status": PROBABILITY_STATUS,
            "degraded": self.degraded,
            "stage_errors": dict(self.stage_errors),
            "options": {
                "gate": self.options.enforce_gate,
                "lab_rule_out": self.options.lab_rule_out,
                "lab_facts_while_paused": self.options.lab_facts_while_paused,
                "period_priors": self.options.period_priors,
                "stage_estimation": self.options.stage_estimation,
                "feedback_summary": self.options.feedback_summary,
                "fitted_weights": self.options.fitted_weights,
                "reliability_factors_off": list(self.options.disabled_factors),
            },
            "reliability": self.reliability.to_dict(),
            "eligibility": dict(self.eligibility),
            "burden": dict(self.burden),
            "trends": {code: dict(trend) for code, trend in self.trends.items()},
            "robust_shift": dict(self.robust_shift) if self.robust_shift else None,
            "freeze_acute_spikes": self.freeze_acute_spikes,
            "tier_a": [flag.to_dict() for flag in self.tier_a],
            "conditions": [c.to_dict() for c in self.conditions],
            "cycle": dict(self.cycle),
            "stage": dict(self.stage),
            "feedback": dict(self.feedback),
            "lab_audit": dict(self.lab_audit),
            # The differential endpoint already returns the legacy results and rule records next
            # to this state, so they are not repeated here.
            "legacy": {
                k: v for k, v in self.legacy.items()
                if k not in ("differential", "rule_evaluations", "lab_only_evaluations", "lab_only_rule_outs")
            },
            "lab_rule_outs_while_paused": dict(self.lab_rule_outs_while_paused),
            "alert_reconciliation": dict(self.alert_reconciliation),
            "triage_evidence": dict(self.triage_evidence),
            "patient_summary": dict(self.patient_summary),
        }


def _isolated(stage: str, errors: Dict[str, str], fn: Callable[[], Any], default: Any) -> Any:
    """Runs one stage so a failure is reported in the state instead of sinking it."""
    try:
        return fn()
    except Exception as exc:  # noqa: BLE001 - the error text is the evidence
        errors[stage] = f"{type(exc).__name__}: {exc}"
        return default


def _core_symptom_series(records: Sequence[Dict[str, Any]], today: date) -> Dict[str, List[Tuple[date, float]]]:
    """Latest intensity per (core symptom, day) inside the trend window, in date order."""
    start = today - timedelta(days=TREND_WINDOW_DAYS - 1)
    core = set(CORE_CANONICAL_CODES)
    by_code: Dict[str, Dict[date, float]] = {}
    for rec in records:
        if not isinstance(rec, dict):
            continue
        d = parse_record_date(rec.get("date") or rec.get("assessment_date"))
        if d is None or d < start or d > today:
            continue
        raw = rec.get("question_code")
        code = CODE_ALIASES.get(str(raw).strip(), str(raw).strip()) if isinstance(raw, str) else None
        if code not in core:
            continue
        val = parse_valid_intensity(rec.get("intensity"))
        if val is None:
            continue
        by_code.setdefault(code, {})[d] = val
    return {code: sorted(days.items()) for code, days in by_code.items()}


class UnifiedClinicalEngine:
    """Evaluates one patient with every clinical engine and returns one typed state."""

    SCHEMA_VERSION = UNIFIED_SCHEMA_VERSION
    VERSION = UNIFIED_ENGINE_VERSION

    _FIT_CACHE: Dict[str, Any] = {}

    @classmethod
    def _fit(cls) -> Optional[Dict[str, Any]]:
        """The fitted-weights file named by the switches, re-read when it changes on disk."""
        from backend.app.services import engine_switches

        path = engine_switches.current().get("fitted_weights") or None
        if not path:
            return None
        try:
            modified = os.path.getmtime(path)
        except OSError:
            return None
        cached = cls._FIT_CACHE.get(path)
        if not cached or cached[0] != modified:
            cls._FIT_CACHE[path] = (modified, evidence_fit.load(path))
        return cls._FIT_CACHE[path][1]

    @classmethod
    def evaluate_patient(
        cls,
        bundle: PatientObservationBundle,
        *,
        open_alerts: Optional[Sequence[Any]] = None,
        feedback: Optional[Dict[str, Any]] = None,
        options: Optional[EngineOptions] = None,
    ) -> UnifiedClinicalState:
        """Evaluates the bundle. ``open_alerts`` (AnomalyAlert rows or dicts) enables the
        read-only reconciliation of alerts that current evidence no longer supports.
        ``feedback`` is the clinician-feedback summary reported alongside (never applied here).
        ``options`` turns parts of the engine on or off; the default is the full model."""
        options = options or EngineOptions()
        today = bundle.as_of
        records = list(bundle.daily_records)
        errors: Dict[str, str] = {}

        eligibility: Dict[str, Any] = _isolated(
            "eligibility",
            errors,
            lambda: evaluate_observation_eligibility(records, today=today),
            {"gate_count_observation_days": 0, "valid_observation_days": 0},
        )
        lifetime = (
            bundle.lifetime_complete_days
            if bundle.lifetime_complete_days is not None
            else int(eligibility.get("gate_count_observation_days") or 0)
        )

        reliability: Reliability = _isolated(
            "reliability",
            errors,
            lambda: compute_reliability(
                records, today=today, lifetime_complete_days=lifetime, disabled=options.disabled_factors
            ),
            compute_reliability([], today=today, lifetime_complete_days=0),
        )
        if not options.enforce_gate:
            reliability = dataclasses.replace(
                reliability, gate="open", gate_reason="The 30-day gate is switched off.", r=reliability.reliability_score
            )

        burden: Dict[str, Any] = _isolated(
            "burden",
            errors,
            lambda: compute_canonical_symptom_score(records, today=today, lifetime_complete_days=lifetime),
            {"score": None, "status": "unavailable"},
        )

        def trend_stage() -> Dict[str, Dict[str, Any]]:
            out: Dict[str, Dict[str, Any]] = {}
            for code, pairs in sorted(_core_symptom_series(records, today).items()):
                values = [v for _, v in pairs]
                dates = [d for d, _ in pairs]
                result = DeterministicAnalyticsEngine.modified_mann_kendall_trend_test(values, dates)
                out[code] = {
                    "name": _SYMPTOM_NAMES.get(code, code),
                    "trend": result["trend"],
                    "p_value": result["p_value"],
                    "meets_mcid": result["meets_mcid"],
                    "theil_sen_slope_per_30d": result["theil_sen_slope_per_30d"],
                    "assessed_days": len(values),
                }
            return out

        trends = _isolated("trends", errors, trend_stage, {})

        kwargs = dict(
            patient_age=bundle.patient_age,
            straw_stage=bundle.straw_stage,
            daily_records=records,
            bleeding_records=bundle.bleeding_records,
            verified_labs=bundle.verified_labs,
            total_recorded_days=lifetime,
            amenorrhea_days=bundle.amenorrhea_days,
            today=today,
            lab_observations=bundle.lab_observations,
            surgical_history=bundle.surgical_history,
            active_medications=bundle.active_medications,
        )

        differential: List[Dict[str, Any]] = []
        diff_ctx: Dict[str, Any] = {}

        def differential_stage() -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
            return DifferentialScreeningEngine.evaluate_patient_differential_with_context(
                **kwargs, force_tier_b=not options.enforce_gate
            )

        differential, diff_ctx = _isolated(
            "differential", errors, differential_stage, ([], {"tier_executed": "A_only", "rule_evaluations": []})
        )
        freeze_acute_spikes = bool((diff_ctx.get("continuity") or {}).get("freeze_acute_spikes", False))

        # The alert engine is what writes AnomalyAlert rows in production; the unified view
        # reports what it would raise now so both can be compared on the same clock.
        alerts: List[Dict[str, Any]] = _isolated(
            "alerts",
            errors,
            lambda: AnomalyAlertEngine.check_for_anomalies(
                patient_id=bundle.patient_id, doctor_id=None, doctor_name=None, **kwargs
            ),
            [],
        )

        def shift_stage() -> Optional[Dict[str, Any]]:
            # Same gate as the legacy alert engine: maturity plus no post-pause freeze.
            if lifetime < REQUIRED_DIAGNOSTIC_OBSERVATION_DAYS or freeze_acute_spikes:
                return None
            return AnomalyAlertEngine._detect_recent_symptom_spike(records, today=today)

        robust_shift = _isolated("robust_shift", errors, shift_stage, None)

        cycle: Dict[str, Any] = _isolated(
            "cycle",
            errors,
            lambda: predict_next_period(
                bleeding_records=bundle.bleeding_records,
                straw_stage=bundle.straw_stage,
                patient_age=bundle.patient_age,
                surgical_history=bundle.surgical_history,
                active_medications=bundle.active_medications,
                amenorrhea_days=bundle.amenorrhea_days,
                today=today,
            ),
            {"status": "unavailable", "is_applicable": True},
        )

        lab_panel: Dict[str, Any] = _isolated(
            "labs",
            errors,
            lambda: normalize_lab_panel(
                verified_labs=bundle.verified_labs,
                lab_observations=bundle.lab_observations,
                today=today,
            ),
            {"active": {}, "expired": [], "aging": [], "rcv_alerts": [], "conversions": []},
        )

        tier_a = _isolated("tier_a", errors, lambda: cls._collect_tier_a(differential, diff_ctx, alerts), [])
        tier_a_codes = {flag.code for flag in tier_a}
        tier_b_executed = str(diff_ctx.get("tier_executed")) == "A+B" or not options.enforce_gate
        # The Tier A bleeding rule lives under the hyperplasia code in the differential engine.
        condition_tier_a_codes = tier_a_codes | ({"ENDOMETRIAL_HYPERPLASIA"} if "RED_PMB" in tier_a_codes else set())

        stage = _isolated(
            "stage",
            errors,
            lambda: estimate_stage(
                bleeding_records=bundle.bleeding_records,
                patient_age=bundle.patient_age,
                surgical_history=bundle.surgical_history,
                active_medications=bundle.active_medications,
                lab_observations=bundle.lab_observations,
                reported_stage=bundle.straw_stage,
                amenorrhea_days=bundle.amenorrhea_days,
                today=today,
            ),
            {"data_stage": None, "confidence": "none", "agreement": "not_estimable", "periods_stopped": None},
        )
        if not options.stage_estimation:
            stage = {
                "data_stage": None, "stage_label": None, "confidence": "none", "applicability": "switched_off",
                "basis": [], "notes": ["Stage estimation is switched off."], "reported_stage": bundle.straw_stage or None,
                "agreement": "not_estimable", "periods_stopped": None, "poi_suspected": False,
                "fsh": {"values": [], "elevated_on_two_occasions": False},
                "evidence": {"episodes_detected": 0, "cycle_intervals": [], "largest_consecutive_difference_days": 0,
                             "amenorrhea_days": bundle.amenorrhea_days, "skips_of_60_days_or_more": 0},
            }
        # Period-status priors: from the derived stage when the data can say, else from the
        # stage on the profile.
        periods_stopped = stage.get("periods_stopped")
        if periods_stopped is None:
            reported = normalize_straw_stage(bundle.straw_stage)
            if reported in POSTMENOPAUSAL_STAGES:
                periods_stopped = True
            elif reported in REPRODUCTIVE_OR_TRANSITION_STAGES:
                periods_stopped = False
        if not options.period_priors:
            periods_stopped = None

        # Symptom screening paused or locked: the lab evidence is still a fact, so the same rules
        # are evaluated once more without the gate and only their lab evidence is used.
        lab_only_evaluations: List[Dict[str, Any]] = []
        lab_only_rule_outs: Dict[str, str] = {}
        effective_suppressed = dict(diff_ctx.get("suppressed_rules") or {})
        if not options.lab_rule_out:
            effective_suppressed = {code: reason for code, reason in effective_suppressed.items() if code not in LAB_RULE_OUTS}
        if not tier_b_executed and options.lab_facts_while_paused:
            _, ungated = _isolated(
                "lab_only",
                errors,
                lambda: DifferentialScreeningEngine.evaluate_patient_differential_with_context(**kwargs, force_tier_b=True),
                ({}, {}),
            )
            lab_only_evaluations = list(ungated.get("rule_evaluations") or [])
            for code, reason in (ungated.get("suppressed_rules") or {}).items():
                if code in LAB_RULE_OUTS and options.lab_rule_out:
                    effective_suppressed.setdefault(code, reason)
                    lab_only_rule_outs[code] = reason

        conditions = _isolated(
            "conditions",
            errors,
            lambda: evaluate_conditions(
                diff_ctx.get("rule_evaluations") or [],
                suppressed_rules=effective_suppressed,
                gate=reliability.gate,
                gate_reason=reliability.gate_reason,
                r=reliability.r,
                reporting_bias_suspected=reliability.reporting_bias_suspected,
                tier_b_executed=tier_b_executed,
                patient_age=bundle.patient_age,
                tier_a_codes=condition_tier_a_codes,
                periods_stopped=periods_stopped,
                fit=cls._fit() if options.fitted_weights else None,
                lab_only_evaluations=lab_only_evaluations,
            ),
            [],
        )

        reconciliation = _isolated(
            "alert_reconciliation",
            errors,
            lambda: cls._reconcile_alerts(open_alerts, differential, diff_ctx),
            {"open_alerts_considered": 0, "recommended_resolutions": []},
        )

        state = UnifiedClinicalState(
            schema_version=cls.SCHEMA_VERSION,
            engine_version=cls.VERSION,
            patient_id=bundle.patient_id,
            as_of=today,
            clock_source=bundle.clock_source,
            reliability=reliability,
            eligibility={
                key: eligibility.get(key)
                for key in (
                    "gate_count_observation_days",
                    "valid_observation_days",
                    "prospective_valid_observation_days",
                    "backfilled_valid_observation_days",
                    "incomplete_observation_days",
                    "days_remaining",
                    "progress_pct",
                    "is_eligible",
                    "eligibility_status",
                )
            },
            burden=burden,
            trends=trends,
            robust_shift=robust_shift,
            freeze_acute_spikes=bool(
                (diff_ctx.get("continuity") or {}).get("freeze_acute_spikes", False)
            ),
            tier_a=tier_a,
            conditions=conditions,
            cycle=cycle,
            stage=stage,
            feedback=dict(feedback or {}) if options.feedback_summary else {},
            lab_rule_outs_while_paused=dict(lab_only_rule_outs),
            lab_audit={
                "active": lab_panel.get("active", {}),
                "expired": lab_panel.get("expired", []),
                "aging": lab_panel.get("aging", []),
                "rcv_alerts": lab_panel.get("rcv_alerts", []),
                "conversions": lab_panel.get("conversions", []),
            },
            legacy={
                "screening_gate": diff_ctx.get("screening_gate", reliability.gate),
                "gate_reason": diff_ctx.get("gate_reason", reliability.gate_reason),
                "tier_executed": diff_ctx.get("tier_executed", "A_only"),
                "suppressed_rules": diff_ctx.get("suppressed_rules", {}),
                "suggested_workups": diff_ctx.get("suggested_workups", []),
                "confounder_notes": diff_ctx.get("confounder_notes", []),
                "rule_evaluations": diff_ctx.get("rule_evaluations", []),
                "lab_only_evaluations": lab_only_evaluations,
                "lab_only_rule_outs": lab_only_rule_outs,
                "differential": differential,
                "alerts": alerts,
            },
            alert_reconciliation=reconciliation,
            triage_evidence={},
            patient_summary={},
            stage_errors=errors,
            options=options,
        )
        state.triage_evidence = cls._triage_evidence(state)
        state.patient_summary = cls._patient_summary(state)
        return state

    # -------------------------------------------------------------------
    # Tier A
    # -------------------------------------------------------------------
    @classmethod
    def _collect_tier_a(
        cls,
        differential: Sequence[Dict[str, Any]],
        diff_ctx: Mapping[str, Any],
        alerts: Sequence[Dict[str, Any]],
    ) -> List[RedFlag]:
        """Unions the two legacy Tier A implementations, keeping the most severe reading.

        The legacy engines disagree on one window: the alert engine raises postmenopausal
        bleeding within 30 days, the differential engine's Tier A within 90. Both are reported
        with their source and window so a clinician can settle the constant in one place.
        """
        found: Dict[str, Dict[str, Any]] = {}

        def raise_flag(code: str, **fields: Any) -> None:
            entry = found.setdefault(
                code, {"sources": [], "severity": "warning", "confidence": 0.0, "evidence": "", "recommended_action": ""}
            )
            if fields["source"] not in entry["sources"]:
                entry["sources"].append(fields["source"])
            strictly_more_severe = _SEVERITY_RANK.get(fields.get("severity"), 0) > _SEVERITY_RANK.get(entry["severity"], 0)
            if strictly_more_severe:
                entry["severity"] = fields["severity"]
            if float(fields.get("confidence") or 0.0) > float(entry["confidence"]):
                entry["confidence"] = float(fields["confidence"])
            # The alert engine's text names the evidence; it is kept unless the other
            # implementation is strictly more severe.
            if strictly_more_severe or not entry["evidence"]:
                if fields.get("evidence"):
                    entry["evidence"] = fields["evidence"]
                if fields.get("recommended_action"):
                    entry["recommended_action"] = fields["recommended_action"]

        for alert in alerts:
            if str(alert.get("trigger_type") or "").lower() != "red_flag":
                continue
            code = str(alert.get("condition_code") or "")
            if code in RED_FLAG_INDICATORS:
                raise_flag(
                    code,
                    source="anomaly_alert_engine",
                    severity=str(alert.get("severity_level") or "warning").lower(),
                    confidence=float(alert.get("confidence_score") or 0.0),
                    evidence=str(alert.get("description") or ""),
                    recommended_action=str(alert.get("recommended_action") or ""),
                )

        for ev in diff_ctx.get("rule_evaluations") or []:
            if not ev.get("is_tier_a") or ev.get("condition_code") != "ENDOMETRIAL_HYPERPLASIA":
                continue
            total = float(ev.get("total") or 0.0)
            raise_flag(
                "RED_PMB",
                source="differential_tier_a",
                severity="emergency" if total >= 90.0 else "warning",
                confidence=total,
                evidence="Postmenopausal bleeding or spotting (differential Tier A rule).",
                recommended_action=RED_FLAG_INDICATORS["RED_PMB"]["advisory"],
            )

        flags: List[RedFlag] = []
        for code, entry in found.items():
            windows: Optional[Dict[str, int]] = None
            if code == "RED_PMB":
                windows = {
                    "anomaly_alert_engine": AnomalyAlertEngine.PMB_ALERT_RECENCY_DAYS,
                    "differential_tier_a": 90,
                }
            flags.append(
                RedFlag(
                    code=code,
                    title=RED_FLAG_INDICATORS[code]["title"],
                    severity=entry["severity"],
                    confidence=float(entry["confidence"]),
                    evidence=entry.get("evidence", ""),
                    recommended_action=entry.get("recommended_action", RED_FLAG_INDICATORS[code]["advisory"]),
                    sources=tuple(sorted(entry["sources"])),
                    recency_window_days=windows,
                )
            )
        flags.sort(key=lambda f: (-_SEVERITY_RANK.get(f.severity, 0), -f.confidence, f.code))
        return flags

    # -------------------------------------------------------------------
    # Alert reconciliation (read-only)
    # -------------------------------------------------------------------
    @classmethod
    def _reconcile_alerts(
        cls,
        open_alerts: Optional[Sequence[Any]],
        differential: Sequence[Dict[str, Any]],
        diff_ctx: Mapping[str, Any],
    ) -> Dict[str, Any]:
        """Applies the legacy resolver that was written but never called.

        Only chronic disease-pattern alerts are ever candidates: Tier A and statistical
        alerts stay open until a clinician closes them. This produces a recommendation; it
        does not write to the database.
        """
        if not open_alerts:
            return {"open_alerts_considered": 0, "recommended_resolutions": []}
        suppressed_rules = diff_ctx.get("suppressed_rules") or {}
        resolutions = AnomalyAlertEngine.evaluate_alert_resolutions(list(open_alerts), list(differential), suppressed_rules)
        marked = []
        for item in resolutions:
            # Two very different recommendations share one list. A fresh normal lab is objective
            # evidence and may be applied automatically. "Confidence dropped" only means today's
            # logs no longer show the pattern (a lab may simply have expired), so it is reported
            # for a clinician and never written without one.
            item["basis"] = "lab_rule_out" if item.get("condition_code") in suppressed_rules else "confidence_drop"
            marked.append(item)
        return {
            "open_alerts_considered": len(open_alerts),
            "recommended_resolutions": marked,
            "policy": "Only lab rule-outs are applied automatically. Confidence-drop and Tier A alerts stay open for a clinician.",
        }

    # -------------------------------------------------------------------
    # Outputs
    # -------------------------------------------------------------------
    @staticmethod
    def _triage_evidence(state: UnifiedClinicalState) -> Dict[str, Any]:
        """What a triage service may read from this state; it does not assign a tier."""
        def codes(status: str) -> List[str]:
            return [c.code for c in state.conditions if c.status == status]

        actionable = [c for c in state.conditions if c.status in ("screening_pattern", "confirmed_by_test", "possible_pattern")]
        # Ranked by the patient's own evidence, not by the prior-anchored score, so a common
        # condition does not outrank a strongly supported one merely because it is common.
        top = max(actionable, key=lambda c: (c.evidence_logit, c.p, c.code), default=None)
        max_severity = None
        if state.tier_a:
            max_severity = max((f.severity for f in state.tier_a), key=lambda s: _SEVERITY_RANK.get(s, 0))
        return {
            "tier_a_present": bool(state.tier_a),
            "tier_a_max_severity": max_severity,
            "tier_a_codes": [f.code for f in state.tier_a],
            "tier_a_recency_days": {
                f.code: max(f.recency_window_days.values()) if f.recency_window_days else AnomalyAlertEngine.ACUTE_RECENCY_DAYS
                for f in state.tier_a
            },
            "screening_pattern_codes": codes("screening_pattern"),
            "possible_pattern_codes": codes("possible_pattern"),
            "confirmed_by_test_codes": codes("confirmed_by_test"),
            "ruled_out_codes": codes("ruled_out_for_now"),
            "testing_recommended_codes": [c.code for c in state.conditions if c.testing_recommended],
            "stale_alert_codes": sorted({r.get("condition_code") for r in state.alert_reconciliation.get("recommended_resolutions", []) if r.get("condition_code")}),
            "robust_shift_present": state.robust_shift is not None,
            "robust_shift_symptom": state.robust_shift.get("symptom_code") if state.robust_shift else None,
            "data_stage": state.stage.get("data_stage"),
            "stage_agreement": state.stage.get("agreement"),
            "stage_disagreement": state.stage.get("agreement") in ("adjacent", "disagree"),
            "poi_suspected": bool(state.stage.get("poi_suspected")),
            "continuity_state": state.reliability.continuity_state,
            "gate": state.reliability.gate,
            "reliability_score": state.reliability.reliability_score,
            "top_condition": top.code if top else None,
        }

    @classmethod
    def _patient_summary(cls, state: UnifiedClinicalState) -> Dict[str, str]:
        """Plain words and a next step. Never a number and never a probability."""
        if "tier_a" in state.stage_errors:
            return {
                "key": "safety_check_incomplete",
                "headline": "We couldn't complete today's safety check.",
                "message": "Please contact your care team if anything feels urgent, and try again later.",
            }
        if state.tier_a:
            top = state.tier_a[0]
            return {
                "key": "urgent_contact_care_team",
                "headline": "Please contact your care team promptly.",
                "message": top.recommended_action,
            }
        gate = state.reliability.gate
        if gate == "locked":
            counted = state.reliability.gate_count_days
            return {
                "key": "keep_logging",
                "headline": "Keep logging to unlock pattern screening.",
                "message": f"{counted} of {state.reliability.gate_required_days} qualifying days recorded so far.",
            }
        if gate == "paused":
            return {
                "key": "logging_paused",
                "headline": "Pattern screening is paused until logging is more regular.",
                "message": state.reliability.gate_reason or "A few regular check-ins will resume it.",
            }
        patterns = [c.name for c in state.conditions if c.status == "screening_pattern"]
        if patterns:
            return {
                "key": "pattern_to_discuss",
                "headline": "We noticed a pattern worth discussing with your clinician.",
                "message": "It relates to: " + ", ".join(patterns) + ".",
            }
        tests = [c.name for c in state.conditions if c.testing_recommended]
        if tests:
            return {
                "key": "test_worth_discussing",
                "headline": "A simple lab test could explain some of what you're feeling.",
                "message": "Ask your clinician about: " + ", ".join(tests) + ".",
            }
        return {
            "key": "tracking_on_track",
            "headline": "Your logs look steady right now.",
            "message": "Keep logging so the picture stays current.",
        }
