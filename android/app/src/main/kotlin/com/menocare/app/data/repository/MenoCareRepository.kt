package com.menocare.app.data.repository

import android.content.Context
import com.menocare.app.core.network.ApiClient
import com.menocare.app.core.network.TokenManager
import com.menocare.app.data.api.MenoCareApiService
import com.menocare.app.data.model.*
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.File
import java.time.LocalDate
import java.time.ZoneId

class MenoCareRepository(
    private val api: MenoCareApiService = ApiClient.service
) {
    suspend fun login(email: String, password: String): Result<AuthTokenResponse> = runCatching {
        val resp = api.loginFlat(LoginRequest(email.trim(), password))
        TokenManager.saveToken(resp.accessToken)
        TokenManager.saveUserData(
            role = resp.role,
            name = resp.fullName,
            email = email.trim(),
            userId = resp.userId,
            profileId = resp.profileId.orEmpty()
        )
        resp
    }

    suspend fun registerPatient(request: RegisterPatientRequest): Result<AuthTokenResponse> = runCatching {
        val resp = api.registerPatient(request)
        TokenManager.saveToken(resp.accessToken)
        TokenManager.saveUserData(
            role = resp.role,
            name = resp.fullName,
            email = request.email.trim(),
            userId = resp.userId,
            profileId = resp.profileId.orEmpty()
        )
        resp
    }

    suspend fun getMe(): Result<UserProfile> = runCatching { api.getMe() }
    suspend fun getPatientProfile(): Result<PatientProfileFull> = runCatching { api.getPatientProfileFull() }

    suspend fun linkDoctor(practiceCode: String): Result<LinkDoctorResponse> = runCatching {
        api.linkDoctorTyped(LinkDoctorRequest(practiceCode.trim()))
    }

    suspend fun unlinkDoctor(): Result<Unit> = runCatching {
        api.unlinkDoctor()
        Unit
    }

    suspend fun getPersonalisation(): Result<PersonalisationProfileDto> = runCatching { api.getPersonalisation() }
    suspend fun updatePersonalisation(req: PersonalisationUpdateRequest): Result<PersonalisationProfileDto> =
        runCatching { api.updatePersonalisation(req) }

    suspend fun getPatientOverview(days: Int = 30): Result<PatientOverviewResponseDto> = runCatching {
        val tz = ZoneId.systemDefault().id
        val today = LocalDate.now().toString()
        api.getPatientOverview(days = days, timezone = tz, clientDate = today)
    }

    suspend fun getCharts(days: Int = 30): Result<AnalyticsChartsDto> = runCatching { api.getCharts(days = days) }
    suspend fun getBackendCharts(days: Int = 30): Result<BackendAnalyticsChartsDto> = runCatching { api.getBackendCharts(days = days) }
    suspend fun getDifferential(): Result<DifferentialResponseDto> = runCatching { api.getDifferential() }
    suspend fun getPatientAnomalies(patientId: String): Result<List<ClinicalTrendAnomalyDto>> =
        runCatching { api.getPatientAnomalies(patientId) }
    suspend fun acknowledgeAnomaly(id: String): Result<ClinicalTrendAnomalyDto> =
        runCatching { api.acknowledgeAnomaly(id) }
    suspend fun dismissAnomaly(id: String): Result<ClinicalTrendAnomalyDto> =
        runCatching { api.dismissAnomaly(id) }

    suspend fun quickFlashLog(): Result<AssessmentResponse> = runCatching {
        api.submitDailyAssessment(DailyAssessmentRequest(quickFlashLogged = true))
    }

    suspend fun getDailyAdaptiveSession(targetDate: String? = null): Result<AdaptiveSessionDto> =
        runCatching { api.getDailyAdaptiveSession(targetDate) }

    suspend fun saveAdaptiveDraft(sessionId: String, req: DraftSaveRequest): Result<DraftSaveResponse> =
        runCatching { api.saveAdaptiveDraft(sessionId, req) }

    suspend fun completeAdaptiveSession(sessionId: String, req: SessionCompleteRequest): Result<SessionCompleteResponse> =
        runCatching { api.completeAdaptiveSession(sessionId, req) }

    suspend fun classifySymptoms(text: String, inputMethod: String = "text"): Result<ClassificationResult> =
        runCatching { api.classifySymptoms(ClassifySymptomsRequest(text = text, inputMethod = inputMethod)) }

    suspend fun confirmSymptoms(extractionId: String, req: ConfirmSymptomsRequest): Result<Unit> = runCatching {
        api.confirmSymptoms(extractionId, req)
        Unit
    }

    suspend fun submitBaselineMrs(req: BaselineMrsRequest): Result<BaselineMrsResponse> =
        runCatching { api.submitBaselineMrsTyped(req) }

    suspend fun getAssessmentHistory(): Result<List<AssessmentHistoryItemDto>> =
        runCatching { api.getAssessmentHistory() }

    suspend fun getMedications(): Result<List<BackendMedicationDto>> = runCatching { api.getPatientMedications() }
    suspend fun createMedication(req: CreateMedicationRequest): Result<MedicationDto> =
        runCatching { api.createMedication(req) }
    suspend fun toggleMedication(id: String): Result<Unit> = runCatching {
        api.toggleMedication(id)
        Unit
    }
    suspend fun deleteMedication(id: String): Result<Unit> = runCatching {
        api.deleteMedication(id)
        Unit
    }
    suspend fun getAdherenceStats(): Result<BackendAdherenceDto> = runCatching { api.getBackendAdherenceStats() }

    suspend fun getAlerts(): Result<List<BackendAlertDto>> = runCatching { api.getBackendAlerts() }
    suspend fun acknowledgeAlert(id: String): Result<Unit> = runCatching {
        api.acknowledgeAlert(id)
        Unit
    }

    suspend fun getAppointments(): Result<List<BackendAppointmentDto>> = runCatching { api.getBackendAppointments() }
    suspend fun requestAppointment(req: RequestAppointmentRequest): Result<AppointmentDto> =
        runCatching { api.requestAppointment(req) }

    suspend fun getMessages(): Result<List<BackendMessageDto>> = runCatching { api.getBackendMessages() }
    suspend fun sendMessage(text: String): Result<MessageDto> =
        runCatching { api.sendMessage(SendMessageRequest(messageText = text)) }

    suspend fun getLabReports(): Result<List<BackendLabReportDto>> = runCatching { api.getBackendLabReports() }
    suspend fun uploadLabReport(
        bytes: ByteArray,
        fileName: String,
        mimeType: String
    ): Result<BackendLabReportDto> = runCatching {
        val body = bytes.toRequestBody(mimeType.toMediaTypeOrNull())
        val part = MultipartBody.Part.createFormData("file", fileName, body)
        api.uploadLabReport(part)
    }
    suspend fun verifyLabReport(reportId: String, req: VerifyLabReportRequest): Result<BackendLabReportDto> =
        runCatching { api.verifyLabReport(reportId, req) }

    suspend fun getJourneyTimeline(): Result<TimelineResponseDto> = runCatching { api.getJourneyTimeline() }
    suspend fun getJournalEntries(query: String? = null): Result<List<JournalEntryDto>> =
        runCatching { api.getJournalEntries(query = query) }
    suspend fun createJournalEntry(req: JournalEntryCreateRequest): Result<JournalEntryDto> =
        runCatching { api.createJournalEntry(req) }
    suspend fun deleteJournalEntry(id: String): Result<Unit> = runCatching {
        api.deleteJournalEntry(id)
        Unit
    }
    suspend fun getMilestones(): Result<List<MilestoneDto>> = runCatching { api.getMilestones() }
    suspend fun getSavedInsights(): Result<List<SavedInsightDto>> = runCatching { api.getSavedInsights() }
    suspend fun createSavedInsight(req: SavedInsightCreateRequest): Result<SavedInsightDto> =
        runCatching { api.createSavedInsight(req) }
    suspend fun deleteSavedInsight(id: String): Result<Unit> = runCatching {
        api.deleteSavedInsight(id)
        Unit
    }
    suspend fun getWeeklyReflection(days: Int = 7): Result<WeeklyReflectionDto> =
        runCatching { api.getWeeklyReflection(days) }

    suspend fun getCareCompanionOverview(): Result<CareCompanionOverviewDto> =
        runCatching { api.getCareCompanionOverview() }
    suspend fun getDoctorQuestions(): Result<List<DoctorQuestionDto>> = runCatching { api.getDoctorQuestions() }
    suspend fun createDoctorQuestion(req: DoctorQuestionCreateRequest): Result<DoctorQuestionDto> =
        runCatching { api.createDoctorQuestion(req) }
    suspend fun updateDoctorQuestion(id: String, req: DoctorQuestionUpdateRequest): Result<DoctorQuestionDto> =
        runCatching { api.updateDoctorQuestion(id, req) }
    suspend fun deleteDoctorQuestion(id: String): Result<Unit> = runCatching {
        api.deleteDoctorQuestion(id)
        Unit
    }
    suspend fun getConsultationPreps(): Result<List<ConsultationPrepDto>> = runCatching { api.getConsultationPreps() }
    suspend fun previewConsultationPrep(days: Int = 30): Result<ConsultationPrepDto> =
        runCatching { api.previewConsultationPrep(ConsultationPrepRequest(days = days)) }
    suspend fun saveConsultationPrep(title: String, days: Int = 30): Result<ConsultationPrepDto> =
        runCatching { api.saveConsultationPrep(ConsultationPrepRequest(title = title, days = days)) }
    suspend fun shareConsultationPrep(prepId: String): Result<ConsultationPrepDto> =
        runCatching { api.shareConsultationPrep(prepId) }

    suspend fun getPersonalGoals(): Result<List<PersonalGoalDto>> = runCatching { api.getPersonalGoals() }
    suspend fun createPersonalGoal(req: PersonalGoalCreateRequest): Result<PersonalGoalDto> =
        runCatching { api.createPersonalGoal(req) }
    suspend fun updatePersonalGoal(id: String, req: PersonalGoalUpdateRequest): Result<PersonalGoalDto> =
        runCatching { api.updatePersonalGoal(id, req) }
    suspend fun deletePersonalGoal(id: String): Result<Unit> = runCatching {
        api.deletePersonalGoal(id)
        Unit
    }

    suspend fun generateClinicalReport(days: Int = 30): Result<ClinicalReportResponseDto> =
        runCatching { api.generateClinicalReport(days) }

    suspend fun downloadClinicalReportPdf(context: Context, days: Int = 30): Result<File> = runCatching {
        val responseBody = api.downloadClinicalReportPdf(days)
        val reportsDir = File(context.cacheDir, "reports").apply { mkdirs() }
        val outFile = File(reportsDir, "MenoCare_Report_${days}d_${LocalDate.now()}.pdf")
        responseBody.byteStream().use { input ->
            outFile.outputStream().use { output ->
                input.copyTo(output)
            }
        }
        outFile
    }
}
