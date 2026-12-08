# MenoCare Backend API Inventory

**Base URL:** `/api/v1` (mounted in `backend/app/main.py`)  
**Auth Scheme:** `Authorization: Bearer <JWT>` (`HS256`, 7-day expiry). Note: `get_current_user` also accepts `?token=` query parameter (flagged in `SECURITY_AND_PRIVACY_AUDIT.md`).

---

## 1. System & Authentication (`/api/v1/auth`)

| Method | Path | Auth / Role | Request / Query | Response | Android Retrofit Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | — | `{status, service, version}` | Missing |
| `POST` | `/api/v1/auth/register` | Public | `UserCreate` (`email`, `password`, `full_name`, `role`, `birth_year`, `straw_stage`, `amenorrhea_days`, `prior_conditions`, `surgical_history`, `current_medications`, `doctor_practice_code`, ...) | `201` `Token` | **Missing** (Android uses local mock!) |
| `POST` | `/api/v1/auth/login` | Public | `UserLogin` (`email`, `password`) | `Token` (`access_token`, `token_type`, `user_id`, `role`, `full_name`, `profile_id`) | Implemented |
| `GET` | `/api/v1/auth/me` | `get_current_user` | — | `UserResponse` | Implemented |

---

## 2. Patient Profile, Doctor Linking, Personalisation & Goals (`/api/v1/patients`)

| Method | Path | Auth / Role | Request / Query | Response | Android Retrofit Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/patients/profile` | Patient | — | `PatientProfileResponse` | Implemented |
| `POST` | `/api/v1/patients/link-doctor` | Patient | `LinkDoctorRequest` (`practice_code`) | `{success, message, doctor_name, clinic_name, clinic_phone}` | Implemented in interface, unused in UI |
| `DELETE` | `/api/v1/patients/unlink-doctor` | Patient | — | `{success, message}` | Missing |
| `GET` | `/api/v1/patients/personalisation` | Patient | — | `PersonalisationProfileResponse` | Missing |
| `PUT` | `/api/v1/patients/personalisation` | Patient | `PersonalisationPreferencesUpdate` | `PersonalisationProfileResponse` | Missing |
| `GET` | `/api/v1/patients/goals` | Patient | — | `list[PersonalGoalResponse]` | Missing |
| `POST` | `/api/v1/patients/goals` | Patient | `PersonalGoalCreate` | `201` `PersonalGoalResponse` | Missing |
| `PATCH` | `/api/v1/patients/goals/{goal_id}` | Patient | `PersonalGoalUpdate` | `PersonalGoalResponse` | Missing |
| `DELETE` | `/api/v1/patients/goals/{goal_id}` | Patient | — | `{success, id}` | Missing |
| `GET` | `/api/v1/patients/dashboard-layout` | Patient | — | `DashboardLayoutPayload` | Missing (Web-only grid; optional on Android) |
| `PUT` | `/api/v1/patients/dashboard-layout` | Patient | `DashboardLayoutPayload` | `DashboardLayoutPayload` | Missing |
| `POST` | `/api/v1/patients/dashboard-layout/reset` | Patient | — | `DashboardLayoutPayload` | Missing |

---

## 3. Assessments & Adaptive Questionnaire (`/api/v1/assessments`, `/api/v1/adaptive`)

| Method | Path | Auth / Role | Request / Query | Response | Android Retrofit Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/assessments/questions/sentinel` | Public | — | 6 `DAILY_SENTINEL_ITEMS` | Implemented |
| `GET` | `/api/v1/assessments/questions/mrs` | Public | — | 11 `MRS_QUESTIONS` | Implemented |
| `POST` | `/api/v1/assessments/daily` | Patient | `DailyCheckInRequest` | `AssessmentResponse` (upserts assessment + runs `AnomalyAlertEngine`) | Implemented |
| `GET` | `/api/v1/assessments/history` | Patient | — | Longitudinal assessments + bleeding map | Implemented in interface, unused in UI |
| `POST` | `/api/v1/assessments/baseline-mrs` | Patient | `BaselineMRSRequest` | MRS total/subscale scores + STRAW+10 stage | Implemented |
| `GET` | `/api/v1/adaptive/questions/bank` | Public | — | `CORE_QUESTIONS` (7) + `ROTATING_QUESTION_BANK` (18) | Missing |
| `GET` | `/api/v1/adaptive/session/daily` | Patient | Query: `target_date` (optional) | `QuestionnaireSession` (7 core + 6 rotating + 0–2 adaptive) | **Missing** |
| `POST` | `/api/v1/adaptive/session/{session_id}/draft` | Patient | `DraftSaveRequest` (`answers`) | Updated session + recalculated adaptive follow-ups | **Missing** |
| `POST` | `/api/v1/adaptive/session/{session_id}/complete` | Patient | `SessionCompleteRequest` (`final_answers`, `time_to_complete_seconds`) | Completed session + persisted `Assessment`/`Response`/`BleedingRecord` | **Missing** |
| `GET` | `/api/v1/adaptive/rotation/status` | Patient | — | Cycle number, coverage %, completed codes, recovery count | Missing |

