# Unified clinical engine (schema 1.0)

One clock, one pass over the data, one output. The engine does not replace the existing
clinical engines; it runs each exactly once against one input and assembles what they say
into a single `UnifiedClinicalState`.

Code: `backend/app/analytics/unified_engine.py` (plus `patient_bundle.py`, `reliability.py`
and `backend/app/clinical/evidence_table.py`, `evidence_model.py`).

## What runs today

- `GET /api/v1/analytics/unified-state` returns the full state. `client_date` or `tz` sets
  the patient-local date every window is measured against.
- `GET /api/v1/analytics/differential` returns everything it did before plus one key,
  `unified_state`, built from the data it already loads.
- `POST /api/v1/reports/generate` returns `unified_state` to the caller. The stored report
  and the AI narrative keep the payload they had before.
- `POST /api/v1/reports/generate` returns `unified_state` to the caller (see above).
- The doctor's triage queue reads a stored snapshot per patient (see "Triage wiring").
- `GET /api/v1/analytics/stage`, `/forecast` and `/question-plan`: stage from records, the
  week-ahead outlook, and the information-gain ranking of questions.
- `POST` and `GET /api/v1/triage/feedback`: a clinician's verdict on a flagged condition.

In the website (additive; each panel hides itself when it has nothing to show):

| Where | Panel | What it shows |
|---|---|---|
| Patient, Health Insights | "Where you stand" | one headline, one next step, days logged towards screening |
| Patient, Health Insights | "Week ahead" | the outlook in words, one small bar per symptom |
| Doctor, patient Overview | "Clinical evidence" | data quality, safety flags, stage from records, each condition's evidence in parts, verdict buttons |

The only changes inside existing engines are additive: the differential engine records what
each rule found (`clinical_context.rule_evaluations`: objective points, raw symptom points,
tier, evidence strength), and the three lab-ruled-out rules are now evaluated before being
suppressed so their symptom evidence is kept. Results are unchanged: a dump of the seven
synthetic cohorts at ten history lengths (70 evaluations) is byte-identical before and after.

## Switches

`services/engine_switches.py` holds every app-wide switch in one place, saved in
`.data_cache/engine_switches.json` (or `MENOCARE_SWITCHES_FILE`). Until a switch is set there it
takes its value from the environment settings.

**The master switch.** With the engine off, every endpoint the engine added answers 404,
`unified_state` is absent from the differential and report responses, `unified_evaluation` is
absent from the triage queue, no snapshot is written, and `GET /api/v1/features` tells the
website to show none of its panels. The application is then exactly what it was before.

**Component switches.** Under the master switch: the three website panels; how data is
processed (the gate, the three R factors, the lab rule-out, lab facts while paused, the
period-status priors, stage estimation, the forecast); the triage mode and whether lab
rule-outs are written; question ranking, the feedback summary and fitted weights. The engine
takes them as `EngineOptions` (`UnifiedClinicalEngine.evaluate_patient(..., options=...)`); with
no options it runs the full model, so tests and the experiments are unaffected.

**The website** asks `GET /api/v1/features` before showing any engine panel
(`frontend/src/features.ts`), and shows none of them if that cannot be loaded.

## Developer console

`http://127.0.0.1:8000/api/v1/dev/console` (also through the Vite proxy). One master switch and
every component switch, each saying what it does and where it shows; what the website shows as
a result, with links to the real pages and a preview that signs in as the demo accounts; the
engine run on synthetic patients layer by layer; the same patient with one part switched off;
sandboxes for the stage estimator, the forecast, the question ranking and the feedback loop; the
NHANES and ablation reports.

Changing the switches and running the ablation need a clinician sign-in. The console is off on
Vercel and whenever `MENOCARE_DEV_CONSOLE=false`.

## The four stages

1. **Data quality.** 30-day eligibility, continuity, and the reliability weight R.
2. **Trajectory.** EWMA symptom burden, an autocorrelation-corrected trend per core symptom,
   and the robust median/MAD shift detector. Pass-throughs, recomputed by nobody else.
