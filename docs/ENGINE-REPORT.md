# MenoCare unified clinical engine: report

Status: built and wired, not yet validated on real patients. 190 automated tests pass (85 that
existed before this work and 105 new). The output of the pre-existing clinical engines is
byte-identical to before on all 70 baseline evaluations. Nothing is committed.

## 1. What this is in one paragraph

MenoCare already had seven capable clinical modules, each called separately. They now run
together through one engine, against one input and one clock, into one typed output: how much
the symptom log can be trusted, what the four safety flags say, what the patient's stage looks
like from her records, and for each of fifteen conditions an exact breakdown of the evidence
(prior, symptoms, labs, rule-out). Around that sit the pieces that make it learnable and
testable: stored snapshots so triage reads instead of recomputing, a read-only reconciliation
of stale alerts, real-population priors from NHANES, a fitted-weights path, stage estimation,
question ranking by information gain, a week-ahead forecast, a clinician feedback loop, and a
developer console to see all of it working.

## 2. The developer console

Open `http://127.0.0.1:8000/api/v1/dev/console` while the backend is running (it also works
through the Vite proxy at `http://127.0.0.1:5173/api/v1/dev/console`). It has a left-hand menu
in three groups: start here, control, understand, try a tool, evidence.

### The master switch

**Switches** has one switch at the top: the unified engine.

- **Off:** the website and the app behave exactly as they did before the engine existed. Every
  endpoint the engine added answers "not found", the website shows none of its panels and stops
  asking for them, no snapshot is written, and the triage queue is the original queue.
- **On:** the engine runs, and each part under it has its own switch.

I checked this end to end on the live server: off, the patient and doctor pages showed no engine
panel and made no request to an engine endpoint; back on, the panels returned.

Under the master switch, in four groups:

| Group | Switches |
|---|---|
| On the website | Patient panel "Where you stand" · Patient panel "Week ahead" · Doctor panel "Clinical evidence" |
| How data is processed | 30-day screening gate · flare-only factor · late-typed-days factor · identical-answers factor · lab rule-out · lab facts while screening is paused · period-status priors · stage from records · week-ahead forecast |
| Doctor's triage queue | Mode: off / shadow / on · write lab rule-outs to alerts |
| Learning and asking | Question ranking by information gain · clinician feedback in the output · fitted weights (and the path to the weights file) |

Each row says what the switch does and where it shows. Presets set several at once: original
website, website only, everything on, defaults. Changes apply at once to everyone using the
server and are kept when it restarts (saved in `.data_cache/engine_switches.json`).

### The rest of the console

| Section | What it is for |
|---|---|
| Home | Three steps: switch it on or off, see it on the website, learn what it does. A strip shows the current state. |
| On the website | What the website shows with the current switches, links to the real patient and doctor pages, and a preview that signs in as the demo accounts and calls the same endpoints. The doctor preview lists the queue and opens a patient's evidence with verdict buttons. |
| Playground | Run the engine on a synthetic patient and read the answer layer by layer: what the patient is told, trust in the log, safety flags, stage, conditions with the parts that add up, the week ahead, what triage reads. |
| What each part does | The same patient with one part switched off at a time; only the cells that changed are highlighted. These are practice switches and do not touch the website. |
| Stage estimator, Forecast, Question ranking, Feedback lab | Small sandboxes, one per part. |
| Real data and experiments | The NHANES tables behind the priors, the ablation study, and a button to re-run it. |
| Guide | Every idea in plain words. |

Safety: the console is off on Vercel and whenever `MENOCARE_DEV_CONSOLE=false`. Changing the
switches and re-running the ablation need a clinician sign-in ("Unlock changes" in the top bar
signs in as the demo doctor). Set `MENOCARE_DEV_CONSOLE=false` on any server other people can
reach.

A ten-minute tour:

1. Switches: press "Original website", open the patient portal in the top bar, and see no engine
   panel. Come back and press "Defaults".
