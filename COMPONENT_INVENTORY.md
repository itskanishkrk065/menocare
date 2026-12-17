# MenoCare Component Inventory (Web -> Native Android)

**Source Branch:** `Meg` (`e815720`) -> Migration Branch: `android-native-migration`

---

## 1. Web Patient Components (`frontend/src/`)

| Web File | Component / Symbol | Purpose | Target Native Android Equivalent |
| :--- | :--- | :--- | :--- |
| `App.tsx` | `App` | Auth bootstrap (`getMe`), role routing (`patient` vs `doctor`), view state (`landing`/`login`/`register`) | `MainActivity` + `MenoCareNavHost` (`NavRoutes.kt`) |
| `pages/LandingPage.tsx` | `LandingPage` | Hero statement + single `Get Started` CTA + `menocare-icon.png` | Optional onboarding intro or direct to `LoginScreen` |
| `pages/LoginPage.tsx` | `LoginPage` | Patient/Doctor login, demo sandbox buttons, 4-step patient registration | `LoginScreen` + `RegisterWizardScreen` (multi-step Compose pager) |
| `components/patient/OnboardingPersonalisationWizard.tsx` | `OnboardingPersonalisationWizard` | 6-step post-registration preferences & accessibility setup | `OnboardingWizardScreen` |
| `pages/PatientDashboard.tsx` | `PatientDashboard` | Root patient state container, data fetcher (14 API calls), tab/modal coordinator | `PatientShellScaffold` + domain `ViewModel`s (`OverviewViewModel`, etc.) |
| `components/patient/ExperimentalDashboardView.tsx` | `ExperimentalDashboardView` | Default Editorial Eucalyptus bento overview (Daily Pulse, charts, bento cards, symptom table) | `PatientDashboardScreen` (redesigned with live data & native Material 3 bento cards) |
| `components/patient/SimplifiedDashboardView.tsx` | `SimplifiedDashboardView` | Unused legacy simplified overview (kept in repo, not rendered) | Not migrated (superseded by `ExperimentalDashboardView` functionality) |
| `components/navigation/PatientBottomNav.tsx` | `PatientBottomNav` | Mobile 5-slot bottom bar (`Dashboard`, `Insights`, center `Check-in` FAB, `Care`, `More`) | `PatientBottomNavBar` (`NavigationBars.kt`) |
| `components/navigation/MobileMoreDrawer.tsx` | `MobileMoreDrawer` | Mobile slide-over drawer for secondary destinations & Sign Out | `MoreDrawerSheet` (`ModalBottomSheet`) |
| `components/common/Navbar.tsx` | `Navbar` | Top bar with `menocare-icon.png`, user badge, theme toggle, sign out | `MenoCareTopBar` (`TopAppBar.kt`) |
| `components/patient/InteractiveCheckInModal.tsx` | `InteractiveCheckInModal` | 7 core + 6 rotating + 0–2 adaptive daily check-in with draft persistence | `AdaptiveCheckInSheet` / `AdaptiveCheckInScreen` |
| `components/patient/SymptomVoiceTextInput.tsx` | `SymptomVoiceTextInput` | Speech-to-text / free-text NLP symptom extraction & confirmation | `SymptomIntakeCard` (Android `RecognizerIntent` + text input + confirm chips) |
| `components/patient/MRSAssessmentModal.tsx` | `MRSAssessmentModal` | 11-item Menopause Rating Scale (3 domain steps) + STRAW+10 submit | `MrsAssessmentDialog` / `MrsAssessmentSheet` (fix hardcoded clinical params) |
| `components/patient/BreathingReliefModal.tsx` | `BreathingReliefModal` | 4-7-8 breathing timer with cycle counter & pause/resume | `BreathingReliefDialog` (upgrade from 4s-only to true 4-7-8 state machine) |
| `components/patient/SymptomsAndFactorsView.tsx` | `SymptomsAndFactorsView` | Wrapper for Body Hotspot Map + Trigger Correlator | `SymptomsAndFactorsScreen` |
| `components/patient/BodyHotspotMap.tsx` | `BodyHotspotMap` | 4-region anatomical symptom frequency summary | `BodyHotspotCard` (Compose Canvas / region cards) |
| `components/patient/TriggerCorrelatorCard.tsx` | `TriggerCorrelatorCard` | Daily habits & triggers logger + correlation delta calculator | `TriggerCorrelatorCard` (backed by Room/DataStore locally until backend sync exists) |
| `components/patient/CycleCalendarView.tsx` | `CycleCalendarView` | Interactive monthly cycle & symptom calendar + day detail panel | `PatientCalendarScreen` (replace static placeholder with live `/assessments/history`) |
| `components/patient/MedicationAdherenceCard.tsx` | `MedicationAdherenceCard` | Medication list, toggle, add, soft-delete, 30d adherence % | `PatientCareScreen` / `MedicationSection` (wire `adherence` & `delete`) |
| `components/patient/PatientInsightsView.tsx` | `PatientInsightsView` | Active/earlier clinical alerts, differential screening, next actions | `PatientInsightsScreen` (alongside Trends charts) |
| `components/patient/MyHealthJourneyView.tsx` | `MyHealthJourneyView` | 5 sub-tabs: Timeline, Journal, Milestones, Saved Insights, Weekly Reflection | `HealthJourneyScreen` (horizontal `TabRow` / `HorizontalPager`) |
| `components/patient/MyCareCompanionView.tsx` | `MyCareCompanionView` | 4 sub-tabs: Visits, Doctor Questions, Consultation Prep, Meds & Reminders | `CareCompanionScreen` |
| `components/patient/PatientTelehealthModal.tsx` | `PatientTelehealthModal` | Request appointment & launch Jitsi telehealth URL | `PatientTelehealthScreen` (replace static mock; open Jitsi via `CustomTabsIntent` / browser) |
| `components/patient/CareTeamChatModal.tsx` | `CareTeamChatModal` | Async patient-doctor messaging thread | `PatientChatScreen` (remove hardcoded fallback seed) |
| `components/patient/LabUploadModal.tsx` | `LabUploadModal` | Multipart file upload (PDF/image) + OCR analyte verification form | `PatientLabsScreen` + `LabUploadSheet` (`ActivityResultContracts.GetContent` / camera) |
| `components/patient/BiomarkerGaugesCard.tsx` | `BiomarkerGaugesCard` | Biomarker gauge cards (currently hardcoded on web!) | `BiomarkerGaugesSection` wired to live `GET /api/v1/labs/reports` |
| `components/patient/ReportPreviewModal.tsx` | `ReportPreviewModal` | Clinical report preview + PDF download | `ClinicalReportScreen` / `ReportPreviewSheet` (Android `DownloadManager` / `FileProvider` share) |
| `components/patient/MyMenoCareView.tsx` | `MyMenoCareView` | Profile, Doctor Link/Unlink, Priorities, Goals, Notifications, Appearance, A11y | `SettingsScreen` / `MyMenoCareScreen` |
| `components/common/ClinicalScienceDrawer.tsx` | `ClinicalScienceDrawer` | Searchable clinical terminology & standards glossary | `ClinicalGlossarySheet` |