3. **Evidence.** Tier A red flags, and the 15-condition evidence table.
4. **Outputs.** Triage evidence, reconciliation of open alerts, and a plain-language patient
   summary that never contains a number.

Each stage is isolated. If one fails the state says so in `stage_errors` instead of going
quietly empty. Evaluation takes about 20 ms per patient on the synthetic cohorts.

## Reliability: how much the symptom log can be trusted

R multiplies symptom evidence only. Lab evidence and Tier A are never discounted. Before
the screening gate opens R is 0, exactly as in the legacy engine.

| Factor | What it detects | Range |
|---|---|---|
| coverage | share of the last 60 days that was logged (legacy) | 0 or 0.65 to 1 |
| flare-only | isolated bad days much worse than logged calm stretches (legacy) | 0.75 or 1 |
| backfill | days typed in more than 72 hours late (new) | 0.5 to 1 |
| straight-lining | 10 or more identical non-zero answer patterns in a row (new) | 0.85 or 1 |

The factors multiply and are floored at 0.25 once screening is open. The legacy multiplier
(coverage x flare-only) is reported alongside, so the two views can be checked against each
other.

## Evidence model

For each condition the log-odds are an exact sum:

    logit P(C) = logit(prior) + R x symptom + objective + lab_rule_out

- **Prior** comes from `evidence_table.py`. Three are cited (PCOS, endometriosis, GSM); the
  rest are marked provisional and need a population-matched figure.
- **Symptom** is the legacy rule's own symptom points through a saturating curve (ceiling
  2.5, about LR 12), so a chain of correlated symptoms cannot compound without limit.
- **Objective** is the legacy rule's lab and test points through the same kind of curve
  (ceiling 4.0, about LR 55).
- **Rule-out** is -2.5 (about LR 0.08) when a fresh normal lab rules the condition out. The
  symptom evidence is still reported next to it; the lab simply outweighs it.

Every row carries a band: the same evidence at the patient's R and at full trust.

Status depends on what kind of condition it is:

| Kind | Conditions | Status is decided by |
|---|---|---|
| test-defined | thyroid, iron deficiency, dysglycemia, bone, sleep apnea, POI, lipids | the test: `confirmed_by_test`, `not_tested`, `indeterminate`, `ruled_out_for_now` |
| symptom-pattern | PCOS, hyperplasia, fibroids, ovarian cyst, GSM, adenomyosis, endometriosis, depression | the evidence: `screening_pattern`, `possible_pattern`, `below_threshold` |

A pattern is **strong** when it is strong as observed (LR about 7 or more at full trust) and
still at least possible after the discount. The discounted value alone is not used for that
decision: symptom evidence tops out at 2.5 and "strong" starts at 2.0, so testing the
discounted value alone would let a 15% discount erase every strong symptom pattern. A strong
pattern also needs the patient's own symptoms or a diagnostic-strength lab. A test is
suggested only when the patient's own evidence raised the odds.

**These are not calibrated probabilities.** The API says so (`probability_status`).

## Tier A

The unified Tier A is the union of what the two legacy Tier A implementations raise, so it
can only be more sensitive than either. The two disagree on one window: postmenopausal
bleeding within 30 days (`anomaly.py`) versus 90 days (`differential.py`). Both are reported
with their source and window. A safety flag is reported, never scored.

## Lab facts while screening is paused

The legacy engine stops running every chronic rule once check-ins become inconsistent,
including rules that rest on a verified lab result. A lab result does not depend on how often
someone logs. While symptom screening is paused or locked the unified engine evaluates the
same rules once more without the gate and uses only their lab evidence: a lab-confirmed
condition stays `confirmed_by_test`, a fresh normal lab still rules its condition out, and no
symptom evidence is used. The rule-outs found this way are listed in
`lab_rule_outs_while_paused`.

## Stage from records

