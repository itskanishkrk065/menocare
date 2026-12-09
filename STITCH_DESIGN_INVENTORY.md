# Google Stitch Design Inventory (`stitch_assets/`)

**Branch:** `feature/stitch-native-android`  
**Preserved Baseline (Version A):** `android-native-migration` (`67738f2`)

---

## 1. Discovered Stitch Assets (18 Total)

All 17 mobile screens include both an `.html` specification and a JSON-wrapped base64 `.png` asset. One web overview asset (`ce46a10c992c49f184467373b88c0298_MenoCare_Web_Patient_Overview.png`) is a 660-byte `401 UNAUTHENTICATED` JSON response stub and is **not** a valid image; it is explicitly noted here rather than fabricated.

### A. Patient & Shared Mobile Stitch Screens (8)
1. `023692e4..._MenoCare_-_Patient_&_Doctor_Authentication_Portal_(Mobile)` — Editorial login & registration portal, Patient/Clinician segmented switch, rounded outlined fields, primary botanical-sage CTA.
2. `677302a8..._MenoCare_-_Patient_Mobile_Companion_Dashboard` — Patient home: personalized greeting, `"Today's Check-In"` hero card, `"Care Shortcuts"`, `"Live Hormonal Telemetry"`, `"Dynamics & Recovery"`, `"4-7-8 Reset"`, `"8 Domains of Wellbeing"`, bottom navigation with raised Check-In action.
3. `ae3c6e1f..._MenoCare_-_Daily_Check-In_&_Assessment_(Mobile)` — Daily Check-In (`Quick Log`): Vasomotor Episodes, Uterine Bleeding Pattern, Sleep Architecture, Physical & Somatic Signals, Daily Correlates, Clinician Note & Context.
4. `d3b49c0c..._MenoCare_-_Clinical_Intake_Questionnaire_&_Menopause_Rating_Scale_(Mobile)` — Clinical Intake Questionnaire & MRS domain cards.
5. `cd3d8a0b..._MenoCare_-_Cycle_&_Menstrual_Dynamics_(Mobile)` — Cycle & Menstrual Dynamics: monthly grid, bleeding markers, selected-day card, cycle length dynamics, safety monitor.
6. `e61fa653..._MenoCare_-_HRT_&_Medication_Tracker_(Mobile)` — HRT & Medication Regimen: prescription protocol cards, 30-day adherence summary, tolerance tracker.
7. `add24d72..._MenoCare_-_Biomarker_Vault_&_Labs_(Mobile)` — Biomarker Vault & Labs: STRAW stage pill, core hormone biomarkers, upload ingestion card, verified lab records.
8. `9323aa19..._MenoCare_-_Patient_Clinical_Profile_&_HRT_Advisor_(Mobile)` — Patient Clinical Profile & HRT Advisor (also used for patient-facing clinical observations/profile alignment).

### B. Clinician Mobile Stitch Screens (9) & Missing Web Asset (1)
- 9 Clinician Mobile screens (`053a38a9`, `1c799894`, `2e99aae2`, `323be2f1`, `3f64f31e`, `804e9b4e`, `a1ae082c`, `c17e27fc`, `f936416b`) sharing the exact same Stitch Botanical Sage + Warm Ivory design tokens.
- **Missing/Unauthenticated Asset:** `ce46a10c992c49f184467373b88c0298_MenoCare_Web_Patient_Overview.png` (401 UNAUTHENTICATED JSON stub; no valid image present).
