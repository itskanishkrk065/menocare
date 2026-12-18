# MenoCare Native Android Implementation Plan

**Source Branch:** `Meg` (`e815720`) -> Migration Branch: `android-native-migration`  
**Target:** Production-grade Kotlin + Jetpack Compose Native Android Patient Application

---

## 1. Environment & Dependency Verification

### Verified Toolchain (`android/` + Host Environment)
- **Gradle**: `9.1.0` (`./android/gradlew -p android` verified working, `testDebugUnitTest` passes in 13s)
- **JDK**: Eclipse Adoptium OpenJDK `21.0.6` (`/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home`); `jvmToolchain(17)` in `android/app/build.gradle.kts`
- **Android Gradle Plugin (AGP)**: `9.0.1`
- **Kotlin**: `2.3.20` (`compose-compiler`, `kotlin-serialization` aligned at `2.3.20`)
- **SDK**: `compileSdk = 36`, `targetSdk = 36`, `minSdk = 26` (Android 8.0 Oreo+), `android-35`/`android-36` platforms & `build-tools` `35.0.0`–`37.0.0` installed
- **AVD**: `Medium_Phone_API_36` available

### Existing Verified Libraries (`android/gradle/libs.versions.toml`)
- `androidx-compose-bom`: `2026.03.01` (`material3`, `ui`, `ui-tooling-preview`, `material-icons-extended:1.7.8`)
- `androidx-activity-compose`: `1.13.0`, `androidx-core-ktx`: `1.18.0`
- `androidx-lifecycle-viewmodel-compose` / `runtime-compose` / `runtime-ktx`: `2.10.0`
- `androidx-navigation-compose`: `2.8.8`
- `retrofit`: `2.11.0`, `okhttp`: `4.12.0`, `kotlinx-serialization-json`: `1.8.0`, `retrofit-serialization-converter`: `1.0.0`, `coroutines`: `1.10.2`

### Proposed Additional Dependencies (Recommended — Verify Compatibility at Phase 2)
- **`androidx.security:security-crypto:1.1.0-alpha06`** (or `1.0.0` / Keystore `Cipher` + `DataStore`) for encrypted token storage replacing plain `SharedPreferences`.
- **`androidx.datastore:datastore-preferences:1.1.4`** for theme/palette/accessibility settings & draft persistence.
- **`androidx.room:room-runtime:2.7.1`** + `room-ktx` + `KSP` (optional, for offline Trigger/Habit Correlator & draft cache).
- **`androidx.browser:browser:1.8.0`** (`CustomTabsIntent`) for launching Jitsi telehealth sessions cleanly.
- **`androidx.biometric:biometric:1.1.0`** (optional Phase 5 enhancement for app lock).
- **`io.coil-kt.coil3:coil-compose:3.1.0`** (optional, for previewing uploaded lab images).
- **DI**: Either lightweight manual `AppContainer` (already started via `MenoCareApplication`) or **Hilt** (`2.56+` compatible with Kotlin `2.3.20` / AGP `9.0.1` — **must verify AGP 9.0.1 compatibility before adding Hilt**, otherwise clean constructor-injected `ViewModelProvider.Factory` + `AppContainer` avoids KSP/AGP 9 friction).

---

## 2. Recommended Target Architecture

- **Pattern**: Clean MVVM + Unidirectional Data Flow (UDF) with `StateFlow<UiState>` per feature screen.
- **Package Structure (`com.menocare.app`)**:
  - `core/network/`: `ApiClient` (dynamic `baseUrl` via `BuildConfig` + debug-only logging), `AuthInterceptor`, `TokenAuthenticator` (401 -> clear session & emit `SessionExpired` event), `SecureTokenManager` (Android Keystore encrypted).
  - `core/theme/`: `Color.kt`, `Type.kt` (`Newsreader` + `Figtree` bundled in `res/font/`), `Theme.kt` (Light/Dark + 5 official palettes + text scale).
  - `core/ui/`: Reusable Compose components (`MenoCareTopBar`, `PatientBottomNavBar`, `MetricBentoCard`, `SeverityBadge`, `CanvasLineChart`, `EmptyStateCard`, `ErrorBanner`).
  - `data/api/`: `MenoCareApiService` (complete Retrofit coverage of all patient endpoints).
  - `data/model/`: `kotlinx.serialization` DTOs split cleanly by domain (`AuthModels`, `OverviewModels`, `AdaptiveModels`, `CareModels`, `JourneyModels`, `SettingsModels`).
  - `data/repository/`: `AuthRepository`, `OverviewRepository`, `AssessmentRepository`, `CareRepository`, `JourneyRepository`, `PersonalisationRepository` (single source of truth, `Result<T>` error mapping, **no silent mock fallbacks**).
  - `ui/<feature>/`: `auth/`, `overview/`, `checkin/`, `trends/`, `care/`, `calendar/`, `labs/`, `telehealth/`, `chat/`, `journey/`, `companion/`, `reports/`, `settings/` (keeping existing `doctor/` screens isolated or intact).

