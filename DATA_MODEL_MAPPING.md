# MenoCare Data Model Mapping

**Source Basis:** `backend/app/models/__init__.py`, `backend/app/schemas/__init__.py`, `frontend/src/types/*.ts`, `android/app/src/main/kotlin/com/menocare/app/data/model/Models.kt`

---

## 1. Core Identity & Clinical Profile Models

| Backend Model (`models/__init__.py`) | Key Backend Fields | Web Type (`frontend/src/types/`) | Existing Android DTO (`Models.kt`) | Migration / Parity Notes |
| :--- | :--- | :--- | :--- | :--- |
| `User` (`users`) | `id` (UUID), `email`, `role` (`patient\|doctor\|admin`), `full_name`, `is_active` | `User` (`client.ts`) | `UserProfile` (`id`, `email`, `full_name`, `role`) | Add `isActive: Boolean?`, `profileId: String?` on `LoginResponse` |
| `PatientProfile` (`patient_profiles`) | `id`, `user_id`, `birth_year`, `straw_stage`, `surgical_history` (JSON), `current_medications` (JSON) | `PatientProfile` | `PatientProfile` (`id`, `user_id`, `birth_year`, `straw_stage`, `surgical_history`, `current_medications`, `linked_doctor`) | Verify `linked_doctor` nested object fields (`doctor_name`, `clinic_name`, `clinic_phone`, `linked_at`) |
| `PatientDoctorAccess` | `patient_id`, `doctor_id`, `linked_via_code`, `status` (`active\|revoked`), `linked_at`, `revoked_at` | Returned inside `PatientProfile.linked_doctor` | Partial | Support `linkDoctor` and `unlinkDoctor` |

---

## 2. Questionnaire, Check-In & Symptom Models

| Backend Model | Key Backend Fields | Existing Android DTO | Required Android DTO Additions |
| :--- | :--- | :--- | :--- |
| `QuestionnaireSession` (`questionnaire_sessions`) | `id`, `patient_id`, `assessment_date`, `status` (`in_progress\|completed\|interrupted`), `core_question_codes` (7), `rotating_question_codes` (6), `adaptive_question_codes` (0–2), `answers` (JSON), `questionnaire_version` | **Missing** | `AdaptiveSessionDto`, `AdaptiveQuestionDto` (`code`, `question_text`, `domain`, `input_type`, `options`, `requires_frequency`, `tier`), `DraftSaveRequest`, `SessionCompleteRequest` |
| `PatientRotationTracker` | `cycle_number`, `cycle_start_date`, `assigned_pool_history`, `completed_pool_history`, `unanswered_recovery_pool` | **Missing** | `RotationStatusDto` |
| `Assessment` & `Response` | `assessment_date`, `time_to_complete_seconds`, `question_code`, `intensity` (0–4), `frequency_count`, `functional_impact` (0–3), `notes` | `DailyAssessmentRequest`, `AssessmentResponse` | Add `AssessmentHistoryItemDto` matching `/assessments/history` (`responses`, `bleeding` map) |
| `BleedingRecord` | `record_date`, `status` (`none\|spotting\|light\|normal\|heavy`), `duration_days`, `has_clots`, `basal_body_temp`, `pelvic_pain_intensity` (0–4) | `menstrualFlow: String?` in `DailyAssessmentRequest` | Map `bleeding` history entries cleanly for `PatientCalendarScreen` |
| `SymptomExtraction` (`symptom_extractions`) | `id`, `input_method`, `raw_input_text`, `reviewed_transcript`, `extracted_candidates`, `confirmed_categories`, `rejected_categories`, `added_manually_categories`, `clarification_requested`, `clarification_prompt` | `ClassifySymptomsRequest`, `ClassificationResult`, `ConfirmSymptomsRequest` | Add `SymptomTaxonomyItemDto` for `GET /symptoms/taxonomy` and `SymptomHistoryItemDto` |

---

## 3. Analytics, Alerts, Differential & Labs