---

## 4. Symptom Intake (`/api/v1/symptoms`)

| Method | Path | Auth / Role | Request / Query | Response | Android Retrofit Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/symptoms/taxonomy` | Public | — | 30 `APPROVED_TAXONOMY` categories | Missing |
| `POST` | `/api/v1/symptoms/classify` | Patient | `SymptomClassificationRequest` (`text`, `input_method`, `reviewed_transcript`, `assessment_id`) | `SymptomExtraction` candidates + confidence + negation | Implemented |
| `POST` | `/api/v1/symptoms/{extraction_id}/confirm` | Patient | `SymptomConfirmationRequest` (`confirmed_codes`, `rejected_codes`, `added_codes`) | Updated `SymptomExtraction` provenance | Implemented in interface, never called |
| `GET` | `/api/v1/symptoms/history` | Patient | — | `list[SymptomExtraction]` | Missing |

---

## 5. Analytics, Anomalies & Clinical Alerts (`/api/v1/analytics`, `/api/v1/anomalies`, `/api/v1/alerts`)

| Method | Path | Auth / Role | Request / Query | Response | Android Retrofit Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/analytics/patient-overview` | User (patient own / doctor w/ link) | Query: `days` (`7|30|60|90`), `tz`, `client_date`, `patient_id` | `metric_version="2.0.0"` overview payload (`burden_series`, domain averages, distribution, trends) | **Missing** |
| `GET` | `/api/v1/analytics/charts` | User | Query: `days` (7–365), `patient_id` | `AnalyticsChartsDto` (SMA-7/SMA-30, Mann-Kendall trends, adherence) | Implemented |
| `GET` | `/api/v1/analytics/differential` | User | Query: `patient_id` | 15-condition differential screening matrix | Missing |
| `GET` | `/api/v1/anomalies/patient/{patient_id}` | User (**IDOR risk**) | Query: `status_filter` | `list[ClinicalTrendAnomaly]` | Missing |
| `POST` | `/api/v1/anomalies/{anomaly_id}/acknowledge` | User (**IDOR risk**) | `AnomalyFeedbackRequest` (optional) | Updated anomaly | Missing |
| `POST` | `/api/v1/anomalies/{anomaly_id}/dismiss` | User (**IDOR risk**) | `AnomalyFeedbackRequest` (optional) | Updated anomaly | Missing |
| `GET` | `/api/v1/alerts/` | User (patient/doctor own) | — | `list[AnomalyAlertResponse]` | Implemented in interface, unused in patient UI |
| `POST` | `/api/v1/alerts/{alert_id}/acknowledge` | User (**IDOR risk**) | — | Updated `AnomalyAlertResponse` | Implemented in interface |
| `GET` | `/api/v1/alerts/appointments` | User (patient/doctor own) | — | `list[AppointmentRequestResponse]` | Implemented in interface, unused in patient UI |
| `POST` | `/api/v1/alerts/appointments` | Patient (linked) | `AppointmentRequestCreate` (`requested_date`, `reason`, `alert_id`) | `AppointmentRequestResponse` | Implemented in interface, unused in patient UI |

---

## 6. Medications, Labs, Messaging & Reports (`/api/v1/medications`, `/api/v1/labs`, `/api/v1/messages`, `/api/v1/reports`)

