"""Chooses the next questions by expected information gain instead of a fixed order.

The rotating questions are asked so that every question comes round once per cycle. This
keeps that guarantee and changes only the order inside what the rotation already allows: the
question asked first is the one whose answer is expected to shrink the uncertainty of the
condition picture the most.

Method. For each candidate question, every possible answer (0 to 4) is played forward through
the evidence model, which gives the probability of each condition after that answer. The
expected entropy of the condition picture after the question is compared with the entropy
before it. The difference is the information gain, in bits. Answer probabilities come from the
patient's own history for that question, smoothed towards a mild-symptom population prior, and
each answer is measured against the answer that history predicts, so a question she always
answers the same way carries no information and can wait.

The per-question effects mirror the point values of the rules in ``differential.py``. They are
used only to rank questions; no diagnosis depends on them. Deterministic.
"""

from __future__ import annotations

import copy
import math
from datetime import date, timedelta
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

from backend.app.analytics.eligibility import parse_record_date, parse_valid_intensity
from backend.app.analytics.overview_summary import CODE_ALIASES
from backend.app.clinical.evidence_model import evaluate_conditions

MIN_GAIN_BITS = 0.01
HISTORY_WINDOW_DAYS = 60
# Mild symptoms are the common answer; used only to smooth a short or empty history.
POPULATION_ANSWER_PRIOR = (0.45, 0.25, 0.17, 0.09, 0.04)

# code -> [(condition, {answer level: points added to that condition's symptom evidence})]
QUESTION_EFFECTS: Dict[str, List[Tuple[str, Dict[int, float]]]] = {
    "ROT_THY_CHL": [("THYROID_HYPO", {2: 25, 3: 25, 4: 25})],
    "ROT_URO_DRY": [("GSM_ATROPHIC_VAGINITIS", {2: 30, 3: 30, 4: 30})],
    "ROT_URO_PAIN": [
        ("GSM_ATROPHIC_VAGINITIS", {2: 30, 3: 30, 4: 30}),
        ("ENDOMETRIOSIS_ENDOMETRIOMA", {3: 20, 4: 20}),
    ],
    "ROT_URO_URG": [("GSM_ATROPHIC_VAGINITIS", {2: 30, 3: 30, 4: 30})],
    "ROT_CAR_PAL": [("CVD_DYSLIPIDEMIA", {2: 20, 3: 20, 4: 20})],
    "ROT_GAS_BLT": [
        ("FUNCTIONAL_OVARIAN_CYST", {2: 20, 3: 20, 4: 20}),
        ("ENDOMETRIOSIS_ENDOMETRIOMA", {3: 15, 4: 15}),
    ],
    "ROT_PS_IRR": [("PERIMENOPAUSAL_DEPRESSION", {3: 10, 4: 10})],
    "ROT_MET_APP": [("METABOLIC_SYNDROME_T2D", {3: 15, 4: 15})],
    "PH_FT": [
        ("THYROID_HYPO", {3: 25, 4: 25}),
        ("IRON_DEFICIENCY_ANEMIA", {3: 20, 4: 20}),
        ("METABOLIC_SYNDROME_T2D", {3: 15, 4: 15}),
        ("OBSTRUCTIVE_SLEEP_APNEA", {3: 30, 4: 30}),
        ("PERIMENOPAUSAL_DEPRESSION", {3: 15, 4: 15}),
    ],
    "SL_SQ": [
        ("OBSTRUCTIVE_SLEEP_APNEA", {3: 35, 4: 35}),
        ("PERIMENOPAUSAL_DEPRESSION", {3: 20, 4: 20}),
    ],
    "PS_MD": [("PERIMENOPAUSAL_DEPRESSION", {3: 35, 4: 35})],
    "VM_HF": [("POI_EARLY_MENOPAUSE", {3: 15, 4: 15})],
    "VM_NS": [("POI_EARLY_MENOPAUSE", {3: 15, 4: 15})],
}

