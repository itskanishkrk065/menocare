# MenoCare Patient Feature Inventory

**Source Branch:** `Meg` (`e815720`) -> Migration Branch: `android-native-migration`  
**Audit Basis:** Direct inspection of `frontend/src/`, `backend/app/`, and `android/app/`

---

## 1. Summary Matrix

| Domain | Web Patient Feature | Backend Support | Existing `android/` Status | Target Native Android Priority |
| :--- | :--- | :--- | :--- | :--- |
| **Auth & Onboarding** | Login, Role Toggle, 4-Step Patient Registration, 6-Step Personalisation Wizard | `/api/v1/auth/*`, `/api/v1/patients/personalisation`, `/api/v1/patients/dashboard-layout` | Login screen with mock sandbox buttons; Register dialog is local mock only | **P0 — Critical** |
| **Patient Overview** | Daily Pulse Hero, Streak, 7/30/60/90d Period Selector, Burden AreaChart, Next Visit, Meds Progress, Sleep & Cycle, Clinical Observations, Searchable Symptom Explorer | `/api/v1/analytics/patient-overview`, `/api/v1/analytics/charts`, `/api/v1/alerts/`, `/api/v1/alerts/appointments` | Static/hardcoded cards (`streakDays = 7`, `mrsScore = 14`); only `Flash (+1)` hits API | **P0 — Critical** |
| **Adaptive Daily Check-in** | 7 Core + 6 Rotating + 0–2 Adaptive Follow-ups, 5 Input Types, Draft Save, Frequency Counter | `/api/v1/adaptive/session/daily`, `.../draft`, `.../complete`, `/api/v1/adaptive/rotation/status` | Legacy 4-slider `DailyCheckInBottomSheet` calling `/assessments/daily` | **P0 — Critical** |
| **Symptom NLP & Voice Intake** | Free-text + Speech-to-Text classification against 30-category taxonomy, confirm/reject provenance | `/api/v1/symptoms/taxonomy`, `/api/v1/symptoms/classify`, `/api/v1/symptoms/{id}/confirm` | Calls `/symptoms/classify` only; `confirmSymptoms` never called | **P1 — High** |
| **Baseline MRS & STRAW+10** | 11-item MRS (Physical, Emotional, Urogenital) + STRAW+10 staging | `/api/v1/assessments/questions/mrs`, `/api/v1/assessments/baseline-mrs` | Basic `MrsAssessmentDialog` (11 sliders) | **P1 — High** |
| **Symptoms & Factors** | 4-Region Body Hotspot Map, Trigger & Habit Correlator (`localStorage` on web) | History from `/api/v1/assessments/history` (factors currently client-only) | Not implemented | **P1 — High** |
| **Cycle Calendar & Bleeding** | Monthly grid, color-coded flow (`spotting/light/normal/heavy`), hot flash/MRS dots, day detail | `/api/v1/assessments/history`, `/api/v1/assessments/daily` | 100% static placeholder (`November 2026`, days `1..28`) | **P1 — High** |
| **Medications & Adherence** | Medication CRUD, daily toggle, 30-day adherence % | `/api/v1/medications/*` | List, add, toggle implemented; adherence badge hardcoded `94%` | **P0 — Critical** |
| **Health Insights & Differential** | Active vs Earlier insights, next actions, 15-condition differential screening, trend anomalies | `/api/v1/alerts/`, `/api/v1/analytics/differential`, `/api/v1/anomalies/*` | Not implemented (Insights tab only shows line chart) | **P1 — High** |
| **My Health Journey** | Timeline, Journal (CRUD + drafts), Milestones, Saved Insights, Weekly Reflection | `/api/v1/journey/*` (11 endpoints) | Not implemented | **P2 — Medium** |
| **Care Companion & Prep** | Doctor Questions CRUD, Consultation Prep Preview/Save/Share with Clinician | `/api/v1/care-companion/*` (9 endpoints) | Not implemented | **P1 — High** |
| **Telehealth & Appointments** | Upcoming/history appointments, request new appointment, Jitsi meeting link | `/api/v1/alerts/appointments` (GET/POST) | Static placeholder + simulated local call UI; Toast on request | **P1 — High** |
| **Care Team Messaging** | Async patient-doctor chat thread | `/api/v1/messages/` (GET/POST) | Implemented with 3 hardcoded fallback messages | **P1 — High** |
| **Labs & OCR Verification** | Upload PDF/Image lab report, OCR extraction, user analyte verification | `/api/v1/labs/upload`, `/api/v1/labs/reports`, `.../verify` | Static 1-report placeholder; upload shows Toast | **P2 — Medium** |
| **Clinical Reports & PDF** | AI-summarized clinical dossier preview + PDF download | `/api/v1/reports/generate`, `/api/v1/reports/download-pdf` | Not implemented | **P2 — Medium** |
| **Breathing Relief** | 4-7-8 guided breathing timer + cycle counter | Local-only (no backend) | Basic `BreathingReliefDialog` (4s inhale/exhale) | **P2 — Medium** |
| **My MenoCare & Settings** | Profile, Doctor Link/Unlink, Health Priorities (max 3), Goals CRUD, Appearance/A11y/Reminders | `/api/v1/patients/*` (profile, link/unlink, personalisation, goals) | Sign out only; no settings or doctor-linking UI | **P1 — High** |
| **Clinical Science Glossary** | Searchable `SYMPTOM_TERMINOLOGY` & `CLINICAL_STANDARDS` reference | Static client knowledge base | Not implemented | **P3 — Low** |