| Method | Path | Auth / Role | Request / Query | Response | Android Retrofit Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/medications/` | User | Query: `patient_id` (doctor only) | `list[MedicationDto]` | Implemented |
| `POST` | `/api/v1/medications/` | Patient | `MedicationCreate` | `MedicationDto` | Implemented |
| `POST` | `/api/v1/medications/{medication_id}/toggle` | Patient | — | Toggled log state | Implemented |
| `DELETE` | `/api/v1/medications/{medication_id}` | Patient | — | Soft-delete (`is_active=False`) | Missing |
| `GET` | `/api/v1/medications/adherence` | User | Query: `patient_id` (doctor only) | `AdherenceStats` (30-day compliance %) | Implemented in interface, unused in UI |
| `POST` | `/api/v1/labs/upload` | Patient | Multipart `file` (PDF/PNG/JPEG/TIFF) | `201` `LabReportResponse` (OCR analytes) | Missing |
| `GET` | `/api/v1/labs/reports` | User | Query: `patient_id` (doctor only) | `list[LabReportResponse]` | Implemented in interface, unused in UI |
| `PUT` | `/api/v1/labs/reports/{report_id}/verify` | Patient | `VerifyLabReportRequest` | Verified `LabReportResponse` + re-runs `AnomalyAlertEngine` | Missing |
| `GET` | `/api/v1/messages/` | User | Query: `patient_id` (doctor only) | `list[MessageDto]` | Implemented |
| `POST` | `/api/v1/messages/` | User | `MessageCreate` (`message_text`, `patient_id`) | `MessageDto` | Implemented |
| `POST` | `/api/v1/reports/generate` | User | Query: `patient_id`, `days` (7–90) | `ClinicalReport` + AI/template summary | Missing |
| `GET` | `/api/v1/reports/download-pdf` | User | Query: `patient_id`, `days` (7–90) | Binary `application/pdf` stream | Missing |

---

## 7. Health Journey & Care Companion (`/api/v1/journey`, `/api/v1/care-companion`)

| Method | Path | Auth / Role | Request / Query | Response | Android Retrofit Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/journey/timeline` | Patient | Query: `category`, `priority`, `start_date`, `end_date`, `limit`, `offset` | `TimelineResponse` | Missing |
| `GET` | `/api/v1/journey/journal` | Patient | Query: `q`, `category`, `limit`, `offset` | `list[JournalEntryResponse]` | Missing |
| `POST` | `/api/v1/journey/journal` | Patient | `JournalEntryCreate` | `201` `JournalEntryResponse` | Missing |
| `PATCH` | `/api/v1/journey/journal/{entry_id}` | Patient | `JournalEntryUpdate` | `JournalEntryResponse` | Missing |
| `DELETE` | `/api/v1/journey/journal/{entry_id}` | Patient | — | `{success, id}` | Missing |
| `GET` | `/api/v1/journey/milestones` | Patient | — | `list[MilestoneResponse]` | Missing |
| `GET` | `/api/v1/journey/saved-insights` | Patient | Query: `item_type` | `list[SavedInsightResponse]` | Missing |
| `POST` | `/api/v1/journey/saved-insights` | Patient | `SavedInsightCreate` | `201` `SavedInsightResponse` | Missing |
| `PATCH` | `/api/v1/journey/saved-insights/{bookmark_id}` | Patient | `SavedInsightUpdate` | `SavedInsightResponse` | Missing |
| `DELETE` | `/api/v1/journey/saved-insights/{bookmark_id}` | Patient | — | `{success, id}` | Missing |
| `GET` | `/api/v1/journey/reflection` | Patient | Query: `days` (7–30) | `WeeklyReflectionResponse` | Missing |
| `GET` | `/api/v1/care-companion/overview` | Patient | — | Care Companion summary | Missing |
| `GET` | `/api/v1/care-companion/questions` | Patient | Query: `status`, `category` | `list[DoctorQuestionResponse]` | Missing |
| `POST` | `/api/v1/care-companion/questions` | Patient | `DoctorQuestionCreate` | `201` `DoctorQuestionResponse` | Missing |
| `PATCH` | `/api/v1/care-companion/questions/{question_id}` | Patient | `DoctorQuestionUpdate` | `DoctorQuestionResponse` | Missing |
| `DELETE` | `/api/v1/care-companion/questions/{question_id}` | Patient | — | `{success, id}` | Missing |
| `POST` | `/api/v1/care-companion/prep/preview` | Patient | `ConsultationPrepPreviewRequest` | Preview payload | Missing |
| `GET` | `/api/v1/care-companion/prep` | Patient | — | `list[ConsultationPrepResponse]` | Missing |
| `POST` | `/api/v1/care-companion/prep` | Patient | `ConsultationPrepSaveRequest` | `201` `ConsultationPrepResponse` | Missing |
| `POST` | `/api/v1/care-companion/prep/{prep_id}/share` | Patient | `ConsultationPrepShareRequest` (`confirm_share=True`) | Shared `ConsultationPrepResponse` | Missing |

---

## 8. Page Layouts (`/api/v1/page-layouts`)

- `GET /api/v1/page-layouts/{page_id}`, `PUT /api/v1/page-layouts/{page_id}`, `POST /api/v1/page-layouts/{page_id}/reset` — Web per-page widget layout persistence.
