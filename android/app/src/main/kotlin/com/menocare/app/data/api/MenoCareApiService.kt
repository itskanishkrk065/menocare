package com.menocare.app.data.api

import com.menocare.app.data.model.*
import okhttp3.MultipartBody
import okhttp3.ResponseBody
import retrofit2.http.*

interface MenoCareApiService {

    // --- AUTH ---
    @POST("auth/login")
    suspend fun login(@Body request: LoginRequest): LoginResponse

    @POST("auth/login")
    suspend fun loginFlat(@Body request: LoginRequest): AuthTokenResponse

    @POST("auth/register")
    suspend fun registerPatient(@Body request: RegisterPatientRequest): AuthTokenResponse

    @GET("auth/me")
    suspend fun getMe(): UserProfile

    // --- PATIENTS ---
    @GET("patients/profile")
    suspend fun getPatientProfile(): PatientProfile

    @GET("patients/profile")
    suspend fun getPatientProfileFull(): PatientProfileFull

    @POST("patients/link-doctor")
    suspend fun linkDoctor(@Body body: Map<String, String>): Map<String, String>

    @POST("patients/link-doctor")
    suspend fun linkDoctorTyped(@Body request: LinkDoctorRequest): LinkDoctorResponse

    @DELETE("patients/unlink-doctor")
    suspend fun unlinkDoctor(): Map<String, String>

    @GET("patients/personalisation")
    suspend fun getPersonalisation(): PersonalisationProfileDto

    @PUT("patients/personalisation")
    suspend fun updatePersonalisation(@Body request: PersonalisationUpdateRequest): PersonalisationProfileDto

    @GET("patients/goals")
    suspend fun getPersonalGoals(): List<PersonalGoalDto>

    @POST("patients/goals")
    suspend fun createPersonalGoal(@Body request: PersonalGoalCreateRequest): PersonalGoalDto

    @PATCH("patients/goals/{goal_id}")
    suspend fun updatePersonalGoal(
        @Path("goal_id") goalId: String,
        @Body request: PersonalGoalUpdateRequest
    ): PersonalGoalDto

    @DELETE("patients/goals/{goal_id}")
    suspend fun deletePersonalGoal(@Path("goal_id") goalId: String): Map<String, String>

    // --- ASSESSMENTS ---
    @GET("assessments/questions/sentinel")
    suspend fun getSentinelQuestions(): List<QuestionDto>

    @GET("assessments/questions/mrs")
    suspend fun getMrsQuestions(): List<QuestionDto>

    @POST("assessments/daily")
    suspend fun submitDailyAssessment(@Body request: DailyAssessmentRequest): AssessmentResponse

    @POST("assessments/baseline-mrs")
    suspend fun submitBaselineMrs(@Body answers: Map<String, Int>): AssessmentResponse

    @POST("assessments/baseline-mrs")
    suspend fun submitBaselineMrsTyped(@Body request: BaselineMrsRequest): BaselineMrsResponse

    @GET("assessments/history")
    suspend fun getAssessmentHistory(): List<AssessmentHistoryItemDto>

    // --- ADAPTIVE QUESTIONNAIRE ---
    @GET("adaptive/session/daily")
    suspend fun getDailyAdaptiveSession(@Query("target_date") targetDate: String? = null): AdaptiveSessionDto

    @POST("adaptive/session/{session_id}/draft")
    suspend fun saveAdaptiveDraft(
        @Path("session_id") sessionId: String,
        @Body request: DraftSaveRequest
    ): DraftSaveResponse

    @POST("adaptive/session/{session_id}/complete")
    suspend fun completeAdaptiveSession(
        @Path("session_id") sessionId: String,
        @Body request: SessionCompleteRequest
    ): SessionCompleteResponse

    @GET("adaptive/rotation/status")
    suspend fun getRotationStatus(): RotationStatusDto

    // --- SYMPTOM INTAKE ---
    @GET("symptoms/taxonomy")
    suspend fun getSymptomTaxonomy(): List<SymptomTaxonomyItemDto>

    @POST("symptoms/classify")
    suspend fun classifySymptoms(@Body request: ClassifySymptomsRequest): ClassificationResult

