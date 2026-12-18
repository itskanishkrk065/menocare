"""Knowledge table for the unified evidence model: numbers a clinician can review in one place.

Every weight the unified engine uses lives here, separate from the code that applies it, so
the model can be audited, versioned and re-signed without touching logic.

Two honest labels are used throughout:

* ``cited``      the figure comes from the publication named in ``prior_source``.
* ``provisional`` an order-of-magnitude estimate. Published prevalence for midlife women
                 varies widely by population and definition; replace with a figure matched
                 to the intended population before any claim of calibration.

The posteriors produced from this table are NOT calibrated probabilities. They are
prior-anchored evidence scores on a probability scale, meant for ranking, attribution and
"should we test?" decisions. See ``evidence_model`` for how the terms combine.
"""

from __future__ import annotations

from typing import Any, Dict

UNIFIED_SCHEMA_VERSION = "1.0.0"
UNIFIED_ENGINE_VERSION = "1.0.0"

# --- How legacy rule points become log-likelihood ratios ---------------------------------
# Each additional point adds less than the one before it (a saturating curve), so a chain of
# correlated symptoms (night sweats, broken sleep, fatigue, low mood) cannot produce
# unbounded confidence. The ceilings encode that neither kind of evidence is diagnostic alone.
SYMPTOM_CEILING_LOGIT = 2.5      # symptom evidence alone never exceeds LR ~12
SYMPTOM_SCALE_POINTS = 40.0      # at the legacy alert threshold (40 pts) ~63% of the ceiling
OBJECTIVE_CEILING_LOGIT = 4.0    # objective evidence alone never exceeds LR ~55
OBJECTIVE_SCALE_POINTS = 40.0

# A fresh normal lab that rules a condition out is worth roughly LR 0.08. For thyroid this
# sits inside the range implied by a sensitive, specific TSH (sens 89-95%, spec 90-96%:
# LR- about 0.05-0.12). The same magnitude is used provisionally for the other rule-outs.
RULE_OUT_LOGIT = -2.5

STRONG_PATTERN_MIN_EVIDENCE_LOGIT = 2.0     # LR ~7.4 and above
POSSIBLE_PATTERN_MIN_EVIDENCE_LOGIT = 1.0   # LR ~2.7 and above
CONFIRMED_BY_TEST_MIN_OBJECTIVE_POINTS = 40.0  # a fresh lab at its diagnostic threshold
TESTING_RECOMMENDED_MIN_PRE_TEST_P = 0.20   # test-defined conditions: suggest the test above this

TEST_DEFINED = "test_defined"          # a test, not the symptoms, answers the question
SYMPTOM_PATTERN = "symptom_pattern"    # symptoms raise a pattern; confirmation needs work-up

CONDITION_KINDS: Dict[str, str] = {
    "THYROID_HYPO": TEST_DEFINED,
    "IRON_DEFICIENCY_ANEMIA": TEST_DEFINED,
    "METABOLIC_SYNDROME_T2D": TEST_DEFINED,
    "OSTEOPENIA_OSTEOPOROSIS": TEST_DEFINED,
    "OBSTRUCTIVE_SLEEP_APNEA": TEST_DEFINED,
    "POI_EARLY_MENOPAUSE": TEST_DEFINED,
    "CVD_DYSLIPIDEMIA": TEST_DEFINED,
    "PCOD_PCOS": SYMPTOM_PATTERN,
    "ENDOMETRIAL_HYPERPLASIA": SYMPTOM_PATTERN,
    "UTERINE_FIBROIDS": SYMPTOM_PATTERN,
    "FUNCTIONAL_OVARIAN_CYST": SYMPTOM_PATTERN,
    "GSM_ATROPHIC_VAGINITIS": SYMPTOM_PATTERN,
    "ADENOMYOSIS": SYMPTOM_PATTERN,
    "ENDOMETRIOSIS_ENDOMETRIOMA": SYMPTOM_PATTERN,
    "PERIMENOPAUSAL_DEPRESSION": SYMPTOM_PATTERN,
}