DEFAULT_NAMES = {
    "ROT_COG_FOG": "Brain fog", "ROT_MSK_JNT": "Joint discomfort", "ROT_URO_DRY": "Vaginal dryness",
    "ROT_CAR_PAL": "Heart palpitations", "ROT_SKN_DRY": "Skin changes", "ROT_GAS_BLT": "Abdominal bloating",
    "ROT_COG_MEM": "Memory lapses", "ROT_URO_URG": "Urinary urgency", "ROT_SEX_LIB": "Libido and intimacy",
    "ROT_NEU_HA": "Headaches and migraines", "ROT_PS_IRR": "Irritability", "ROT_SL_EMA": "Early awakening",
    "ROT_MSK_BCK": "Back and pelvic ache", "ROT_THY_CHL": "Cold sensitivity", "ROT_MET_APP": "Appetite and cravings",
    "ROT_VAS_DIZ": "Dizziness and lightheadedness", "ROT_URO_PAIN": "Pelvic or urogenital discomfort",
    "ROT_PS_CONF": "Emotional overwhelm",
}


def answer_probabilities(records: Iterable[Dict[str, Any]], code: str, today: date) -> List[float]:
    """How this patient answers ``code``: her own last 60 days, smoothed towards the population prior."""
    counts = [0, 0, 0, 0, 0]
    start = today - timedelta(days=HISTORY_WINDOW_DAYS - 1)
    for rec in records:
        if not isinstance(rec, dict):
            continue
        raw = rec.get("question_code")
        canonical = CODE_ALIASES.get(str(raw).strip(), str(raw).strip()) if isinstance(raw, str) else None
        if canonical != code:
            continue
        day = parse_record_date(rec.get("date") or rec.get("assessment_date"))
        value = parse_valid_intensity(rec.get("intensity"))
        if day is None or day < start or day > today or value is None:
            continue
        counts[int(round(value))] += 1
    total = sum(counts)
    return [(count + len(counts) * prior) / (total + len(counts)) for count, prior in zip(counts, POPULATION_ANSWER_PRIOR)]


def _entropy(rows) -> float:
    total = 0.0
    for row in rows:
        p = min(1.0 - 1e-12, max(1e-12, row.p))
        total -= p * math.log2(p) + (1.0 - p) * math.log2(1.0 - p)
    return total


def _played_forward(
    rule_evaluations: Sequence[Dict[str, Any]], effects, level: int, probabilities: Sequence[float]
) -> List[Dict[str, Any]]:
    """The rule record as it would look if the question were answered at ``level`` today.

    The change is measured against the answer the patient's history predicts. A question she
    always answers the same way therefore moves nothing: history already stands in for it.
    """
    expected: Dict[str, float] = {}
    for condition, by_level in effects:
        expected[condition] = expected.get(condition, 0.0) + sum(
            float(by_level.get(answer, 0.0)) * float(probabilities[answer]) for answer in range(5)
        )
    bonus: Dict[str, float] = {}
    for condition, by_level in effects:
        if level in by_level:
            bonus[condition] = bonus.get(condition, 0.0) + float(by_level[level]) - expected[condition]
    played = copy.deepcopy([ev for ev in rule_evaluations if not ev.get("is_tier_a")])
    seen = set()
    for ev in played:
        seen.add(ev["condition_code"])
        if ev["condition_code"] in bonus:
            ev["symptom_points"] = float(ev["symptom_points"]) + bonus[ev["condition_code"]]
    # A condition with no evaluation on record still has to appear for the answer to count.
    for condition in bonus:
        if condition not in seen:
            played.append({
                "condition_code": condition, "symptom_points": bonus[condition], "objective_points": 0.0,
                "is_tier_a": False, "evidence_strength": "moderate", "threshold": 40.0,
                "total": bonus[condition], "emitted": False, "suppressed_reason": None, "criteria": [], "confounders": [],
            })
    return played


def expected_information_gain(
    code: str,
    rule_evaluations: Sequence[Dict[str, Any]],
    *,
    suppressed_rules,
    patient_age: int,
    tier_a_codes: Iterable[str] = (),
    periods_stopped: Optional[bool] = None,
    probabilities: Sequence[float],
    before: List[Any] = None,
) -> Dict[str, Any]:
    common = dict(
        suppressed_rules=suppressed_rules, gate="open", gate_reason=None, r=1.0,
        reporting_bias_suspected=False, tier_b_executed=True, patient_age=patient_age,
        tier_a_codes=list(tier_a_codes), periods_stopped=periods_stopped,
    )
    effects = QUESTION_EFFECTS.get(code, [])
    current = before if before is not None else evaluate_conditions(rule_evaluations, **common)
    entropy_before = _entropy(current)
    expected_entropy = 0.0
    informative_answer = 0
    best_drop = 0.0
    if effects:
        for level, probability in enumerate(probabilities):
            if probability <= 0.0:
                continue
            after = evaluate_conditions(_played_forward(rule_evaluations, effects, level, probabilities), **common)
            entropy_after = _entropy(after)
            expected_entropy += probability * entropy_after
            if entropy_before - entropy_after > best_drop:
                best_drop = entropy_before - entropy_after
                informative_answer = level
    else:
        expected_entropy = entropy_before
    return {
        "code": code,
        "expected_information_gain_bits": round(max(0.0, entropy_before - expected_entropy), 5),
        "most_informative_answer": informative_answer,
        "conditions": sorted({condition for condition, _ in effects}),
    }