---

## 3. Phased Feature-by-Feature Migration Plan

### Phase 2: Foundation, Security, Theme & Navigation Shell
1. Fix `androidTest/MainScreenTest.kt` broken template; configure `BuildConfig` for `BASE_URL` (`10.0.2.2:8000` in debug, HTTPS in release) and gate `HttpLoggingInterceptor` behind `BuildConfig.DEBUG`.
2. Replace plain `SharedPreferences` in `TokenManager` with Android Keystore / `EncryptedSharedPreferences`; disable `allowBackup` or add explicit `backup_rules.xml` exclusion; remove `usesCleartextTraffic="true"` from release manifest (use `network_security_config.xml` permitting `10.0.2.2` / `localhost` in debug only).
3. Add `401` session-expiration handling and remove hardcoded `"Elena Rostova"` / `"Typical Perimenopause"` from `MainActivity.kt` TopBar.
4. Implement full **Android Design System** (`res/font/newsreader_*`, `figtree_*`, 5 palettes x Light/Dark, `menocare-icon.png` adaptive launcher icon).
5. Build `AppContainer` + `Repository` layer and `MenoCareNavHost` with 4-tab `PatientBottomNavBar` + `MoreDrawerSheet`.

### Phase 3: Auth, Onboarding, Patient Overview & Adaptive Daily Check-In (P0)
1. **Auth & Registration**: Wire `LoginScreen` (hide sandbox demo shortcuts behind `BuildConfig.DEBUG` or explicit Demo Mode) + 4-step `RegisterWizardScreen` (`POST /auth/register`) + `OnboardingWizardScreen` (`PUT /patients/personalisation`).
2. **Patient Overview**: Replace static `PatientDashboardScreen` with live `GET /analytics/patient-overview` + `GET /analytics/charts` + `GET /medications/adherence` + `GET /alerts/` + `GET /alerts/appointments` (Daily Pulse hero, period selector `7/30/60/90d`, `Canvas` burden chart, Bento cards, searchable Symptom Explorer, Quick Flash `+1`).
3. **Adaptive Daily Check-In**: Replace `DailyCheckInBottomSheet` with `AdaptiveCheckInSheet` wired to `/adaptive/session/daily`, `.../draft`, `.../complete`, supporting all 5 input types, episode frequency steppers, and Android `RecognizerIntent` voice/text symptom classification + confirmation (`/symptoms/classify`, `/symptoms/{id}/confirm`).

### Phase 4: Insights, Care, Calendar, Medications, Telehealth & Chat (P1)
1. **Trends & Insights**: Fix domain chip switching in `PatientTrendsScreen` (`vasomotorTrend`, `sleepTrend`, `moodTrend`, `cognitiveTrend`), add `PatientInsightsScreen` (`/alerts/`, `/anomalies/patient/{id}`, `/analytics/differential` 15-condition matrix).
2. **Medications & Cycle Calendar**: Wire `DELETE /medications/{id}` and live `/medications/adherence`; replace static `PatientCalendarScreen` with live `/assessments/history` local-date calendar + day detail sheet.
3. **Symptoms & Factors**: Implement `SymptomsAndFactorsScreen` (4-region `BodyHotspotCard` + local Room-persisted `TriggerCorrelatorCard`).
4. **Telehealth & Chat**: Replace static `PatientTelehealthScreen` with live `/alerts/appointments` + `CustomTabsIntent` Jitsi launcher; remove hardcoded fallback seed in `PatientChatScreen`.
5. **Care Companion**: Implement `CareCompanionScreen` (`/care-companion/overview`, `/questions`, `/prep/*`).
6. **Baseline MRS & Breathing**: Fix `MrsAssessmentDialog` hardcoded clinical params; upgrade `BreathingReliefDialog` to true 4-7-8 timer.

### Phase 5: Labs, Health Journey, Reports/PDF & My MenoCare Settings (P1/P2)
1. **Labs & OCR**: Replace static `PatientLabsScreen` with live `/labs/reports`, `ActivityResultContracts.GetContent` / camera upload (`POST /labs/upload`), and analyte verification (`PUT /labs/reports/{id}/verify`).
2. **My Health Journey**: Implement `HealthJourneyScreen` (Timeline, Journal CRUD, Milestones, Saved Insights, Weekly Reflection).
3. **Clinical Reports & PDF**: Implement `ClinicalReportScreen` (`POST /reports/generate`, authenticated `OkHttp` PDF download to cache + `FileProvider` share/view).
4. **My MenoCare & Settings**: Implement `SettingsScreen` (profile, doctor link/unlink, health priorities max 3, goals CRUD, theme/palette/text scale, reminders, sign out) + `ClinicalGlossarySheet`.

### Phase 6: Verification & QA
- Unit tests for all Repositories, ViewModels, MRS/STRAW/Adaptive/Correlator logic, and serialization.
- Compose UI tests (`createComposeRule`) on critical patient flows.
- Emulator E2E verification on `Medium_Phone_API_36` against live FastAPI backend.
