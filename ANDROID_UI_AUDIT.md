# MenoCare Android — UI, UX & Data-Mapping Audit

**Audit Basis:** Direct inspection of all 9 live device screenshots (`SM-S931B`, Dark Blush palette) and all Kotlin/Compose files under `android/app/src/main/kotlin/com/menocare/app/`.

---

## 1. Critical Data-Mapping Bugs Found in Live Screenshots

1. **Daily Adaptive Check-In Missing Question Titles & Prompts** (`AdaptiveQuestionDto` vs `adaptive_questionnaire.py`):
   - Backend returns `"name"` (e.g. `"Hot Flashes"`) and `"prompt_text"`. Android mapped `@SerialName("question_text")`, causing every card to display only the domain (`"Vasomotor"`, `"Sleep"`, `"Psychological"`) with blank question text.
2. **Symptom Trends Empty Chart** (`AnalyticsChartsDto` vs `analytics.py:234-240`):
   - Backend `/analytics/charts` returns `time_series_data` (`VM_HF`, `VM_NS`, `SL_SQ`, `PS_MD`, `PS_AX`, `PH_FT`), `symptom_summary`, `total_recorded_days`, and `adherence_rate_pct`. Android expected `overall_trend` / `vasomotor_trend`, causing empty trajectories even with 15 logged days.
3. **Medications Adherence Showing `0%`** (`BackendAdherenceDto` vs `medications.py:257-262`):
   - Backend `/medications/adherence` returns `adherence_rate_pct`, `total_active_medications`, `total_doses_logged`, `streak_days`. Android expected `adherence_pct` / `taken_count` / `expected_count`.
4. **Differential Screening Showing `0 recorded days`** (`DifferentialResponseDto` vs `analytics.py:298-303`):
   - Backend `/analytics/differential` returns `screenings` (not `conditions`) and `verified_labs_used` (no `total_recorded_days`).
5. **Overview Sub-Title Showing `"Typical Perimenopause"`**:
   - `TokenManager.getUserName()` was blank/fallback when `fullName` wasn't present, or `MainActivity` displayed `"Early Transition"` chip + `"Typical Perimenopause"`. Should display actual `userName` (or clean `"Patient Portal"`).

---

## 2. UI, UX & Material 3 Audit Findings (10 Areas)

1. **Visual Inconsistency & Arbitrary Spacing**:
   - Screens mix `14.dp` and `16.dp` padding, inconsistent corner radii (`10.dp`, `12.dp`, `14.dp`, `16.dp`, `20.dp`), and lack a central `MenoCareSpacing` / `MenoCareRadii` / `MenoCareDimensions` token object.
2. **Missing Semantic Palette Roles**:
   - `Theme.kt` only populates standard `ColorScheme` slots; lacks semantic roles for `success`, `warning`, `info`, `elevatedSurface`, `divider`, and `chartSeries` (1–4) tuned for both Light and Dark modes across all 5 palettes.
3. **Bottom Navigation Overlap & Height**:
   - In `PatientCareScreen` (Screenshot 5), the bottom `ExtendedFloatingActionButton` (`Add Medication`) is clipped behind `PatientBottomNavBar`.
   - `PatientBottomNavBar` has a tall `topStart/topEnd = 20.dp` container + oversized protruding `+` circle. Needs compact Material 3 `NavigationBar` with proper `navigationBarsPadding()` and scaffold `contentWindowInsets` / bottom padding so no content or FAB is ever obscured.
4. **Patient Dashboard Hierarchy & Chart Polish**:
   - `Window: 7d 30d 60d 90d` occupies a full row above the hero. Integrate compact segmented window chips cleanly.
   - `Daily Symptom Burden` chart lacks Y-axis reference ticks (`0`, `12`, `24`), X-axis date labels, and interactive touch/tap inspection tooltip, and doesn't distinguish missing dates vs zero values.
   - Secondary cards (`Medications`, `Sleep Impact`, `Clinical Insights`, `Next Visit`) can be tighter and scannable above the fold.