def answer_outcomes(
    code: str,
    rule_evaluations: Sequence[Dict[str, Any]],
    *,
    records: Sequence[Dict[str, Any]],
    today: date,
    suppressed_rules,
    patient_age: int,
    tier_a_codes: Iterable[str] = (),
    periods_stopped: Optional[bool] = None,
) -> List[Dict[str, Any]]:
    """For each possible answer, the probability of every condition the question touches.

    Used by the developer console to show what an answer would do before it is given.
    """
    common = dict(
        suppressed_rules=suppressed_rules, gate="open", gate_reason=None, r=1.0,
        reporting_bias_suspected=False, tier_b_executed=True, patient_age=patient_age,
        tier_a_codes=list(tier_a_codes), periods_stopped=periods_stopped,
    )
    effects = QUESTION_EFFECTS.get(code, [])
    touched = sorted({condition for condition, _ in effects})
    probabilities = answer_probabilities(records, code, today)
    outcomes = []
    for level in range(5):
        after = evaluate_conditions(_played_forward(rule_evaluations, effects, level, probabilities), **common)
        outcomes.append({
            "level": level,
            "likelihood": round(probabilities[level], 3),
            "conditions": {row.code: round(row.p, 3) for row in after if row.code in touched},
        })
    return outcomes


def plan_questions(
    candidate_codes: Sequence[str],
    rule_evaluations: Sequence[Dict[str, Any]],
    *,
    records: Sequence[Dict[str, Any]],
    today: date,
    suppressed_rules,
    patient_age: int,
    names: Optional[Dict[str, str]] = None,
    tier_a_codes: Iterable[str] = (),
    periods_stopped: Optional[bool] = None,
    budget: Optional[int] = None,
    min_gain: float = MIN_GAIN_BITS,
) -> Dict[str, Any]:
    """Ranks the candidates by information gain and says where asking should stop."""
    common = dict(
        suppressed_rules=suppressed_rules, gate="open", gate_reason=None, r=1.0,
        reporting_bias_suspected=False, tier_b_executed=True, patient_age=patient_age,
        tier_a_codes=list(tier_a_codes), periods_stopped=periods_stopped,
    )
    before = evaluate_conditions(rule_evaluations, **common)
    items = []
    for code in candidate_codes:
        item = expected_information_gain(
            code, rule_evaluations, suppressed_rules=suppressed_rules, patient_age=patient_age,
            tier_a_codes=tier_a_codes, periods_stopped=periods_stopped,
            probabilities=answer_probabilities(records, code, today), before=before,
        )
        item["name"] = (names or {}).get(code, DEFAULT_NAMES.get(code, code))
        items.append(item)
    # Stable ranking: information gain, then the original order, so equal questions keep their turn.
    ordered = sorted(enumerate(items), key=lambda pair: (-pair[1]["expected_information_gain_bits"], pair[0]))
    ranked = [item for _, item in ordered]
    useful = [item for item in ranked if item["expected_information_gain_bits"] >= min_gain]
    if budget is not None:
        recommended = useful[: max(0, int(budget))]
        stop_reason = "budget" if len(useful) > len(recommended) else ("below_threshold" if len(useful) < len(ranked) else "all")
    else:
        recommended = useful
        stop_reason = "below_threshold" if len(useful) < len(ranked) else "all"
    return {
        "as_of": today.isoformat(),
        "entropy_before_bits": round(_entropy(before), 4),
        "min_gain_bits": min_gain,
        "questions": ranked,
        "recommended_order": [item["code"] for item in recommended],
        "stop_reason": stop_reason,
        "priority": {item["code"]: item["expected_information_gain_bits"] for item in ranked},
        "note": "Ranking only. The rotation still decides which questions are due; this decides their order.",
    }