2. Switches: switch off only the doctor panel, then open "On the website" and preview as the
   doctor: the panel's place is marked "hidden right now".
3. Playground: the first patient has a confirmed thyroid condition. Press "See what each part
   does" and switch off the lab rule-out to see the evidence change.
4. Playground: scenario `pmb_recent`, then set "days after the last entry" to 45, then 95: the
   bleeding flag ages out of the 30-day window first and the 90-day one second.
5. Switches, "How data is processed": switch off the 30-day gate, then look at a patient whose
   screening was locked.

## 3. How the engine works

```
one input, one clock (patient_bundle.py)
        |
  1. Data quality      30-day eligibility, continuity, reliability weight R      (reliability.py)
  2. Trajectory        EWMA burden, corrected trend per symptom, robust shift    (legacy, passed through)
  3. Evidence          Tier A red flags + 15-condition evidence table           (evidence_model.py, evidence_table.py)
  4. Outputs           triage evidence, alert reconciliation, patient summary   (unified_engine.py)
        |
  stage from records (stage_estimator.py)   week ahead (forecasting.py)
  question ranking (adaptive_inquiry.py)    fitted weights (evidence_fit.py, fitted_model.py)
        |
  stored snapshot (clinical_state_service.py)  ->  triage queue  ->  clinician feedback (feedback_service.py)
```

For each condition the log-odds are an exact sum:

    logit P(C) = logit(prior) + R x symptom + objective + lab_rule_out

- **Prior.** Population prevalence. Five of fifteen cite NHANES; two of those depend on
  whether periods have stopped.
- **Symptom.** The legacy rule's own symptom points through a saturating curve (ceiling about
  LR 12), scaled by R.
- **Objective.** Lab and test points through the same kind of curve (ceiling about LR 55).
  Never discounted.
- **Rule-out.** About LR 0.08 when a fresh normal lab argues against the condition.

Test-defined conditions (thyroid, blood sugar, iron, bone, sleep apnoea, POI, lipids) are
decided by their test; symptoms only ask whether to test. Symptom-pattern conditions are decided
by the evidence. Tier A is reported, never scored. The probabilities are evidence scores on a
probability scale and are labelled uncalibrated in the API.

## 4. What exists now

| Piece | File | State |
|---|---|---|
| One input, one clock | `backend/app/analytics/patient_bundle.py` | live (new endpoints) |
| Reliability weight R | `backend/app/analytics/reliability.py` | live |
| Knowledge table (priors, kinds, constants) | `backend/app/clinical/evidence_table.py` | live; 5 priors cited, 10 provisional |
| Evidence model | `backend/app/clinical/evidence_model.py` | live |
| Orchestrator | `backend/app/analytics/unified_engine.py` | live |
| Rule record inside the legacy differential | `backend/app/analytics/differential.py` | live, additive only |
| Stored snapshots | `backend/app/services/clinical_state_service.py`, `clinical_state_snapshots` table | live (shadow) |
| Triage wiring | `backend/app/services/prioritisation_service.py` | shadow by default |
| Alert reconciliation | `anomaly_alerts.resolved_at`, `resolution_reason` | writes only in "on" mode |
| Learner and metrics | `backend/app/clinical/fitted_model.py` | ready; no real labels yet |
| Fitted weights | `backend/app/clinical/evidence_fit.py`, `scripts/fit_evidence_model.py` | ready; table starts empty |
| Real-data priors | `backend/app/realdata/nhanes.py`, `scripts/nhanes_priors.py` | run; report saved |
| Stage from records | `backend/app/analytics/stage_estimator.py` | live |
| Question ranking | `backend/app/analytics/adaptive_inquiry.py` | off by default |
| Week-ahead forecast | `backend/app/analytics/forecasting.py` | live |
| Clinician feedback | `backend/app/services/feedback_service.py`, `alert_feedback` table | live |
| Ablation harness | `backend/scripts/unified_ablation.py` | run; report saved |
| App-wide switches | `backend/app/services/engine_switches.py` | live; master switch plus 16 component switches |
| Website feature flags | `GET /api/v1/features`, `frontend/src/features.ts` | live; the website asks this before showing any engine panel |
| Developer console | `backend/app/api/v1/dev_console.py`, `backend/app/devconsole/console.html` | on unless Vercel or disabled |
| Website panels | `frontend/src/components/shared/clinical/*` | live, additive |

