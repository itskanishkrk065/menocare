# MenoCare User Flow Mapping (Web -> Native Android)

**Source Basis:** `frontend/src/App.tsx`, `frontend/src/pages/PatientDashboard.tsx`, `frontend/src/components/patient/*`, `android/app/src/main/kotlin/com/menocare/app/ui/`

---

## 1. Navigation Architecture Comparison

### Web Navigation (`PatientDashboard.tsx`, `PatientBottomNav.tsx`, `MobileMoreDrawer.tsx`)
- **Desktop**: 6 primary tabs (`Dashboard`, `Calendar & Meds`, `Visits & Chat`, `Insights`, `Reports`, `Settings`) + `Daily Check-in` CTA + `Clinician Report` button.
- **Mobile Web**: 5-slot `PatientBottomNav` (`Dashboard`, `Insights`, center `Check-in` FAB, `Care`, `More`) + `MobileMoreDrawer` (`My MenoCare`, `My Health Journey`, `Care Companion`, `Symptoms & Factors`, `Cycle Calendar`, `Lab Results`, `Telehealth`, `Care Team Chat`, `Clinical Science`, `Sign Out`).

### Target Native Android Navigation (Material 3)
- **Bottom `NavigationBar` (4 destinations + Prominent Check-In FAB or 5-slot)**:
  1. **Overview** (`PatientOverview`): Bento summary, Daily Pulse, quick Flash (+1), Check-in CTA, recent observations.
  2. **Trends & Insights** (`PatientTrends`): Symptom charts (`7/30/60/90d`), active clinical alerts, 15-condition differential, and link to `HealthJourney`.
  3. **Care & Calendar** (`PatientCare`): Medications + 30-day adherence, Cycle Calendar, and Symptoms & Factors.
  4. **Care Team** (`PatientCareTeam`): Appointments/Telehealth, Care Team Chat, Care Companion (Questions & Prep), and Labs.
- **Top App Bar Actions**: Settings / `My MenoCare` icon + Clinical Science Glossary + Sign Out, OR **More `ModalBottomSheet`** for secondary flows (`My MenoCare`, `Health Journey`, `Labs`, `Reports & PDF`, `Breathing Relief`, `Clinical Glossary`, `Sign Out`).

---

## 2. Core Patient Flows

### Flow 1: Authentication, Registration & Onboarding
1. **App Launch** -> Check `EncryptedSharedPreferences` token -> If present, validate via `GET /api/v1/auth/me` -> Route to `PatientOverview` (or `DoctorCommand` if doctor role). On `401`, clear token and route to `Login`.
2. **Login** -> Email/password -> `POST /api/v1/auth/login` -> Save JWT + user metadata -> Fetch profile & personalisation -> Navigate to `PatientOverview`. *(Remove unauthenticated mock bypasses in release builds.)*
3. **4-Step Patient Registration** -> Step 1: Account -> Step 2: Birth Year & optional Practice Code -> Step 3: STRAW+10 stage & Amenorrhea days slider -> Step 4: Medical History contraindications & current meds -> `POST /api/v1/auth/register` -> Save JWT -> Launch **Onboarding Personalisation Wizard** -> `PUT /api/v1/patients/personalisation` -> `PatientOverview`.

### Flow 2: Adaptive Daily Check-In & NLP Symptom Intake
1. Tap **Daily Check-In** CTA (Hero card or FAB) -> `GET /api/v1/adaptive/session/daily`.
2. Render step-by-step or grouped Compose cards:
   - **7 Core Questions** (`likert_0_4` + episode frequency stepper when `requires_frequency && intensity > 0`, `categorical_bleeding`).
   - **6 Rotating Questions** (from 18-item 3-day rotating pool).
   - Auto-save draft on step/answer change via `POST /api/v1/adaptive/session/{id}/draft`, which returns **0–2 Adaptive Follow-Up Questions** if triggered.