5. **Daily Adaptive Check-In Ergonomics**:
   - Stacking 13+ cards in one long scroll feels repetitive. Group cleanly (Core Symptoms, Rotating Check-In, Follow-Ups, Optional Notes), show `question.name` as card title with `question.domain` as secondary badge and `question.promptText` as description, replace abbreviated `Mod` / `V.Sev` with full readable labels (`None`, `Mild`, `Moderate`, `Severe`, `Very Severe`), and provide `48.dp` accessible touch targets.
6. **Insights & Analytics Whitespace**:
   - `PatientTrendsScreen` wraps `Cognitive` onto a second chip row and renders a nearly empty box when data is sparse. Use `SingleChoiceSegmentedButtonRow` / horizontal chip strip, rich `CanvasLineChart` with SMA-7/SMA-30 legend + Mann-Kendall summary, and purposeful empty/insufficient-data states.
7. **Medications Card Hierarchy & Actions**:
   - Show medication name, dosage + schedule badge, adherence status, instructions, delete confirmation dialog (preventing accidental deletion), and a properly inset FAB or header action that never collides with bottom nav.
8. **Settings & More Drawer Organization**:
   - `MyMenoCareSettingsScreen` currently reads like a single long vertical form. Reorganize into native Android Settings categories (`Profile & Priorities`, `Care Team`, `Wellness Goals`, `Appearance & Accessibility`, `Account`) with preference rows, switches, and modal/dialog editors.
   - `MoreDrawerSheet` currently lists 13 ungrouped items. Group into logical sections (`Health & Tracking`, `Care Team & Labs`, `Reports & Assessments`, `Account`).
9. **Labs & Clinical Alerts Polish**:
   - Fix long wrapping filenames (`maxLines = 1, overflow = TextOverflow.Ellipsis`), make analyte lists scannable with normal/abnormal badges, and clean up alert action buttons.
10. **Motion & Accessibility**:
    - Respect `LocalThemeConfig.current.reducedMotion` across all animated transitions, ensure `>= 48.dp` touch targets, `semantics` descriptions on charts, and `fontScale` resilience.

---

## 3. Prioritised Implementation Plan

1. **Central Design System**: Create `DesignTokens.kt` (`MenoCareSpacing`, `MenoCareRadii`, `MenoCareSizes`, `MenoCareSemanticColors`), expand `Theme.kt` with semantic light/dark tokens for all 5 palettes, and upgrade `MenoCareComponents.kt` (`MenoCareButton`, `MetricBentoCard`, `SeveritySelector`, `SegmentedSelector`, `EmptyStateCard`, `ErrorStateBanner`, `LoadingSkeletonCard`, `PreferenceRow`).
2. **Backend Data-Mapping Fixes**: Fix `AdaptiveQuestionDto`, `AnalyticsChartsDto`, `BackendAdherenceDto`, and `DifferentialResponseDto` + `PatientTrendsScreen` / `PatientInsightsScreen` / `PatientCareScreen`.
3. **Screen-by-Screen Refinement**:
   - `NavigationBars.kt` & `TopAppBar.kt` (clean M3 proportions, zero FAB/content overlap).
   - `PatientDashboardScreen.kt` (6-question hierarchy, interactive burden chart with axes & touch tooltip, balanced bento grid).
   - `AdaptiveCheckInSheet.kt` (actual symptom names, full severity labels, clear frequency controls, safe submission).
   - `PatientTrendsScreen.kt` & `PatientInsightsScreen.kt` (live `time_series_data`, `symptom_summary`, `screenings`, cautious clinical language).
   - `PatientCareScreen.kt` (live adherence %, compact cards, delete confirmation dialog, no FAB overlap).
   - `MyMenoCareSettingsScreen.kt` & `MoreDrawerSheet.kt` (grouped Android settings rows/dialogs & grouped More sheet).
   - `PatientLabsScreen.kt`, `PatientCalendarScreen.kt`, `PatientTelehealthScreen.kt`, `PatientChatScreen.kt`, `HealthJourneyScreen.kt`, `CareCompanionScreen.kt`, `ClinicalReportsScreen.kt` (consistent tokens, typography, and insets).
4. **Verification**: Run unit tests, Compose UI tests, build `debug.apk`, install on `RZGL90PSL6W`, capture/verify live screenshots, and write `ANDROID_UI_REFINEMENT_REPORT.md`.