---

## 2. Detailed Feature Breakdown (Patient Role)

### 2.1 Authentication & Onboarding
- **Sign In (`LoginPage.tsx`)**: Email + password login (`POST /api/v1/auth/login`), role toggle (`patient` / `doctor`), and quick demo credentials (`patient1@menocare.com`, `patient2@menocare.com`).
- **4-Step Patient Registration (`LoginPage.tsx`)**:
  1. Account credentials (`full_name`, `email`, `password` min 8 chars).
  2. Birth year & optional `doctor_practice_code` (web pre-fills `DR-SHARMA-91A`).
  3. Menopause stage (`straw_stage`) & `amenorrhea_days` slider (`0–400`).
  4. Prior medical history checkboxes (8 contraindications for HRT safety context) & current medications.
- **6-Step Onboarding Personalisation (`OnboardingPersonalisationWizard.tsx`)**:
  - Density/preset selection, theme/accent palette/text scale, navigation layout, accessibility toggles, reminder preferences, and review/save (`PUT /api/v1/patients/personalisation`, `PUT /api/v1/patients/dashboard-layout`).

### 2.2 Patient Overview (`ExperimentalDashboardView.tsx` & `PatientDashboard.tsx`)
- **Daily Pulse Hero**: Displays today's check-in completion status, tracking streak, `7d / 30d / 60d / 90d` reporting period selector, and quick CTAs for Daily Check-in and Baseline MRS.
- **Bento / Overview Cards**:
  - **Symptom Burden Series**: 0–24 daily burden chart (`burden_series` from `/analytics/patient-overview` + SMA-7/SMA-30 from `/analytics/charts`).
  - **Next Visit & Care Team Chat**: Next scheduled appointment status (`alerts/appointments`) and unread/recent care team message count.
  - **Medications Progress**: Today's taken vs total active medications + 30-day adherence percentage.
  - **Sleep & Cycle Summary**: Recent sleep disruption score and days since last bleeding event.
  - **Clinical Observations**: Active alerts / anomaly flags count and severity.
  - **Symptom Explorer Table**: Searchable list of tracked symptoms with average intensity, frequency %, and trend direction (`improving`, `stable`, `worsening`) linking to detailed Trends.
- **Custom Dashboard Grid (`DashboardGridEditor.tsx`)**: Web allows toggling custom widget layout persisted via `/patients/dashboard-layout`. On Android, native adaptive cards/reordering should be evaluated carefully (see `ANDROID_IMPLEMENTATION_PLAN.md`).

### 2.3 Daily Check-In & Clinical Assessments
- **Adaptive Daily Check-In (`InteractiveCheckInModal.tsx`)**:
  - Fetches daily session from `GET /api/v1/adaptive/session/daily`.
  - **7 Core Questions** (`CORE_VM_HF`, `CORE_VM_NS`, `CORE_SL_DIS`, `CORE_PS_MOOD`, `CORE_PS_ANX`, `CORE_PH_FAT`, `CORE_BL_STAT`) + **6 Rotating Questions** (from 18-item 3-day rotating bank) + **0–2 Adaptive Follow-Up Questions** triggered dynamically based on draft answers.
  - Input types: `likert_0_4` (0=None to 4=Very Severe + episode frequency `+/-` when `requires_frequency && intensity > 0`), `categorical_bleeding` (`none`, `spotting`, `light`, `normal`, `heavy`), `single_choice`, `boolean`, `text`.
  - Saves draft progress (`POST /api/v1/adaptive/session/{id}/draft`) and validates all 13 base questions before completion (`POST /api/v1/adaptive/session/{id}/complete`).