    @POST("symptoms/{id}/confirm")
    suspend fun confirmSymptoms(
        @Path("id") extractionId: String,
        @Body request: ConfirmSymptomsRequest
    ): Map<String, String>

    // --- ANALYTICS & ANOMALIES ---
    @GET("analytics/patient-overview")
    suspend fun getPatientOverview(
        @Query("days") days: Int = 30,
        @Query("tz") timezone: String? = null,
        @Query("client_date") clientDate: String? = null
    ): PatientOverviewResponseDto

    @GET("analytics/charts")
    suspend fun getCharts(
        @Query("days") days: Int = 30,
        @Query("patient_id") patientId: String? = null
    ): AnalyticsChartsDto

    @GET("analytics/charts")
    suspend fun getBackendCharts(
        @Query("days") days: Int = 30,
        @Query("patient_id") patientId: String? = null
    ): BackendAnalyticsChartsDto

    @GET("analytics/differential")
    suspend fun getDifferential(@Query("patient_id") patientId: String? = null): DifferentialResponseDto

    @GET("anomalies/patient/{patient_id}")
    suspend fun getPatientAnomalies(
        @Path("patient_id") patientId: String,
        @Query("status_filter") statusFilter: String? = null
    ): List<ClinicalTrendAnomalyDto>

    @POST("anomalies/{anomaly_id}/acknowledge")
    suspend fun acknowledgeAnomaly(@Path("anomaly_id") anomalyId: String): ClinicalTrendAnomalyDto

    @POST("anomalies/{anomaly_id}/dismiss")
    suspend fun dismissAnomaly(@Path("anomaly_id") anomalyId: String): ClinicalTrendAnomalyDto

    // --- MEDICATIONS ---
    @GET("medications/")
    suspend fun getMedications(@Query("patient_id") patientId: String? = null): List<MedicationDto>

    @GET("medications/")
    suspend fun getPatientMedications(@Query("patient_id") patientId: String? = null): List<BackendMedicationDto>

    @POST("medications/")
    suspend fun createMedication(@Body request: CreateMedicationRequest): MedicationDto

    @POST("medications/{id}/toggle")
    suspend fun toggleMedication(@Path("id") medicationId: String): Map<String, String>

    @DELETE("medications/{id}")
    suspend fun deleteMedication(@Path("id") medicationId: String): Map<String, String>

    @GET("medications/adherence")
    suspend fun getAdherenceStats(@Query("patient_id") patientId: String? = null): AdherenceStats

    @GET("medications/adherence")
    suspend fun getBackendAdherenceStats(@Query("patient_id") patientId: String? = null): BackendAdherenceDto

    // --- LABS ---
    @GET("labs/reports")
    suspend fun getLabReports(@Query("patient_id") patientId: String? = null): List<LabReportDto>

    @GET("labs/reports")
    suspend fun getBackendLabReports(@Query("patient_id") patientId: String? = null): List<BackendLabReportDto>

    @Multipart
    @POST("labs/upload")
    suspend fun uploadLabReport(@Part file: MultipartBody.Part): BackendLabReportDto

    @PUT("labs/reports/{report_id}/verify")
    suspend fun verifyLabReport(
        @Path("report_id") reportId: String,
        @Body request: VerifyLabReportRequest
    ): BackendLabReportDto

    // --- ALERTS & APPOINTMENTS ---
    @GET("alerts/")
    suspend fun getAlerts(): List<AlertDto>

    @GET("alerts/")
    suspend fun getBackendAlerts(): List<BackendAlertDto>

    @POST("alerts/{id}/acknowledge")
    suspend fun acknowledgeAlert(@Path("id") alertId: String): Map<String, String>

    @GET("alerts/appointments")
    suspend fun getAppointments(): List<AppointmentDto>

    @GET("alerts/appointments")
    suspend fun getBackendAppointments(): List<BackendAppointmentDto>

    @POST("alerts/appointments")
    suspend fun requestAppointment(@Body request: RequestAppointmentRequest): AppointmentDto

    // --- MESSAGES ---
    @GET("messages/")
    suspend fun getMessages(@Query("patient_id") patientId: String? = null): List<MessageDto>

    @GET("messages/")
    suspend fun getBackendMessages(@Query("patient_id") patientId: String? = null): List<BackendMessageDto>

    @POST("messages/")
    suspend fun sendMessage(@Body request: SendMessageRequest): MessageDto