`stage_estimator.py` derives the STRAW+10 stage from bleeding history, surgical history,
medication and FSH results, and compares it with the stage on the profile. It says when it
cannot (after hysterectomy or endometrial ablation, or under hormonal contraception, a hormonal
IUD or cyclical HRT). It also flags possible POI: amenorrhoea of four months or more under
age 40 with FSH above 25 on two occasions four weeks apart (ESHRE 2024). Agreement is `agree`,
`adjacent`, `disagree` or `not_estimable`, and a disagreement is visible in the triage evidence.

## Week-ahead outlook

`forecasting.py` fits a damped local trend per core symptom on calendar time. The interval is
the patient's own (80%, from a rolling one-step backtest), and the backtest is reported against
"last value" and "carry the level", so a forecast that cannot beat guessing says so. A flare
means severity 3 or 4. The patient card shows likelihood words only.

## Question ranking by information gain

`adaptive_inquiry.py` plays every answer (0 to 4) of a candidate question through the evidence
model and measures the expected drop in the entropy of the condition picture, in bits. Answer
probabilities come from the patient's own history, and each answer is measured against the
answer that history predicts, so a question she always answers the same way carries nothing.

It is off by default (`INFORMATION_GAIN_QUESTIONING=false`). When on, it changes only the order
of the questions the rotation already considers due; which questions are due, and the guarantee
that each comes round once per cycle, are unchanged. The per-question effects mirror the rule
point values and are used for ranking only.

## Feedback loop and fitted weights

Each clinician verdict (confirmed, ruled out, false alarm, not applicable) is stored with what
the model said at the time, taken from the latest snapshot. That pair is a labelled example.

- `GET /api/v1/triage/feedback` reports, per condition, how often clinicians confirmed the flag
  and a recalibration of the shipped probabilities (slope and intercept), once there are 40 or
  more informative verdicts with at least 10 of each kind.
- `backend/scripts/fit_evidence_model.py` fits the evidence weights per condition by logistic
  regression on the same inputs, with the log prior as a fixed offset. Conditions without
  enough verdicts of both kinds are reported as not fitted.
- Pointing `UNIFIED_EVIDENCE_FIT` at that file makes the unified state report the fitted
  probability next to the shipped one (`fitted_p`). Nothing replaces the shipped values by
  itself.

## Triage wiring

Setting `UNIFIED_TRIAGE_MODE`:

| Mode | What happens |
|---|---|
| `off` | Legacy triage only. No snapshot is written or read. |
| `shadow` (default) | Snapshots are written and the unified triage view is computed alongside the legacy one. The legacy view decides. The queue response carries the other as `unified_evaluation`. |
| `on` | The unified view decides, and lab rule-out resolutions are written to alerts. |

**Snapshots.** One row per patient in `clinical_state_snapshots`, replaced on refresh. It
is refreshed when the patient's data changes (check-in, lab verification, adaptive session)
and, if the queue finds none for today, once more on the spot. Later refreshes the same day
only read.

**The unified view differs from legacy in exactly two ways:**

1. A live Tier A red flag that no alert covers makes the patient urgent. An alert of the same
   code created inside the finding's own window counts as covered, whoever has seen it. This
   is a safety net for findings that never became an alert, not a way to re-raise a reviewed one.
2. Chronic alerts whose condition a fresh lab has ruled out stop counting.

Everything else (trend anomalies, severe symptoms, tracking gaps, overdue reviews, clinician
overrides and the safety override) is unchanged.

## Alert reconciliation

`evaluate_alert_resolutions` existed and was tested, but nothing called it, so a normal TSH
verified today stopped a new hypothyroid flag but left an existing open flag in place. It
returns two kinds of recommendation, and they are treated differently:

| Basis | Meaning | In `on` mode |
|---|---|---|
| `lab_rule_out` | a fresh normal lab rules the condition out | written: `resolved_at` and `resolution_reason` on the alert |
| `confidence_drop` | today's logs no longer show the pattern (a lab may simply have expired) | reported only; a clinician decides |