- **Quick Flash Log**: One-tap `"Flash (+1)"` / quick log via `POST /api/v1/assessments/daily` (`quick_flash_logged: true`).
- **Free-Text / Voice Symptom Intake (`SymptomVoiceTextInput.tsx`)**:
  - Captures text or speech-to-text transcript, sends to `POST /api/v1/symptoms/classify`, displays extracted candidates with confidence/negation indicators, and records patient confirmation/rejection via `POST /api/v1/symptoms/{id}/confirm`.
- **Baseline MRS Assessment (`MRSAssessmentModal.tsx`)**:
  - 11-item Menopause Rating Scale (`MRS_01`–`MRS_11`, 0–4 scale) grouped into Physical (Somato-vegetative, max 16), Emotional (Psychological, max 16), and Bladder & Intimate (Urogenital, max 12); total `/44` with STRAW+10 staging (`POST /api/v1/assessments/baseline-mrs`).

### 2.4 Tracking, Insights & Health Journey
- **Symptoms & Factors (`SymptomsAndFactorsView.tsx`)**:
  - **Body Hotspot Map**: 4 body regions summarizing last 30 days of symptom occurrences.
  - **Trigger & Habit Correlator**: Tracks 4 supportive habits + 6 triggers and computes mean severity deltas (`>= 0.3` with `>= 2` with-factor and `>= 1` without-factor days).
- **Cycle Calendar (`CycleCalendarView.tsx`)**:
  - Monthly calendar mapping `/assessments/history` by local date, color-coding bleeding (`spotting`, `light`, `normal`, `heavy`), hot flash/MRS dot indicators, days-since-last-period KPI, and per-day breakdown.
- **Health Insights (`PatientInsightsView.tsx`)**:
  - Displays clinical alerts (`/alerts/`), trend anomalies (`/anomalies/patient/{id}`), 15-condition differential screening (`/analytics/differential`), and actionable next steps.
- **My Health Journey (`MyHealthJourneyView.tsx`)**:
  - Chronological Timeline (`/journey/timeline`), Personal Journal CRUD (`/journey/journal`), Idempotent Milestones (`/journey/milestones`), Saved Insights bookmarks (`/journey/saved-insights`), and Weekly Reflection (`/journey/reflection`).

### 2.5 Care Team, Medications, Labs & Reports
- **Medications (`MedicationAdherenceCard.tsx`)**: List active meds, add new med (`name`, `dosage`, `frequency`, `category`, `instructions`), toggle today's taken log, soft-delete med, view 30-day adherence %.
- **Care Companion (`MyCareCompanionView.tsx`)**: Manage Doctor Questions (`/care-companion/questions`), generate/save Consultation Prep summaries (`/care-companion/prep/preview`, `/prep`), and explicitly share prep with linked clinician (`/care-companion/prep/{id}/share`).
- **Telehealth & Messaging (`PatientTelehealthModal.tsx`, `CareTeamChatModal.tsx`)**: Request appointments, view scheduled Jitsi meeting links, and exchange async messages with linked doctor.
- **Labs & OCR (`LabUploadModal.tsx`, `BiomarkerGaugesCard.tsx`)**: Upload PDF/PNG/JPEG lab reports (`POST /api/v1/labs/upload`), inspect OCR-extracted analytes, edit/verify values (`PUT /api/v1/labs/reports/{id}/verify`), and view biomarker status.
- **Clinical Reports (`ReportPreviewModal.tsx`)**: Trigger AI/deterministic report generation (`POST /api/v1/reports/generate`) and download/share PDF (`GET /api/v1/reports/download-pdf`).

### 2.6 Settings & Personalisation (`MyMenoCareView.tsx`)
- Profile & STRAW+10 summary, Doctor Practice Code linking/unlinking (`/patients/link-doctor`, `/patients/unlink-doctor`), Health Priorities (max 3), Personal Goals CRUD (`/patients/goals`), 5-palette Theme & Dark Mode, Text Scale, Display Density, Motion Preference, Reminders, and Sign Out.