---

## 2. Existing Android Components (`android/app/src/main/kotlin/com/menocare/app/`)

### Currently Functional / Partially Wired
- `MainActivity.kt`: Single-activity Compose host with `MenoCareTopBar`, `PatientBottomNavBar`, `DoctorBottomNavBar`, `NavHost`, and 4 modal overlays. *(Hardcodes `"Elena Rostova"` & `"Typical Perimenopause"` in TopBar.)*
- `ui/auth/LoginScreen.kt`: Role selector, live `login()` call, plus mock sandbox buttons and local-only Register dialog.
- `ui/patient/PatientTrendsScreen.kt`: Calls `getCharts(selectedDays)` with `CanvasLineChart`, but domain chips do not switch series and narrative is hardcoded.
- `ui/patient/PatientCareScreen.kt`: Calls `getMedications()`, `toggleMedication()`, `createMedication()`, but hardcodes `94%` adherence badge.
- `ui/patient/PatientChatScreen.kt`: Calls `getMessages()` and `sendMessage()`, seeded with 3 hardcoded fallback messages.
- `ui/patient/DailyCheckInBottomSheet.kt`: Legacy 4-slider sheet calling `/assessments/daily` & `/symptoms/classify` (missing adaptive session, draft save, `confirmSymptoms`).
- `ui/patient/MrsAssessmentDialog.kt`: 11-item MRS dialog calling `/assessments/baseline-mrs`.
- `ui/patient/BreathingReliefDialog.kt`: Basic 4s inhale/exhale breathing animation.
- `ui/patient/MoreDrawerSheet.kt`: Navigation sheet to secondary screens & sign out.

### Static Placeholders Requiring Full Replacement
- `ui/patient/PatientDashboardScreen.kt` (hardcoded KPIs, 8-domain matrix, telehealth card)
- `ui/patient/PatientCalendarScreen.kt` (hardcoded November 2026 grid, no API)
- `ui/patient/PatientLabsScreen.kt` (hardcoded 1 report, upload shows Toast)
- `ui/patient/PatientTelehealthScreen.kt` (hardcoded Dec 03 visit, simulated call UI, Toast on request)

### Missing Entirely in `android/`
- `AdaptiveCheckIn` (7+6+2 adaptive questionnaire & rotation status)
- `PatientInsightsScreen` (alerts, trend anomalies, 15-condition differential)
- `HealthJourneyScreen` (timeline, journal, milestones, saved insights, weekly reflection)
- `CareCompanionScreen` (doctor questions, consultation prep preview/save/share)
- `SymptomsAndFactorsScreen` (body hotspot map, trigger correlator)
- `ClinicalReportScreen` (AI summary generation & PDF download/share)
- `MyMenoCareScreen` / `SettingsScreen` (doctor link/unlink, personalisation, goals, dark mode/palette switcher)
- `RegisterWizardScreen` & `OnboardingWizardScreen`
