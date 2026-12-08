# MenoCare Migration Gap Analysis

**Source Branch:** `Meg` (`e815720`) -> Migration Branch: `android-native-migration`

---

## 1. Web vs Existing Android Parity Gaps

The existing `android/` app was scaffolded against an earlier `main` snapshot (`0fa7c44`, `27e59a0`, `9bda9e7`). Across the patient experience, **11 major feature areas are missing or stubbed**:

1. **Patient Overview (`PatientDashboardScreen.kt`)**: Completely static/hardcoded (`streakDays = 7`, `mrsScore = 14`, `adherencePercent = 94`, static 8-domain matrix, static Dr. Elena Vance card). Only `Flash (+1)` calls the API. Missing `/analytics/patient-overview` (`metric_version="2.0.0"`), period selector (`7/30/60/90d`), and live symptom explorer.
2. **Adaptive Daily Check-In**: Existing `DailyCheckInBottomSheet.kt` uses the legacy 4-slider `/assessments/daily` endpoint instead of the 7-core + 6-rotating + 0–2 adaptive `/adaptive/session/daily` engine, lacks draft saving, lacks frequency counters, and never calls `/symptoms/{id}/confirm`.
3. **Registration & Onboarding**: `LoginScreen.kt` Register dialog creates a fake local token (`"registered-patient-jwt-token"`) instead of calling `POST /api/v1/auth/register` with the 4-step clinical intake, and has no `OnboardingPersonalisationWizard`.
4. **Cycle Calendar (`PatientCalendarScreen.kt`)**: 100% hardcoded `"November 2026"` placeholder; never calls `/assessments/history`.
5. **Lab Reports & OCR (`PatientLabsScreen.kt`)**: 100% hardcoded 1-report placeholder; upload button shows a Toast; missing `POST /labs/upload`, `GET /labs/reports`, and `PUT /labs/reports/{id}/verify`.
6. **Telehealth (`PatientTelehealthScreen.kt`)**: Hardcoded `"Dec 03"` visit and simulated fake call UI; never calls `GET/POST /alerts/appointments` or launches Jitsi `meeting_link`.
7. **Medications (`PatientCareScreen.kt`)**: Missing `DELETE /medications/{id}` and hardcodes `"94% 7-Day"` instead of calling `GET /medications/adherence`.
8. **Trends (`PatientTrendsScreen.kt`)**: Domain filter chips only change line color for `"Vasomotor"` instead of switching between `vasomotorTrend`, `sleepTrend`, `moodTrend`, `cognitiveTrend`; narrative summary is hardcoded.
9. **Health Insights & Differential**: Missing `/alerts/`, `/anomalies/patient/{id}`, and `/analytics/differential` (15-condition screening).
10. **Health Journey & Care Companion**: 0% implemented (missing all 11 `/journey/*` endpoints and all 9 `/care-companion/*` endpoints).
11. **Reports/PDF & My MenoCare Settings**: 0% implemented (missing `/reports/generate`, `/reports/download-pdf`, `/patients/personalisation`, `/patients/goals`, `/patients/link-doctor`, `/patients/unlink-doctor`, and Dark Mode / 5-palette theming).

---

## 2. Web Bugs & Gaps to Fix (Do Not Port to Android)

1. **Hardcoded Biomarker Values (`BiomarkerGaugesCard.tsx`)**: Web ignores `labData` and displays static FSH/Estradiol/TSH/Ferritin numbers. **Android fix:** Bind directly to verified analytes from `GET /api/v1/labs/reports` with an empty state when no labs are uploaded.
2. **Hardcoded Report Preview (`ReportPreviewModal.tsx`)**: Web renders static summary cards and hardcodes `30` days on download, passing JWT in URL query string. **Android fix:** Render actual `POST /reports/generate` payload for selected period and download PDF via `OkHttp` `Authorization: Bearer` header.
3. **Hardcoded MRS Clinical Metadata (`MRSAssessmentModal.tsx`)**: Web pre-populates non-zero symptom scores and submits hardcoded `amenorrhea_days: 30` / `cycle_length_variation_days: 14`. **Android fix:** Default sliders to `0` (or previous baseline) and collect/read actual `amenorrhea_days` & `cycle_length_variation_days`.
4. **Disconnected Check-in Inputs (`InteractiveCheckInModal.tsx`)**: `SymptomVoiceTextInput` `onConfirmed` is a no-op and `additionalNotes` is omitted from `completeAdaptiveSession`. **Android fix:** Wire confirmed symptom chips and notes cleanly.
5. **UTC Date Bug (`PatientDashboard.tsx:1327`)**: `new Date().toISOString().slice(0, 10)` uses UTC instead of local date. **Android fix:** Always use `java.time.LocalDate.now()` and pass `tz` + `client_date` to `/analytics/patient-overview`.
6. **Hardcoded `94%` Adherence Fallback (`MedicationAdherenceCard.tsx`)**: **Android fix:** Show `"—"` or empty state when no medications/logs exist.
7. **`localStorage`-Only Features on Web**: `TriggerCorrelatorCard` (`menocare_daily_factors_*`) and `insightsStore` statuses are client-only on web. **Android fix:** Persist daily triggers/habits in local `Room` DB so they survive app restarts offline.

---

## 3. Backend Gaps & Bugs Discovered During Audit

1. **Missing `explanation` Attribute on `AnomalyAlert` (`backend/app/models/__init__.py`)**: `care_companion.py:435` and `health_journey_service.py:295,301` reference `al.explanation`, whereas `AnomalyAlert` defines `description`. Calling `/care-companion/overview` or `/journey/timeline` when active alerts exist may raise `AttributeError` on the backend. *(Flagged for backend fix or safe handling.)*
2. **IDOR / Missing Access Checks**: `/anomalies/*`, `/alerts/{id}/acknowledge`, `/doctors/patients/{id}/notes` (POST), and `/messages/` (doctor POST) lack `PatientDoctorAccess` / ownership checks (detailed in `SECURITY_AND_PRIVACY_AUDIT.md`).
3. **Duplicated Schemas (`backend/app/schemas/__init__.py`)**: `DashboardLayoutItem` / `DashboardLayoutPayload` appear 4 times in `schemas/__init__.py`.
4. **Broken `androidTest` File**: `android/app/src/androidTest/kotlin/com/example/menocare/ui/main/MainScreenTest.kt` references non-existent `MainScreen(FAKE_DATA)` under wrong package `com.example.menocare` and will fail `androidTest` compilation.

---

## 4. Branch Differences (`main` vs `simplified` vs `Meg`)

- **Backend**: Identical across `main` (`eddea17`), `simplified` (`c6ce786`), and `Meg` (`e815720`).
- **Frontend**: `Meg` includes all `main` backend integrations, `simplified` accessibility/copy polish, `ExperimentalDashboardView.tsx` (Editorial Eucalyptus bento UI), and the approved `menocare-icon.png` brand asset.
- **Web-Only Layout Editor (`DashboardGridEditor`, `PageSectionEditor`, `/page-layouts/*`)**: Desktop drag-and-drop freeform grid (`@dnd-kit`) is a web-specific interaction. On native Android, preserve **user-controlled visibility/priority** (e.g., Health Priorities & collapsible/reorderable sections) rather than freeform 2D pixel drag-and-drop.
