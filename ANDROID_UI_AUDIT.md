# MenoCare Android — Complete UI, UX & Data-Contract Audit (Phase 1)

**Branch:** `android-native-migration` (base commit `60098c2`)  
**Target Device:** Physical Android phone (`SM-S931B`, Android 17, `RZGL90PSL6W`)  
**Reference Sources:** MenoCare Web Application (`frontend/src/`) & Google Stitch Mobile Designs (`stitch_assets/`)

---

## 1. Critical Functional & Data-Contract Bugs Found

1. **Insights Crash (`$.symptom_summary['VM_HF'].confidence`)**
   - **Location:** `android/app/src/main/kotlin/com/menocare/app/data/model/OverviewModels.kt` -> `SymptomTrendSummaryDto`
   - **Root Cause:** Backend `backend/app/analytics/engine.py` (`mann_kendall_trend_test`) returns `"confidence": "high" | "moderate" | "low"` as a `String`, whereas `SymptomTrendSummaryDto` declared `val confidence: Double = 0.0`.
   - **Patient Impact:** Raw Kotlinx Serialization exception (`Failed to parse type 'double' for input 'low'...`) rendered directly on screen in Insights (`PatientTrendsScreen`).

2. **Clinical Safety & Alarming Wording in Alerts (`AnomalyAlertEngine`)**
   - **Location:** `PatientInsightsScreen.kt` (and `backend/app/analytics/anomaly.py`)
   - **Root Cause:** Backend emits `"Potential Functional Ovarian Cyst (Follicular / Corpus Luteum)"`, `"Clinical pattern detected (70.0% confidence)"`, and `"Recommended workup: Pelvic transvaginal ultrasound... with Dr. Dr. Ananya Sharma."`.
   - **Patient Impact:** Presents algorithmic pattern detection as an alarming quasi-diagnosis and unverified scan directive, exposes raw `"70.0% confidence"`, and double-prefixes `"Dr. Dr."`.

3. **Raw Internal Symptom Codes Exposed in Cycle Calendar & Check-In**
   - **Location:** `PatientCalendarScreen.kt`, `AdaptiveCheckInSheet.kt`
   - **Root Cause:** `PatientCalendarScreen` renders `code.replace("_", " ")` on `CORE_VM_HF`, `CORE_SL_DIS`, `ROT_MSK_BCK`, etc., instead of mapping codes to plain patient-friendly labels.

4. **Overview Information Hierarchy & Visual Density**
   - **Location:** `PatientDashboardScreen.kt`
   - **Issues:** Scattered small chips (`Care & Tools` / quick actions), repetitive symptom percentages without clear plain-language conclusions, and high cognitive load above the fold.

5. **Insights Empty / Insufficient-Data & Technical Jargon**
   - **Location:** `PatientTrendsScreen.kt`
   - **Issues:** References statistical `"Mann-Kendall trend summaries"` and `"All Trajectory"` instead of plain-language trajectories, pattern summaries, and helpful guidance when data is still building.

6. **Labs Filename Overflow & Care Scannability**
   - **Location:** `PatientLabsScreen.kt`, `PatientCareScreen.kt`
   - **Issues:** Long uploaded lab filenames need graceful middle/end truncation with tap-to-view full name; medication adherence status must clearly distinguish between recorded doses and unlogged days without implying completion when not taken.

7. **Telehealth Appointment History Clarity**
   - **Location:** `PatientTelehealthScreen.kt`
   - **Finding:** `backend/app/api/v1/alerts.py` returns genuine `AppointmentRequest` database rows ordered by `created_at.desc()`. Multiple rows seen during testing are distinct submitted requests, not duplicate UI rendering, though card scannability and grouping (Pending vs Past/Completed) can be improved.

---

## 2. Visual & Material 3 Audit Summary
- **Typography & Editorial Warmth:** Use `DisplayFontFamily` (`Playfair Display`) sparingly for screen titles and hero metrics, and `BodyFontFamily` (`Plus Jakarta Sans` / system sans) for body copy, form labels, and data rows.
- **Containers & Spacing:** Standardize screen horizontal padding (`20.dp`), vertical section spacing (`16.dp`), card corner radius (`20.dp`), and tonal hierarchy (`surfaceContainerLow` / `surfaceContainer` / `surface`) with subtle `1.dp` `outlineVariant` borders rather than heavy nested boxes.
- **Patient-First Copy:** Eliminate statistical jargon (`Mann-Kendall`, `slope`, `p-value`, `confidence: 70%`), internal codes (`CORE_*`, `ROT_*`), and raw exception strings from all patient-facing views.
