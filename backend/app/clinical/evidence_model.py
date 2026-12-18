"""The unified evidence model: prior + symptom + objective + rule-out, added in log-odds.

For each of the 15 screening conditions the model writes the log-odds of the condition as an
exact sum of readable terms:

    logit P(C) = logit(prior) + R * symptom + objective + lab_rule_out

* prior       prevalence from the knowledge table, with its source.
* symptom     the condition's symptom evidence from the legacy rules, scaled by the reliability
              weight R. Legacy points pass through a saturating curve, so each further point
              adds less than the one before: correlated symptoms (night sweats, broken sleep,
              fatigue, low mood) cannot compound without limit. Patient notes are already
              fused into this term by the legacy rules, so they are never counted twice.
* objective   lab and test evidence from the legacy rules. Never discounted by R.
* lab         a fresh normal lab that rules the condition out (a negative term).

Because the terms are added, the attribution is exact by construction. Every condition also
reports a band: the same evidence evaluated at the patient's R and at full trust (R = 1).
When the log is thin the band is wide, so the uncertainty is derived rather than labelled.

Status is decided by what kind of condition it is. For a test-defined condition the test
answers the question and symptoms only ask whether to test. For a symptom-pattern condition
the evidence decides. Tier A is reported, never scored. The outputs are evidence scores on a
probability scale, not calibrated probabilities (see the knowledge table).
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Dict, Iterable, List, Mapping, Optional, Tuple

from backend.app.clinical.evidence_table import (
    CONDITION_KINDS,
    CONDITION_SPECS,
    CONFIRMED_BY_TEST_MIN_OBJECTIVE_POINTS,
    LAB_RULE_OUTS,
    OBJECTIVE_CEILING_LOGIT,
    OBJECTIVE_SCALE_POINTS,
    POSSIBLE_PATTERN_MIN_EVIDENCE_LOGIT,
    RULE_OUT_LOGIT,
    STRONG_PATTERN_MIN_EVIDENCE_LOGIT,
    SYMPTOM_CEILING_LOGIT,
    SYMPTOM_SCALE_POINTS,
    TEST_DEFINED,
    TESTING_RECOMMENDED_MIN_PRE_TEST_P,
)
from backend.app.clinical import evidence_fit
from backend.app.clinical.instruments import DIFFERENTIAL_CONDITIONS_CATALOG

ADEQUACY_SUFFICIENT = "sufficient"
ADEQUACY_LIMITED = "limited"
ADEQUACY_INSUFFICIENT = "insufficient"
ADEQUACY_NOT_REQUIRED = "not_required"
ADEQUACY_OBJECTIVE = "objective"


def logit(p: float) -> float:
    p = min(1.0 - 1e-12, max(1e-12, float(p)))
    return math.log(p / (1.0 - p))


def sigmoid(x: float) -> float:
    if x >= 0.0:
        return 1.0 / (1.0 + math.exp(-x))
    e = math.exp(x)
    return e / (1.0 + e)


def saturating_logit(points: float, *, ceiling: float, scale: float) -> float:
    """Maps non-negative rule points to log-likelihood with diminishing returns."""
    if points <= 0.0:
        return 0.0
    return ceiling * (1.0 - math.exp(-points / scale))


def adequacy_for(gate: str, reporting_bias_suspected: bool) -> str:
    if gate == "open":
        return ADEQUACY_LIMITED if reporting_bias_suspected else ADEQUACY_SUFFICIENT
    if gate == "degraded":
        return ADEQUACY_LIMITED
    return ADEQUACY_INSUFFICIENT


@dataclass(frozen=True)
class ConditionEvidence:
    code: str
    name: str
    kind: str
    status: str
    status_reason: Optional[str]
    data_adequacy: str
    prior_p: float
    prior_logit: float
    symptom_logit: float
    objective_logit: float
    lab_logit: float
    evidence_logit: float
    posterior_logit: float
    p: float
    band_low: float
    band_high: float
    r: float
    pre_test_p: Optional[float]
    testing_recommended: bool
    attribution: Tuple[Tuple[str, float], ...]
    legacy_confidence: Optional[float]
    legacy_emitted: bool
    legacy_criteria: Tuple[str, ...]
    confounder_notes: Tuple[str, ...]
    recommended_workup: str
    prior_source: Dict[str, Any]
    prior_basis: str = "all women aged 40-59"
    symptom_points: float = 0.0
    objective_points: float = 0.0
    fitted_logit: Optional[float] = None
    fitted_p: Optional[float] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "code": self.code,
            "name": self.name,
            "kind": self.kind,
            "status": self.status,
            "status_reason": self.status_reason,
            "data_adequacy": self.data_adequacy,
            "prior_p": round(self.prior_p, 6),
            "prior_basis": self.prior_basis,
            "prior_logit": round(self.prior_logit, 6),
            "symptom_points": round(self.symptom_points, 3),
            "objective_points": round(self.objective_points, 3),
            "symptom_logit": round(self.symptom_logit, 6),
            "objective_logit": round(self.objective_logit, 6),
            "lab_logit": round(self.lab_logit, 6),
            "evidence_logit": round(self.evidence_logit, 6),
            "posterior_logit": round(self.posterior_logit, 6),
            "p": round(self.p, 6),
            "band_low": round(self.band_low, 6),
            "band_high": round(self.band_high, 6),
            "likelihood_ratio": round(math.exp(min(50.0, self.evidence_logit)), 2),
            "r": round(self.r, 6),
            "fitted_logit": None if self.fitted_logit is None else round(self.fitted_logit, 6),
            "fitted_p": None if self.fitted_p is None else round(self.fitted_p, 6),
            "pre_test_p": None if self.pre_test_p is None else round(self.pre_test_p, 6),
            "testing_recommended": self.testing_recommended,
            "attribution": [{"term": term, "logit": round(value, 6)} for term, value in self.attribution],
            "legacy_confidence": self.legacy_confidence,
            "legacy_emitted": self.legacy_emitted,
            "legacy_criteria": list(self.legacy_criteria),
            "confounder_notes": list(self.confounder_notes),
            "recommended_workup": self.recommended_workup,
            "prior_source": dict(self.prior_source),
        }


def evaluate_conditions(
    rule_evaluations: Iterable[Mapping[str, Any]],
    *,
    suppressed_rules: Mapping[str, str],
    gate: str,
    gate_reason: Optional[str],
    r: float,
    reporting_bias_suspected: bool,
    tier_b_executed: bool,
    patient_age: int,
    tier_a_codes: Iterable[str] = (),
    periods_stopped: Optional[bool] = None,
    fit: Optional[Dict[str, Any]] = None,
    lab_only_evaluations: Iterable[Mapping[str, Any]] = (),
) -> List[ConditionEvidence]:
    """Builds the 15-row evidence table from the legacy engine's own rule evaluations.

    ``rule_evaluations`` is the per-condition record the differential engine emits next to
    its results (objective points, raw symptom points, tier, evidence strength). Nothing is
    recomputed here: the model only re-expresses those points with a prior, the reliability
    weight and a rule-out term. ``periods_stopped`` selects a period-status prior where the
    population data provide one (NHANES); ``None`` uses the all-women figure. ``fit`` is a
    fitted-weights file (see ``evidence_fit``): when it covers a condition, that condition's
    row also carries the fitted log-odds alongside the shipped ones, never instead of them.
    """
    by_code: Dict[str, Mapping[str, Any]] = {}
    for ev in rule_evaluations or []:
        by_code.setdefault(ev["condition_code"], ev)
    # While symptom screening is paused the chronic rules do not run, but a verified lab result
    # is a fact regardless of how often the patient logs. Lab-only evaluations (the same rules
    # with symptom evidence removed) keep lab-confirmed and lab-ruled-out conditions visible.
    if not tier_b_executed:
        for ev in lab_only_evaluations or []:
            code = ev["condition_code"]
            if code in by_code or ev.get("is_tier_a"):
                continue
            has_lab_evidence = float(ev.get("objective_points") or 0.0) > 0.0
            is_lab_rule_out = code in LAB_RULE_OUTS and code in suppressed_rules
            if (CONDITION_KINDS.get(code) == TEST_DEFINED or is_lab_rule_out) and (has_lab_evidence or is_lab_rule_out):
                by_code[code] = {**ev, "symptom_points": 0.0, "lab_only": True}

    adequacy = adequacy_for(gate, reporting_bias_suspected)
    tier_a = set(tier_a_codes or ())
    results: List[ConditionEvidence] = []

    for catalog_entry in DIFFERENTIAL_CONDITIONS_CATALOG:
        code = catalog_entry["code"]
        spec = CONDITION_SPECS[code]
        kind = CONDITION_KINDS[code]
        ev = by_code.get(code)

        prior_basis = "all women aged 40-59"
        by_period_status = spec.get("prior_p_by_period_status")
        if code == "ENDOMETRIAL_HYPERPLASIA" and code in tier_a:
            prior_p = float(spec["prior_p_if_tier_a"])
            prior_basis = "women with postmenopausal bleeding"
        elif by_period_status and periods_stopped is not None:
            prior_p = float(by_period_status["periods_stopped" if periods_stopped else "periods_ongoing"])
            prior_basis = "periods stopped" if periods_stopped else "periods ongoing"
        else:
            prior_p = float(spec["prior_p"])
        prior_logit = logit(prior_p)

        symptom = objective = lab = 0.0
        unscaled_symptom = 0.0
        pre_test_p: Optional[float] = None
        testing_recommended = False
        condition_adequacy = adequacy
        legacy_confidence: Optional[float] = None
        legacy_emitted = False
        criteria: Tuple[str, ...] = ()
        confounders: Tuple[str, ...] = ()

        if code in suppressed_rules:
            reason = str(suppressed_rules[code])
            if code in LAB_RULE_OUTS:
                status = "ruled_out_for_now"
                lab = RULE_OUT_LOGIT
                condition_adequacy = ADEQUACY_OBJECTIVE
                if ev is not None and not ev.get("is_tier_a"):
                    # The rule was evaluated before being suppressed, so the symptom evidence it
                    # found is still reported; the fresh lab simply outweighs it.
                    criteria = tuple(ev.get("criteria") or ())
                    unscaled_symptom = saturating_logit(
                        float(ev["symptom_points"]), ceiling=SYMPTOM_CEILING_LOGIT, scale=SYMPTOM_SCALE_POINTS
                    )
                    symptom = r * unscaled_symptom
            else:
                status = "not_applicable"
                condition_adequacy = ADEQUACY_OBJECTIVE
        elif ev is None:
            reason = None
            if code == "POI_EARLY_MENOPAUSE" and patient_age >= 40:
                status = "not_applicable"
                reason = "Screened only under age 40."
                condition_adequacy = ADEQUACY_OBJECTIVE
            elif not tier_b_executed:
                status = "not_screened"
                reason = gate_reason or "The 30-day screening gate has not opened."
            else:
                status = "not_screened"
                reason = "No evaluation was recorded for this condition."
        else:
            is_tier_a = bool(ev["is_tier_a"])
            symptom_points = float(ev["symptom_points"])
            objective_points = float(ev["objective_points"])
            criteria = tuple(ev.get("criteria") or ())
            confounders = tuple(ev.get("confounders") or ())
            legacy_confidence = float(ev["total"])
            legacy_emitted = bool(ev["emitted"])

            unscaled_symptom = saturating_logit(
                symptom_points, ceiling=SYMPTOM_CEILING_LOGIT, scale=SYMPTOM_SCALE_POINTS
            )
            objective = saturating_logit(
                objective_points, ceiling=OBJECTIVE_CEILING_LOGIT, scale=OBJECTIVE_SCALE_POINTS
            )
            if is_tier_a:
                # A safety flag is reported, never scored: its "95" is a rule confidence, not
                # evidence, so the row carries the prior alone and the flag carries the urgency.
                symptom = 0.0
                unscaled_symptom = 0.0
                objective = 0.0
            else:
                symptom = r * unscaled_symptom

            if is_tier_a:
                status = "safety_flag"
                reason = "Tier A: evaluated from day 1, reported rather than scored."
                condition_adequacy = ADEQUACY_NOT_REQUIRED
            elif kind == TEST_DEFINED:
                pre_test_p = sigmoid(prior_logit + symptom)
                if objective_points >= CONFIRMED_BY_TEST_MIN_OBJECTIVE_POINTS:
                    status = "confirmed_by_test"
                    reason = f"Fresh objective evidence at the diagnostic threshold ({objective_points:g} points)."
                elif objective_points > 0.0:
                    status = "indeterminate"
                    reason = f"Partial or aging objective evidence ({objective_points:g} points)."
                else:
                    status = "not_tested"
                    reason = "No relevant lab on file."
                if ev.get("lab_only"):
                    condition_adequacy = ADEQUACY_OBJECTIVE
                    if status == "confirmed_by_test":
                        reason = "A verified lab result; it does not depend on how often the patient logs."
                # A test is suggested only when the patient's own evidence raised the odds;
                # a high prevalence alone is not a personal recommendation.
                testing_recommended = (
                    status in ("not_tested", "indeterminate")
                    and symptom > 0.0
                    and (pre_test_p or 0.0) >= TESTING_RECOMMENDED_MIN_PRE_TEST_P
                )
            else:
                preliminary = str(ev.get("evidence_strength")) == "preliminary"
                # A pattern is strong when it is strong as observed (R = 1) and still at least
                # possible after the reliability discount. Testing the discounted value alone
                # would put the "strong" cut-off within a fifth of the symptom ceiling, so a
                # 15% discount could erase every strong symptom pattern.
                observed = unscaled_symptom + objective
                effective = symptom + objective
                # It also needs the patient's own symptoms or a diagnostic-strength lab: one
                # sub-threshold lab on its own (an LH:FSH ratio, a borderline marker) is a
                # reason to look further, not a pattern.
                strong = (
                    observed >= STRONG_PATTERN_MIN_EVIDENCE_LOGIT
                    and effective >= POSSIBLE_PATTERN_MIN_EVIDENCE_LOGIT
                    and (unscaled_symptom > 0.0 or objective_points >= CONFIRMED_BY_TEST_MIN_OBJECTIVE_POINTS)
                )
                if strong and not preliminary:
                    status = "screening_pattern"
                    reason = "Strong evidence (LR about 7 or more)."
                elif effective >= STRONG_PATTERN_MIN_EVIDENCE_LOGIT:
                    status = "possible_pattern"
                    reason = "Sub-threshold lab evidence without supporting symptoms yet."
                elif symptom + objective >= POSSIBLE_PATTERN_MIN_EVIDENCE_LOGIT:
                    status = "possible_pattern"
                    reason = (
                        "Provisional: check-ins have been inconsistent, so the pattern is not confirmed."
                        if preliminary
                        else "Some evidence (LR about 3 to 7)."
                    )
                else:
                    status = "below_threshold"
                    reason = "Little or no evidence right now."

        raw_symptom_points = float(ev["symptom_points"]) if ev is not None and not ev.get("is_tier_a") else 0.0
        raw_objective_points = float(ev["objective_points"]) if ev is not None and not ev.get("is_tier_a") else 0.0
        fitted_logit = (
            evidence_fit.fitted_logit(fit, code, raw_symptom_points, raw_objective_points, r) if fit else None
        )
        evidence = symptom + objective + lab
        posterior_logit = prior_logit + evidence
        # The band is the same evidence at the patient's reliability and at full trust.
        band_low = posterior_logit
        band_high = prior_logit + unscaled_symptom + objective + lab
        if band_high < band_low:  # cannot happen for non-negative evidence; keeps the order explicit
            band_low, band_high = band_high, band_low

        results.append(
            ConditionEvidence(
                code=code,
                name=catalog_entry["name"],
                kind=kind,
                status=status,
                status_reason=reason,
                data_adequacy=condition_adequacy,
                prior_p=prior_p,
                prior_logit=prior_logit,
                symptom_logit=symptom,
                objective_logit=objective,
                lab_logit=lab,
                evidence_logit=evidence,
                posterior_logit=posterior_logit,
                p=sigmoid(posterior_logit),
                band_low=sigmoid(band_low),
                band_high=sigmoid(band_high),
                r=r,
                pre_test_p=pre_test_p,
                testing_recommended=testing_recommended,
                attribution=(
                    ("prior", prior_logit),
                    ("symptom", symptom),
                    ("objective", objective),
                    ("lab_rule_out", lab),
                ),
                legacy_confidence=legacy_confidence,
                legacy_emitted=legacy_emitted,
                legacy_criteria=criteria,
                confounder_notes=confounders,
                recommended_workup=catalog_entry["recommended_workup"],
                prior_source=dict(spec["prior_source"]),
                prior_basis=prior_basis,
                symptom_points=raw_symptom_points,
                objective_points=raw_objective_points,
                fitted_logit=fitted_logit,
                fitted_p=sigmoid(fitted_logit) if fitted_logit is not None else None,
            )
        )
    return results
