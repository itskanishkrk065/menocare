# MenoCare Android UI/UX Refinement Plan (Waves 1–4)

## Wave 1: Foundation, Data-Contract Fixes & Clinical Terminology
- Fix `SymptomTrendSummaryDto.confidence` (`Double` -> `String`) in `OverviewModels.kt` to resolve the Insights JSON parsing crash (`$.symptom_summary['VM_HF'].confidence`).
- Add unit test coverage in `PatientMigrationModelTest.kt` for string confidence values (`"high"`, `"moderate"`, `"low"`).
- Create `core/clinical/SymptomCodeMapper.kt` covering all `CORE_*`, `ROT_*`, adaptive, legacy (`VM_HF`, `SL_DIS`, etc.), and STRAW stage codes with plain-language names and short patient-friendly descriptions.

## Wave 2: Core Daily Experience (Insights, Overview, Daily Check-In)
- **Insights (`PatientTrendsScreen.kt`)**:
  - Replace raw `"Mann-Kendall trend summaries"` and `"All"` phrasing with calm, plain-language pattern cards (`Improving`, `Steady`, `Increasing`, `Still building data`).
  - Surface user-friendly retry UI on network failure (never raw serialization/socket strings).
  - Add expandable pattern details backed by `SymptomCodeMapper`.
- **Overview (`PatientDashboardScreen.kt`)**:
  - Organize around 4 clear patient questions: Check-In Status, Daily Burden Trend, Care & Tools (clean 2x3/grouped action cards instead of scattered chips), and conclusion-driven Symptom Explorer.
- **Daily Check-In (`AdaptiveCheckInSheet.kt`)**:
  - Preserve 7 core + 6 rotating + adaptive follow-up logic, free-text AI extraction, and voice input while ensuring clear patient-friendly labels/descriptions and zero internal IDs.

## Wave 3: Clinical Safety & Cycle Calendar
- **Clinical Observations (`PatientInsightsScreen.kt`)**:
  - Reframe `AnomalyAlert` cards so algorithmic patterns are never shown as confirmed diagnoses.
  - Strip raw `"70.0% confidence"`, raw `"Recommended workup:"` scan directives, and duplicate `"Dr. Dr."` prefixes.
  - Structure each card cleanly: *What was recorded*, *Pattern noted for discussion*, *Important context (not a diagnosis)*, and expandable *Questions for your clinician*.
- **Cycle Calendar (`PatientCalendarScreen.kt`)**:
  - Map all selected-day symptom codes through `SymptomCodeMapper` with expandable details.

## Wave 4: Supporting Screens & Physical-Device QA
- **Labs (`PatientLabsScreen.kt`)**, **Care (`PatientCareScreen.kt`)**, **Telehealth (`PatientTelehealthScreen.kt`)**, **Chat (`PatientChatScreen.kt`)**:
  - Truncate long lab filenames cleanly with tap-to-view full name.
  - Ensure medication status never implies taken unless recorded.
  - Keep telehealth appointment list scannable (Pending vs History) and chat crisp.
- **QA & Verification**:
  - Run `./android/gradlew -p android testDebugUnitTest assembleDebug --no-daemon`.
  - Install and verify on physical device `RZGL90PSL6W` (`SM-S931B`), capture screenshots, run `connectedDebugAndroidTest`, update `ANDROID_UI_REFINEMENT_REPORT.md`, and commit.