### Endpoints added

| Method and path | What |
|---|---|
| `GET /api/v1/analytics/unified-state` | the full state for a patient |
| `GET /api/v1/analytics/stage` | stage derived from records |
| `GET /api/v1/analytics/forecast` | week-ahead outlook |
| `GET /api/v1/analytics/question-plan` | questions ranked by information gain |
| `GET /api/v1/analytics/differential` | unchanged, plus `unified_state` |
| `POST /api/v1/reports/generate` | unchanged, plus `unified_state` in the response |
| `POST` and `GET /api/v1/triage/feedback` | clinician verdicts and what was learned |
| `GET /api/v1/triage/queue` | unchanged, plus `unified_evaluation` (shadow comparison) |
| `GET /api/v1/features` | what the website may show (public, names features only) |
| `GET /api/v1/dev/console` and `/dev/console/*` | the console |

While the master switch is off, every engine endpoint above answers 404, `unified_state` is
absent from the differential and report responses, and `unified_evaluation` is absent from the
queue. Those responses are then exactly what they were before the engine.

## 5. Evidence

### Tests

190 pass, 4 skipped by design (one test computes its expectation from the real clock because the backfill guard uses it). New suites: unit, property and golden cases for the engine;
seven arbitration rules over 70 cohort evaluations, 12 scenarios and 80 random patients;
triage in all three modes; the API; the ablation harness; stage, forecast, question ranking,
the learner, the real-data priors and the feedback loop; the console.

### Real data (NHANES, women aged 40-59, weighted)

| Measure | All | Periods continuing | Periods stopped |
|---|---|---|---|
| TSH above 4.5 uIU/mL (2011-2012, n = 258) | 5.6% [2.6, 10.6] | | |
| HbA1c of 5.7% or more | 35.7% [30.9, 41.0] | 33.1% | 37.3% |
| Haemoglobin below 12 or ferritin below 30 | 22.2% [18.1, 26.9] | 41.5% | 8.6% |
| Any lipid marker abnormal | 69.6% [64.5, 74.3] | 64.1% | 74.7% |
| PHQ-9 of 10 or more | 10.3% [7.4, 14.0] | 7.1% | 12.6% |

Symptoms alone rank dysglycaemia barely above chance in this data (AUROC 0.61).

### Ablation (synthetic, 1,000 test patients)

| Variant | Sensitivity | False positives | AUROC | Calibration slope |
|---|---|---|---|---|
| unified | 0.461 | 0.002 | 0.811 | 0.95 |
| no reliability discount | 0.461 | 0.002 | 0.823 | 0.96 |
| no 30-day gate | 0.509 | 0.003 | 0.900 | 1.15 |
| no lab rule-out | 0.461 | 0.002 | 0.758 | 0.99 |
| legacy alert rule | 0.511 | 0.008 | 0.808 | |
| logistic regression, fitted | 0.581 | 0.006 | 0.924 | 1.06 |

Reading: the reliability discount changes no decision here (it moves probabilities and bands
only); the lab rule-out earns its place; the gate costs sensitivity; fitted weights beat
hand-set ones by a wide margin.

## 6. Decisions taken on your behalf

- Conditions split by kind (test-defined versus symptom-pattern).
- Triage starts in shadow mode, not "on".
- A strong pattern is judged as observed and after discount, so a mild discount cannot erase it.
- Only lab rule-outs are written to alerts automatically; "confidence dropped" recommendations
  are reported for a clinician.
- Lab-confirmed and lab-ruled-out conditions stay visible while symptom screening is paused.
- Question ranking is off until it has been shown to help.
- The engine keeps its working name; no rename in code.