| Backend Payload / Model | Key Fields | Existing Android DTO | Required Android DTO Additions |
| :--- | :--- | :--- | :--- |
| `GET /analytics/patient-overview` (`patientOverview.ts`) | `metric_version` (`"2.0.0"`), `period_days`, `daily_pulse`, `burden_series` (`date`, `burden`, `complete`), `domain_averages`, `distribution_groups` (4), `symptom_explorer` (rows with `avg_intensity`, `frequency_pct`, `trend`), `sleep_cycle_summary` | **Missing** | Full `PatientOverviewDto` family matching `frontend/src/types/patientOverview.ts` |
| `GET /analytics/charts` | `vasomotor_trend`, `sleep_trend`, `mood_trend`, `cognitive_trend`, `adherence` | `AnalyticsChartsDto`, `ChartPoint` | Verify field names (`date`, `raw_score`, `sma_7`, `sma_30`) match backend response |
| `GET /analytics/differential` | 15-condition differential evaluation (`condition_code`, `condition_name`, `tier`, `confidence_score`, `is_gated`, `evidence`) | **Missing** | `DifferentialScreeningDto` |
| `AnomalyAlert` (`anomaly_alerts`) | `id`, `trigger_type`, `condition_code`, `condition_name`, `confidence_score`, `severity_level` (`warning\|urgent\|emergency`), `description`, `recommended_action`, `is_acknowledged_by_patient` | `AlertDto` | Ensure `severity_level` & `description` map cleanly (note backend bug where `care_companion.py` references `al.explanation`) |
| `ClinicalTrendAnomaly` | `id`, `observation_type`, `detection_date`, `comparison_period_days`, `reason_for_flagging`, `status` (`unreviewed\|acknowledged\|dismissed\|action_taken`) | **Missing** | `ClinicalTrendAnomalyDto` |
| `LabReport` & `LabAnalyte` | `id`, `file_name`, `report_date`, `status` (`pending_verification\|verified`), `raw_ocr_text`, `analytes` (`analyte_name`, `numeric_value`, `unit`, `reference_range_low`, `reference_range_high`, `flag`, `is_verified_by_user`) | `LabReportDto`, `LabAnalyte` | Add `VerifyLabReportRequest` (`report_date`, `analytes`) |

---

## 4. Medications, Telehealth, Messaging, Journey, Care Companion & Settings

| Backend Model | Key Backend Fields | Existing Android DTO | Required Android DTO Additions |
| :--- | :--- | :--- | :--- |
| `PatientMedication` & `MedicationLog` | `id`, `name`, `dosage`, `frequency`, `category`, `instructions`, `is_active`, `taken_today` | `MedicationDto`, `CreateMedicationRequest`, `AdherenceStats` | Wire `AdherenceStats` (`adherence_pct`, `taken_count`, `expected_count`) & `DELETE` |
| `AppointmentRequest` | `id`, `patient_id`, `doctor_id`, `requested_date`, `reason`, `status`, `meeting_link`, `doctor_notes` | `AppointmentDto`, `RequestAppointmentRequest` | Wire `meeting_link` & `doctor_notes` into `PatientTelehealthScreen` |
| `PatientDoctorMessage` | `id`, `patient_id`, `doctor_id`, `sender_role`, `message_text`, `is_read`, `created_at` | `MessageDto`, `SendMessageRequest` | Add `createdAt` formatting for local timezone |
| `PatientPersonalisationProfile` | `preferred_display_name`, `health_priorities` (max 3), `explanation_style`, `default_reporting_period`, `weekly_reflections_enabled`, reminder fields, `appearance_mode`, `accent_palette`, `text_scale`, `display_density`, `motion_preference` | **Missing** | `PersonalisationProfileDto`, `PersonalisationUpdateRequest` |
| `PatientPersonalGoal` | `id`, `title`, `category`, `target_description`, `status`, `progress_pct` | **Missing** | `PersonalGoalDto`, `CreatePersonalGoalRequest`, `UpdatePersonalGoalRequest` |
| `PatientJournalEntry`, `PatientMilestone`, `PatientSavedInsight` | Journal (`title`, `body`, `category`, `mood_tag`), Milestones (`milestone_key`, `achieved_at`), Saved Insights (`item_type`, `ref_id`, `note`) | **Missing** | `JournalEntryDto`, `MilestoneDto`, `SavedInsightDto`, `TimelineItemDto`, `WeeklyReflectionDto` |
| `PatientDoctorQuestion`, `PatientConsultationPrep` | Questions (`question_text`, `category`, `status`, `priority`), Prep (`title`, `summary_payload`, `shared_at`) | **Missing** | `DoctorQuestionDto`, `ConsultationPrepDto`, `CareCompanionOverviewDto` |

---

## 5. Offline / Local Caching Strategy (Recommended for Android)

- **Auth Tokens & User Role**: `EncryptedSharedPreferences` (Android Keystore `MasterKey`) — **replacing** plain `SharedPreferences`.
- **Theme & Accessibility Preferences**: `DataStore<Preferences>` synced bidirectionally with `/api/v1/patients/personalisation`.
- **Draft Check-In & Journal Auto-Save**: Local `DataStore` or `Room` draft cache so network drops mid-questionnaire never lose patient answers, synced to `/adaptive/session/{id}/draft` when online.
- **Trigger & Habit Correlator (`TriggerCorrelatorCard`)**: Currently `localStorage`-only on web (`menocare_daily_factors_${userId}`). Persist in local `Room` table keyed by `userId + localDate` on Android, and flag backend sync as a future enhancement.