    // --- JOURNEY ---
    @GET("journey/timeline")
    suspend fun getJourneyTimeline(
        @Query("category") category: String? = null,
        @Query("limit") limit: Int = 50,
        @Query("offset") offset: Int = 0
    ): TimelineResponseDto

    @GET("journey/journal")
    suspend fun getJournalEntries(
        @Query("q") query: String? = null,
        @Query("limit") limit: Int = 50
    ): List<JournalEntryDto>

    @POST("journey/journal")
    suspend fun createJournalEntry(@Body request: JournalEntryCreateRequest): JournalEntryDto

    @DELETE("journey/journal/{entry_id}")
    suspend fun deleteJournalEntry(@Path("entry_id") entryId: String): Map<String, String>

    @GET("journey/milestones")
    suspend fun getMilestones(): List<MilestoneDto>

    @GET("journey/saved-insights")
    suspend fun getSavedInsights(): List<SavedInsightDto>

    @POST("journey/saved-insights")
    suspend fun createSavedInsight(@Body request: SavedInsightCreateRequest): SavedInsightDto

    @DELETE("journey/saved-insights/{bookmark_id}")
    suspend fun deleteSavedInsight(@Path("bookmark_id") bookmarkId: String): Map<String, String>

    @GET("journey/reflection")
    suspend fun getWeeklyReflection(@Query("days") days: Int = 7): WeeklyReflectionDto

    // --- CARE COMPANION ---
    @GET("care-companion/overview")
    suspend fun getCareCompanionOverview(): CareCompanionOverviewDto

    @GET("care-companion/questions")
    suspend fun getDoctorQuestions(): List<DoctorQuestionDto>

    @POST("care-companion/questions")
    suspend fun createDoctorQuestion(@Body request: DoctorQuestionCreateRequest): DoctorQuestionDto

    @PATCH("care-companion/questions/{question_id}")
    suspend fun updateDoctorQuestion(
        @Path("question_id") questionId: String,
        @Body request: DoctorQuestionUpdateRequest
    ): DoctorQuestionDto

    @DELETE("care-companion/questions/{question_id}")
    suspend fun deleteDoctorQuestion(@Path("question_id") questionId: String): Map<String, String>

    @POST("care-companion/prep/preview")
    suspend fun previewConsultationPrep(@Body request: ConsultationPrepRequest): ConsultationPrepDto

    @GET("care-companion/prep")
    suspend fun getConsultationPreps(): List<ConsultationPrepDto>

    @POST("care-companion/prep")
    suspend fun saveConsultationPrep(@Body request: ConsultationPrepRequest): ConsultationPrepDto

    @POST("care-companion/prep/{prep_id}/share")
    suspend fun shareConsultationPrep(
        @Path("prep_id") prepId: String,
        @Body request: ConsultationPrepShareRequest = ConsultationPrepShareRequest(true)
    ): ConsultationPrepDto

    // --- REPORTS ---
    @POST("reports/generate")
    suspend fun generateClinicalReport(@Query("days") days: Int = 30): ClinicalReportResponseDto

    @Streaming
    @GET("reports/download-pdf")
    suspend fun downloadClinicalReportPdf(@Query("days") days: Int = 30): ResponseBody

    // --- DOCTORS (preserved for existing doctor screens) ---
    @GET("doctors/overview")
    suspend fun getDoctorOverview(): DoctorOverviewDto

    @GET("doctors/practice-code")
    suspend fun getPracticeCode(): Map<String, String>

    @GET("doctors/patients")
    suspend fun getAuthorizedPatients(): List<DoctorPatientSummary>

    @GET("doctors/patients/{id}/notes")
    suspend fun getPatientNotes(@Path("id") patientId: String): List<ClinicalNoteDto>

    @POST("doctors/patients/{id}/notes")
    suspend fun createPatientNote(
        @Path("id") patientId: String,
        @Body request: CreateClinicalNoteRequest
    ): ClinicalNoteDto

    @GET("triage/queue")
    suspend fun getTriageQueue(): List<TriageTaskDto>

    @POST("doctors/hrt-advisor")
    suspend fun evaluateHrtAdvisor(@Body request: HrtAdvisorRequest): HrtAdvisorResponse
}