## 7. Found in the existing code while building

1. The continuity check can report its gate as open for a patient who typed 35 days of history
   in one sitting, while the capped count says 6 of 30.
2. The alert resolver was written and tested but never called, so a normal lab never closed an
   existing alert.
3. That resolver's second rule would close alerts whose lab had merely expired.
4. The two Tier-A implementations use different bleeding windows (30 and 90 days).
5. Tier-B shift detection exists twice with different parameters.
6. The scan path builds records without submission times, so its backfill filter never fires.
7. Once check-ins become inconsistent the legacy engine stops running rules that rest on a
   verified lab result.
8. The catalog's per-condition thresholds were never read by the engine.

## 8. What is not proven

- No real patient has been through this. The probabilities are uncalibrated.
- The fitted weights have no real labels yet; the feedback table starts empty.
- Question ranking is correct in behaviour, not shown to be valuable. It currently favours the
  GSM questions because that is the most uncertain condition.
- The forecast is checked on synthetic histories and its own backtest only.
- NHANES is cross-sectional and US-only; it grounds priors, it does not validate the model.
- "Confirmed by test" from a single lab reading is a strong label and needs clinical review.

## 9. Switches

All of them are in the console, under Switches, and in `backend/app/services/engine_switches.py`.

| Switch | Default | What it changes |
|---|---|---|
| Unified engine (master) | on | Off: the application as it was before the engine. |
| Patient panel "Where you stand" | on | The headline and next step on Health Insights. |
| Patient panel "Week ahead" | on | The outlook on Health Insights (needs the forecast). |
| Doctor panel "Clinical evidence" | on | The evidence panel on a patient's Overview. |
| 30-day screening gate | on | Symptom rules run before 30 qualifying days when off. |
| Flare-only factor | on | Part of R. |
| Late-typed-days factor | on | Part of R. |
| Identical-answers factor | on | Part of R. |
| Lab rule-out | on | Normal labs stop arguing against a condition when off. |
| Lab facts while screening is paused | on | Lab-confirmed and ruled-out conditions hidden while paused when off. |
| Period-status priors | on | One figure for all women when off. |
| Stage from records | on | Not estimated when off. |
| Week-ahead forecast | on | The forecast endpoint answers 404 when off. |
| Triage mode | shadow | off, shadow or on (see the Triage wiring section of the design document). |
| Write lab rule-outs to alerts | on | Acts only in triage mode "on". |
| Question ranking by information gain | off | The daily questionnaire's order of due questions. |
| Clinician feedback in the output | on | The feedback summary inside the state. |
| Fitted weights | on, no file | Reports fitted probabilities next to the shipped ones when a file is set. |
| `MENOCARE_DEV_CONSOLE` | on unless Vercel | `false` hides the developer console. |

Until a switch is set in the file it takes its value from the environment settings
(`UNIFIED_TRIAGE_MODE`, `INFORMATION_GAIN_QUESTIONING`, `UNIFIED_EVIDENCE_FIT`), so deployment
configuration keeps working.

## 10. Open items that need you or a clinician

- The postmenopausal bleeding window: 30 or 90 days.
- Ten provisional priors, the rule-out magnitude for the two non-thyroid rule-outs, and the
  twelve golden cases.
- Whether to move triage from shadow to "on", after reading the shadow comparison on real patients.
- Showing resolved alerts in the alert list needs one optional field in
  `backend/app/schemas/__init__.py`, which has uncommitted changes of yours.
- External validation data: SWAN (ICPSR) for stage-aware prevalences, or MenoCare's own data
  once clinicians have recorded verdicts.

## 11. Where things are

- Design and operation: `docs/unified-clinical-engine.md`
- Real-data report: `docs/experiments/nhanes-priors.json`
- Ablation report: `docs/experiments/unified-ablation-synthetic-2026-12-17.json`
- Golden cases: `backend/tests/fixtures/unified_cases/`
- Console page: `backend/app/devconsole/console.html`
