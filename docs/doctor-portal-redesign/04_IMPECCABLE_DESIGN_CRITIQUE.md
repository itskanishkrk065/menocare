# 04 — Impeccable Design Critique of the Prior Doctor Portal

## Audit Question Applied to Every Component
> *"Does this component help the doctor understand something, decide something, or perform an action?"*

---

## Findings & Critique

| # | Screen / Component | Existing Problem | Why It Harmed the Experience | Recommended Change | Expected Improvement |
|---|---|---|---|---|---|
| 1 | `DailyCommandCenter` | **Generic 4-KPI Card Grid** competing equally with the review queue. | Forced the clinician to scan 4 identical rounded boxes before seeing who actually needs attention. | Replace with an editorial greeting + compact **hairline-divided summary strip**. | Immediate focus on the **Clinical Review Queue** and today's visits. |
| 2 | `DailyCommandCenter` | **Verbose Clinical Observation Wall** + unsupported `% Confidence` prefixes. | Multi-line alert cards filled the viewport with repetitive prose and opaque percentages. | Use concise queue rows (Patient, Finding, Severity, Date) + slide-over **Observation Detail Drawer**; strip `% Confidence` prefixes. | Faster triage scan; zero loss of clinical detail. |
| 3 | `PatientDirectoryView` | **Prominent Clinic Pairing Code Banner** at top of directory. | Consumed prime above-the-fold space on an administrative code irrelevant to finding patients. | Remove banner from directory; relocate pairing code management to **Doctor Settings** (`Account & Pairing Code`). | Directory immediately serves patient search, filtering, and chart access. |
| 4 | `PatientDirectoryView` | **`current_medications` runtime crash** when backend returned an array vs string during search filtering. | Typing in the search bar could throw `.toLowerCase is not a function`. | Normalize `current_medications` safely (`Array.isArray` vs `string`) before filtering. | Reliable, crash-free cohort search. |
| 5 | `ConsultationsHub` & Schedule | **Past uncompleted appointments shown as "Upcoming"**. | Misled clinicians about which visits were actually ahead vs overdue for completion/cancellation. | Strictly partition by date (`Today`, `Upcoming`, `Past · Action Needed`, `Completed`, `Cancelled`). | Accurate clinic schedule and zero missed follow-ups. |
| 6 | `DiagnosticsHub` & `PatientDirectoryView` | **Hardcoded fallback sample panels / fake patients**. | Mixed synthetic placeholder data with real clinical records. | Bind strictly to live `api.listLabReports(patientId)` and real `/doctors/patients` responses. | 100% clinical data integrity. |
| 7 | `PatientProfileView` | **Raw symptom codes (`MD_MS`, `MD_AN`, `SO_FT`)** rendered in Timeline badges. | Exposed internal schema codes instead of readable clinical terms. | Map codes to human-readable labels (`Mood Swings`, `Anxiety`, `Fatigue`). | Clean, clinician-ready check-in history. |
| 8 | `DoctorDashboard` / Shell | **Static / non-editable Doctor Settings**. | Clinicians had no way to update their name, specialty, license, or clinic details, nor access Appearance themes like patients can. | Build full `DoctorSettingsView` backed by `PUT /api/v1/doctors/profile` + shared `OFFICIAL_PALETTES` theme manager. | Parity with Patient Portal settings and real profile persistence. |
| 9 | `DoctorBottomNav` | **Missing mobile `Settings` entry**. | Mobile clinicians could not reach Doctor Settings from the bottom bar. | Add compact `Settings` tab to `DoctorBottomNav`. | Full feature parity on `390px` viewports. |