# Conditions a fresh normal lab can rule out, and the analytes that do the ruling.
# These are exactly the conditions the legacy engine hard-suppresses.
LAB_RULE_OUTS: Dict[str, tuple] = {
    "THYROID_HYPO": ("tsh",),
    "IRON_DEFICIENCY_ANEMIA": ("hemoglobin", "ferritin"),
    "METABOLIC_SYNDROME_T2D": ("hba1c", "fasting_glucose"),
}

_PROVISIONAL = "provisional"
_CITED = "cited"

CONDITION_SPECS: Dict[str, Dict[str, Any]] = {
    "PCOD_PCOS": {
        "kind": SYMPTOM_PATTERN,
        "prior_p": 0.087,
        "prior_source": {
            "status": _CITED,
            "text": "8.7% of US women aged 20-49 ever diagnosed with PCOS (NHANES, 2022-2023).",
            "url": "https://cdc.gov/nchs/data/hestat/hestat121.htm",
        },
    },
    "THYROID_HYPO": {
        "kind": TEST_DEFINED,
        "prior_p": 0.056,
        "prior_source": {
            "status": _CITED,
            "text": "NHANES 2011-2012: TSH above 4.5 uIU/mL in 5.6% (approximate 95% interval 2.6 to 10.6) of US women "
                    "aged 40-59 (n = 258). Treated hypothyroidism has a normal TSH and is not counted, which is the "
                    "right prior for 'would the test come back positive'.",
            "url": "https://wwwn.cdc.gov/nchs/nhanes/",
        },
    },
    "ENDOMETRIAL_HYPERPLASIA": {
        "kind": SYMPTOM_PATTERN,
        "prior_p": 0.02,
        # Applied only when the Tier A postmenopausal-bleeding flag has fired.
        "prior_p_if_tier_a": 0.10,
        "prior_source": {
            "status": _PROVISIONAL,
            "text": "2% baseline is a placeholder. Given postmenopausal bleeding, about 1 in 10 "
                    "women has endometrial cancer (NHS Scotland PMB pathway); hyperplasia is additional.",
            "url": "https://rightdecisions.scot.nhs.uk/gynaecology-pathways/post-menopausal-bleeding",
        },
    },
    "UTERINE_FIBROIDS": {
        "kind": SYMPTOM_PATTERN,
        "prior_p": 0.20,
        "prior_source": {
            "status": _PROVISIONAL,
            "text": "Cumulative incidence by age 50 is about 70% (white women) to over 80% (Black "
                    "women) on ultrasound (NICE CKS), but only 7.8% are ever diagnosed (CDC). 20% "
                    "targets clinically significant fibroids.",
            "url": "https://cks.nice.org.uk/topics/fibroids/background-information/prevalence/",
        },
    },
    "FUNCTIONAL_OVARIAN_CYST": {
        "kind": SYMPTOM_PATTERN,
        "prior_p": 0.08,
        "prior_source": {"status": _PROVISIONAL, "text": "No population figure sourced yet."},
    },
    "IRON_DEFICIENCY_ANEMIA": {
        "kind": TEST_DEFINED,
        "prior_p": 0.222,
        "prior_p_by_period_status": {"periods_ongoing": 0.415, "periods_stopped": 0.086},
        "prior_source": {
            "status": _CITED,
            "text": "NHANES 2017-2018: haemoglobin below 12 g/dL or ferritin below 30 ng/mL in 22.2% (18.1 to 26.9) of US "
                    "women aged 40-59 (n = 848); 41.5% while periods continue, 8.6% once they have stopped.",
            "url": "https://wwwn.cdc.gov/nchs/nhanes/",
        },
    },
    "POI_EARLY_MENOPAUSE": {
        "kind": TEST_DEFINED,
        "prior_p": 0.035,
        "prior_source": {"status": _PROVISIONAL, "text": "About 3.5% of women under 40 is the "
                                                         "commonly quoted ESHRE figure; not verified here."},
    },
    "OSTEOPENIA_OSTEOPOROSIS": {
        "kind": TEST_DEFINED,
        "prior_p": 0.30,
        "prior_source": {"status": _PROVISIONAL, "text": "Osteopenia and osteoporosis are one entry here. As a floor, "
                                                         "4.9% of US women aged 40-59 report osteoporosis (NHANES 2017-2018; "
                                                         "7.4% once periods have stopped)."},
    },
    "GSM_ATROPHIC_VAGINITIS": {
        "kind": SYMPTOM_PATTERN,
        "prior_p": 0.684,
        "prior_source": {
            "status": _CITED,
            "text": "68.4% (95% CI 60.6-75.4) of perimenopausal and postmenopausal women.",
            "url": "https://jsafog.com/abstractArticleContentBrowse/JSAFOG/39574/JPJ/fullText",
        },
    },
    "CVD_DYSLIPIDEMIA": {
        "kind": TEST_DEFINED,
        "prior_p": 0.696,
        "prior_source": {
            "status": _CITED,
            "text": "NHANES 2017-2018: LDL of 130 or more, total cholesterol of 200 or more, triglycerides of 150 or more, "
                    "or HDL under 50 (mg/dL) in 69.6% (64.5 to 74.3) of US women aged 40-59 (n = 832).",
            "url": "https://wwwn.cdc.gov/nchs/nhanes/",
        },
    },
    "METABOLIC_SYNDROME_T2D": {
        "kind": TEST_DEFINED,
        "prior_p": 0.357,
        "prior_source": {
            "status": _CITED,
            "text": "NHANES 2017-2018: HbA1c of 5.7% or more in 35.7% (30.9 to 41.0) of US women aged 40-59 (n = 848).",
            "url": "https://wwwn.cdc.gov/nchs/nhanes/",
        },
    },
    "ADENOMYOSIS": {
        "kind": SYMPTOM_PATTERN,
        "prior_p": 0.10,
        "prior_source": {"status": _PROVISIONAL, "text": "Published figures range from a few percent "
                                                         "to well over half depending on definition. Placeholder."},
    },
    "ENDOMETRIOSIS_ENDOMETRIOMA": {
        "kind": SYMPTOM_PATTERN,
        "prior_p": 0.062,
        "prior_source": {
            "status": _CITED,
            "text": "6.2% of US women aged 20-49 ever diagnosed with endometriosis (NHANES, 2022-2023).",
            "url": "https://cdc.gov/nchs/data/hestat/hestat121.htm",
        },
    },
    "PERIMENOPAUSAL_DEPRESSION": {
        "kind": SYMPTOM_PATTERN,
        "prior_p": 0.103,
        "prior_p_by_period_status": {"periods_ongoing": 0.071, "periods_stopped": 0.126},
        "prior_source": {
            "status": _CITED,
            "text": "NHANES 2017-2018: PHQ-9 of 10 or more in 10.3% (7.4 to 14.0) of US women aged 40-59 (n = 811); "
                    "7.1% while periods continue, 12.6% once they have stopped. A screening score, not a diagnosis.",
            "url": "https://wwwn.cdc.gov/nchs/nhanes/",
        },
    },
    "OBSTRUCTIVE_SLEEP_APNEA": {
        "kind": TEST_DEFINED,
        "prior_p": 0.15,
        "prior_source": {
            "status": _PROVISIONAL,
            "text": "One sample of 2,121 adults aged 40-85 put severe sleep apnea at 10.1% after "
                    "menopause versus 1.3% before. Placeholder.",
        },
    },
}

# Status values the model can emit, with the plain-language meaning used by the API docs.
STATUS_MEANINGS: Dict[str, str] = {
    "safety_flag": "Tier A red flag: evaluated from day 1, never discounted.",
    "confirmed_by_test": "A fresh lab at its diagnostic threshold supports the condition.",
    "ruled_out_for_now": "A fresh normal lab argues against the condition today.",
    "not_tested": "No relevant lab on file; symptoms only ask whether to test.",
    "indeterminate": "Some objective evidence, short of the diagnostic threshold or aging.",
    "screening_pattern": "A strong symptom pattern worth a clinical conversation.",
    "possible_pattern": "Some evidence; not enough to call a pattern.",
    "below_threshold": "Little or no evidence right now.",
    "not_screened": "The 30-day screening gate has not opened yet.",
    "not_applicable": "Excluded by anatomy, age or medication.",
}