Tier A and statistical alerts are never candidates. Resolved alerts no longer count in
triage and no longer appear in the unified state's open alerts.

## Real data: NHANES

`backend/app/realdata/nhanes.py` and `backend/scripts/nhanes_priors.py` measure the priors in
the National Health and Nutrition Examination Survey (CDC, public domain). Files download once
into `.data_cache/nhanes` (not committed). The report is saved in
`experiments/nhanes-priors.json`, and a test fails if the priors in the evidence table stop
matching it.

Women aged 40-59, weighted to the US population; brackets are approximate 95% intervals:

| Measure | All | Periods continuing | Periods stopped |
|---|---|---|---|
| TSH above 4.5 uIU/mL (2011-2012, n = 258) | 5.6% [2.6, 10.6] | | |
| HbA1c of 5.7% or more | 35.7% [30.9, 41.0] | 33.1% | 37.3% |
| Haemoglobin below 12 or ferritin below 30 | 22.2% [18.1, 26.9] | 41.5% | 8.6% |
| LDL, cholesterol, triglycerides or HDL abnormal | 69.6% [64.5, 74.3] | 64.1% | 74.7% |
| PHQ-9 of 10 or more | 10.3% [7.4, 14.0] | 7.1% | 12.6% |
| Osteoporosis, self-reported | 4.9% [3.1, 7.7] | 1.7% | 7.4% |

Five of the fifteen priors now cite these figures, and two of them (iron deficiency, mood)
depend on whether periods have stopped. Symptoms alone barely rank dysglycaemia in real data
(out-of-fold AUROC 0.61 from sleep trouble, PHQ-9, age and period status), which supports
treating those conditions as test-defined.

Limits: cross-sectional, US, no hot-flash or night-sweat items, and "no period in the past 12
months" mixes menopause with contraception, pregnancy and hysterectomy. It grounds the priors;
it does not validate the model.

## Experiments

`backend/scripts/unified_ablation.py` runs the ablations and a fitted baseline on synthetic
patients (about a minute for 1,000 training and 1,000 test patients). Result of the 2026-12-17
run, seed 7, saved in `experiments/unified-ablation-synthetic-2026-12-17.json`:

| Variant | Called | Sensitivity | False positives | AUROC | Brier | Calibration slope |
|---|---|---|---|---|---|---|
| unified | 18.4% | 0.461 | 0.002 | 0.811 | 0.161 | 0.95 |
| no reliability discount | 18.4% | 0.461 | 0.002 | 0.823 | 0.151 | 0.96 |
| no 30-day gate | 20.4% | 0.509 | 0.003 | 0.900 | 0.124 | 1.15 |
| no lab rule-out | 18.4% | 0.461 | 0.002 | 0.758 | 0.166 | 0.99 |
| legacy alert rule | 20.8% | 0.511 | 0.008 | 0.808 | | |
| logistic regression (fitted, same inputs) | 23.6% | 0.581 | 0.006 | 0.924 | 0.101 | 1.06 |

What it shows, on this synthetic population only:

- **The reliability discount changes no decision.** False positives are about 0.2% with or
  without it, because the rules already demand multi-week persistence. R affects the
  probability and the band, nothing else.
- **The lab rule-out earns its place.** Removing it lowers AUROC from 0.811 to 0.758.
- **The gate costs sensitivity.** Running the chronic rules before maturity raises
  sensitivity from 0.46 to 0.51 and improves ranking (AUROC 0.90) at a false-positive cost
  of 0.001. Sporadic loggers are past the gate in only 47% of cases.
- **Fitted weights beat hand-set ones.** A logistic regression on the same inputs reaches
  AUROC 0.924 against 0.811.

It is a simulation: the patients come from rules written by the same team that wrote the
model, so it shows the mechanics, not real-world performance.

## Tests

```
.venv/bin/python -m pytest                      # 190 pass (85 existing + 105 new)
UNIFIED_GOLDENS_REGENERATE=1 .venv/bin/python -m pytest backend/tests/test_unified_engine.py -k golden
cd frontend && npx tsc --noEmit -p . && npm run build
```

