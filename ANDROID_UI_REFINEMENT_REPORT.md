# MenoCare Android — UI/UX Refinement & Modernisation Report

**Branch:** `android-native-migration`  
**Device Verified:** Samsung Galaxy S25 (`SM-S931B`, Android 17 / `RZGL90PSL6W`)

---

## 1. Summary of Changes Made

### 1.1 Central Material 3 Design System
- Created [DesignTokens.kt](file:///Volumes/It's%20Mine%20Too%20,MF/Menopause/android/app/src/main/kotlin/com/menocare/app/core/theme/DesignTokens.kt) defining `MenoCareSpacing`, `MenoCareRadii`, `MenoCareSizes` (`48.dp` minimum touch targets & button heights), and `MenoCareSemanticColors` (`elevatedSurface`, `subtleSurface`, `divider`, `disabledText`, `success`, `warning`, `info`, and `chartPrimary..Quaternary`).
- Connected `LocalSemanticColors` in [Theme.kt](file:///Volumes/It's%20Mine%20Too%20,MF/Menopause/android/app/src/main/kotlin/com/menocare/app/core/theme/Theme.kt) across all 5 palettes (`sage`, `blush`, `teal`, `lavender`, `terracotta`) in both Light and Dark modes.
- Expanded [MenoCareComponents.kt](file:///Volumes/It's%20Mine%20Too%20,MF/Menopause/android/app/src/main/kotlin/com/menocare/app/core/ui/MenoCareComponents.kt) with reusable `BentoCard`, `MetricBentoCard`, `SeverityPill`, `SectionHeader`, `SegmentedSelector` (motion-aware), `SettingsCategoryHeader`, `PreferenceRow`, `LoadingStateCard`, `ErrorStateBanner`, and `EmptyStateCard`.

### 1.2 Critical Backend Data-Mapping Fixes
- **Daily Adaptive Check-In (`AdaptiveQuestionDto`)**: Mapped backend `"name"` and `"prompt_text"` (`resolvedTitle`, `resolvedPrompt`) so every question card displays its real symptom name and prompt instead of repeating only the domain name.
- **Symptom Trends (`BackendAnalyticsChartsDto`)**: Mapped `/analytics/charts` `time_series_data`, `symptom_summary`, `total_recorded_days`, and `adherence_rate_pct` so trajectories plot real data.
- **Medications Adherence (`BackendAdherenceDto`)**: Mapped `adherence_rate_pct`, `total_active_medications`, `total_doses_logged`, and `streak_days` (resolving the `0%` bug).
- **Differential Screening (`DifferentialResponseDto`)**: Mapped `screenings` and `verified_labs_used` from `/analytics/differential`.

### 1.3 Screen & Navigation Refinements
- **Bottom Navigation ([NavigationBars.kt](file:///Volumes/It's%20Mine%20Too%20,MF/Menopause/android/app/src/main/kotlin/com/menocare/app/ui/components/NavigationBars.kt))**: Clean Material 3 `NavigationBar` with `WindowInsets.navigationBars`, compact `38.dp` Check-In action button, and top hairline divider — eliminating bottom content/FAB clipping.
- **Patient Dashboard ([PatientDashboardScreen.kt](file:///Volumes/It's%20Mine%20Too%20,MF/Menopause/android/app/src/main/kotlin/com/menocare/app/ui/patient/PatientDashboardScreen.kt))**: Segmented `7d/30d/60d/90d` selector, compact check-in summary, interactive `Daily Symptom Burden` chart with Y-axis (`0/12/24`) & X-axis ticks, gap-aware point plotting, tap-to-inspect tooltip, and balanced 2x2 `MetricBentoCard` grid.
- **Daily Adaptive Check-In ([AdaptiveCheckInSheet.kt](file:///Volumes/It's%20Mine%20Too%20,MF/Menopause/android/app/src/main/kotlin/com/menocare/app/ui/patient/AdaptiveCheckInSheet.kt))**: Guided 3-step selector (`Core (7)`, `Rotating (6)`, `Follow-Up / Notes`), real symptom titles & prompts, full-word `0 · None` to `4 · Very Severe` selector, accessible `40.dp` episode frequency steppers (`1..50`), and voice/text extraction.
- **Symptom Trends & Insights ([PatientTrendsScreen.kt](file:///Volumes/It's%20Mine%20Too%20,MF/Menopause/android/app/src/main/kotlin/com/menocare/app/ui/patient/PatientTrendsScreen.kt), [PatientInsightsScreen.kt](file:///Volumes/It's%20Mine%20Too%20,MF/Menopause/android/app/src/main/kotlin/com/menocare/app/ui/patient/PatientInsightsScreen.kt))**: Horizontal symptom chip bar, live `time_series_data` chart, mean intensity & presence rate cards, and cautious non-diagnostic screening copy.
- **Medications ([PatientCareScreen.kt](file:///Volumes/It's%20Mine%20Too%20,MF/Menopause/android/app/src/main/kotlin/com/menocare/app/ui/patient/PatientCareScreen.kt))**: Live `adherenceRatePct`, `Taken` status pills, delete confirmation dialog, and header `Add` button (zero bottom-bar overlap).
- **Settings & More Drawer ([MyMenoCareSettingsScreen.kt](file:///Volumes/It's%20Mine%20Too%20,MF/Menopause/android/app/src/main/kotlin/com/menocare/app/ui/patient/MyMenoCareSettingsScreen.kt), [MoreDrawerSheet.kt](file:///Volumes/It's%20Mine%20Too%20,MF/Menopause/android/app/src/main/kotlin/com/menocare/app/ui/patient/MoreDrawerSheet.kt))**: Categorized Android Settings rows & dialogs and 4 grouped sections in the More drawer.
- **Labs ([PatientLabsScreen.kt](file:///Volumes/It's%20Mine%20Too%20,MF/Menopause/android/app/src/main/kotlin/com/menocare/app/ui/patient/PatientLabsScreen.kt)) & Transitions ([MainActivity.kt](file:///Volumes/It's%20Mine%20Too%20,MF/Menopause/android/app/src/main/kotlin/com/menocare/app/MainActivity.kt))**: Ellipsized long filenames and `reducedMotion`-aware `NavHost` fade transitions.

---

## 2. Verification & Evidence

- **Unit Tests (`testDebugUnitTest`)**: Passed (including new regression tests in `PatientMigrationModelTest.kt` for `AdaptiveQuestionDto`, `BackendAnalyticsChartsDto`, `BackendAdherenceDto`, and `DifferentialResponseDto`).
- **On-Device Instrumentation (`connectedDebugAndroidTest`)**: 3 tests executed and passed on `SM-S931B - 17` (`RZGL90PSL6W`).
- **APK**: `android/app/build/outputs/apk/debug/app-debug.apk` & `android/build/app-debug.apk` built, installed, and launched on `RZGL90PSL6W`.
- **Known Limitations**:
  - `connectedDebugAndroidTest` covers `LoginScreen`, `BreathingReliefDialog`, and `ClinicalGlossaryScreen` directly; authenticated end-to-end flows depend on live Render network availability.