3. Optional **Voice / Free-Text Symptom Intake**: Android `RecognizerIntent` or keyboard input -> `POST /api/v1/symptoms/classify` -> Display extracted chips with confidence/negation -> Patient taps Confirm/Reject -> `POST /api/v1/symptoms/{id}/confirm`.
4. Validate all 13 base questions answered -> Tap Complete -> `POST /api/v1/adaptive/session/{id}/complete` -> Refresh Overview, Trends, Calendar, and Milestones.

### Flow 3: Quick Hot Flash Log & Breathing Relief
- **Quick Flash (+1)**: Tap on Overview -> `POST /api/v1/assessments/daily` (`quick_flash_logged = true`) -> Show snackbar confirmation + refresh pulse count.
- **Breathing Relief**: Open from Overview or More sheet -> 4-7-8 state machine (4s Inhale, 7s Hold, 8s Exhale) with haptic/visual cue, pause/resume, and cycle counter (4 cycles).

### Flow 4: Baseline MRS Assessment
- Open from Overview hero or More sheet -> 3-step Compose dialog/sheet:
  1. Physical (`MRS_01, 02, 03, 11`, max 16)
  2. Emotional (`MRS_04..07`, max 16)
  3. Bladder & Intimate (`MRS_08..10`, max 12)
- Read `patientProfile` / user-confirmed `amenorrhea_days` & `cycle_length_variation_days` (fixing web's hardcoded defaults) -> `POST /api/v1/assessments/baseline-mrs` -> Display total `/44` severity badge & updated STRAW+10 stage.

### Flow 5: Cycle Calendar & Symptoms/Factors
- **Calendar**: Fetch `GET /api/v1/assessments/history` -> Group by local `LocalDate` -> Render month grid with bleeding color dots + symptom severity indicators -> Tap any day to inspect flow, hot flashes, and domain scores in a bottom detail card.
- **Symptoms & Factors**: Body Hotspot Map (4 regions over last 30 days) + Trigger & Habit Correlator (daily toggles stored locally in Room, computing deltas once `>= 3` days logged).

### Flow 6: Medications & Adherence
- Fetch `GET /api/v1/medications/` and `GET /api/v1/medications/adherence` -> Display today's checklist + 30-day compliance ring -> Tap checkbox (`POST .../toggle`), Add (`POST /medications/`), or Delete (`DELETE /medications/{id}`).

### Flow 7: Care Team, Telehealth, Care Companion & Labs
- **Appointments**: `GET /api/v1/alerts/appointments` -> Upcoming & History filter -> Request new visit (`POST /api/v1/alerts/appointments`) -> Tap active Jitsi `meeting_link` to launch in Chrome Custom Tabs / external browser.
- **Chat**: `GET /api/v1/messages/` & `POST /api/v1/messages/` with pull-to-refresh / polling while screen active.
- **Care Companion**: Manage Questions (`GET/POST/PATCH/DELETE /care-companion/questions`), preview & save Consultation Prep (`/care-companion/prep/preview`, `/prep`), and explicitly share with doctor (`/care-companion/prep/{id}/share`).
- **Labs**: `GET /api/v1/labs/reports` -> Upload PDF/Image (`ActivityResultContracts.GetContent` / camera -> `POST /labs/upload`) -> Review OCR analytes & verify (`PUT /labs/reports/{id}/verify`).

### Flow 8: Insights, Health Journey & Clinical Reports
- **Insights**: Combine `/alerts/`, `/anomalies/patient/{id}`, and `/analytics/differential` -> Acknowledge/dismiss anomalies -> Bookmark to Saved Insights.
- **Health Journey**: 5 tabs — Timeline (`/journey/timeline`), Journal (`/journey/journal`), Milestones (`/journey/milestones`), Saved Insights (`/journey/saved-insights`), Weekly Reflection (`/journey/reflection`).
- **Reports**: Generate summary (`POST /reports/generate?days=...`) -> Preview -> Download PDF (`GET /reports/download-pdf`) via `OkHttp` Bearer header (NOT token-in-URL) to app cache + `FileProvider` share/view sheet.

### Flow 9: My MenoCare & Settings
- Edit display name, health priorities (max 3), personal goals CRUD, link/unlink doctor via practice code, theme mode (`light/dark/system`), 5 accent palettes, text scale, and Sign Out.