| File | Group | What it proves |
|---|---|---|
| `test_unified_engine.py` | unit | each promised behaviour on one hand-built patient |
| | property | bounds, additivity to 1e-12, order invariance, monotonicity, on seeded random patients |
| | golden | twelve scenarios in `tests/fixtures/unified_cases/`, each marked `pending_clinician_review` |
| `test_unified_parity.py` | arbitration | seven rules over 70 cohort evaluations, 12 scenarios and 80 random patients |
| `test_unified_triage.py` | triage | the pure rule; `off` and `shadow` leave the queue unchanged; `on` changes it in the two stated ways; what gets written and what never does |
| `test_unified_api.py` | integration | additive responses, one state across endpoints, auth and validation |
| `test_unified_ablation.py` | experiment | every variant stays computable for every logger type |
| `test_unified_intelligence.py` | stage, outlook, questions, learner, real data, feedback | STRAW+10 rules and when they do not apply; forecast bounds and its backtest; information-gain ranking and that the rotation is unchanged; the learner recovers known weights; cited priors equal the NHANES report; feedback is recorded once per alert and endpoints enforce the clinician-patient link |
| `test_evidence_fit_script.py` | fitted weights | the fitting script runs and writes a valid file with no verdicts |
| `test_dev_console.py` | console | every layer is returned for every patient source, switching a part off changes only what that part governns, the console is off on Vercel, and switches and ablation need a clinician sign-in |

Arbitration rules: the unified Tier A contains every legacy red flag (R1); "open" means
Tier B really ran (R2); rule-outs and exclusions agree (R3); lab-anchored findings keep
their objective evidence (R4); the legacy multiplier matches to three decimals (R5); both
views agree which way the evidence points (R6); burden, cycle, labs and legacy results are
carried over unchanged (R7).

A golden case that changes fails the suite until the case is re-reviewed. The arithmetic in
the twelve cases has been checked by hand; the clinical judgements still need a clinician.

The test database is emptied at the start of every run (`tests/conftest.py`), so the schema
always matches the models.

## Found while building

1. `classify_continuity` judges maturity on the raw complete-day count, so its
   `screening_gate` can read `open` for a patient who typed 35 days of history in one
   sitting (`is_eligible` is false, gate count 6 of 30). The differential and alert engines
   stay shut because they check the capped count themselves. The unified engine uses the
   capped count as the gate and reports the continuity reading as
   `reliability.legacy_continuity_gate`.
2. The rule-out resolver was never called (see above), and its second rule ("confidence
   dropped") would close alerts whose lab had merely expired.
3. Tier-B shift detection exists twice with different windows and thresholds
   (`AnomalyAlertEngine._detect_recent_symptom_spike` and
   `AnomalyDetectionService.evaluate_symptom_anomalies`). The unified state reports the
   first, which is the one that writes alerts at check-in.
4. `scan_and_persist_anomalies` builds its records without `completed_at`, so its backfill
   filter never fires.
5. On SQLite, a second database session cannot write while the request's own session holds
   a read transaction. Refreshes made inside a transaction therefore run in a savepoint of
   the caller's session, not in their own session.

## Still open

- The fitted weights have no real labels to learn from yet: the feedback table starts empty.
  A first fit needs at least 40 verdicts of both kinds for a condition.
- The information-gain ranking has been checked for behaviour, not for value: whether it leads
  to better or faster answers needs a study with real patients.
- The forecast has been checked on synthetic histories and on its own backtest, not against
  what happened to real patients.

- Clinician sign-off: the postmenopausal bleeding window (30 or 90 days), twelve of the
  fifteen priors, the rule-out magnitude for the two non-thyroid rule-outs, and the twelve
  golden cases.
- The alert list API still returns resolved alerts unchanged. Showing `resolved_at` needs one
  optional field on `AnomalyAlertResponse` in `backend/app/schemas/__init__.py`.
- Nothing here is calibrated or validated on real patients.
