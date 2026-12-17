package com.menocare.app.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

// --- AUTH & REGISTRATION ---
@Serializable
data class RegisterPatientRequest(
    val email: String,
    val password: String,
    @SerialName("full_name") val fullName: String,
    val role: String = "patient",
    @SerialName("birth_year") val birthYear: Int = 1978,
    @SerialName("straw_stage") val strawStage: String = "early_perimenopause",
    @SerialName("amenorrhea_days") val amenorrheaDays: Int = 0,
    @SerialName("prior_conditions") val priorConditions: List<String> = emptyList(),
    @SerialName("surgical_history") val surgicalHistory: Map<String, JsonElement> = emptyMap(),
    @SerialName("current_medications") val currentMedications: List<String> = emptyList(),
    @SerialName("doctor_practice_code") val doctorPracticeCode: String? = null
)

@Serializable
data class AuthTokenResponse(
    @SerialName("access_token") val accessToken: String,
    @SerialName("token_type") val tokenType: String = "bearer",
    @SerialName("user_id") val userId: String = "",
    val role: String = "patient",
    @SerialName("full_name") val fullName: String = "",
    @SerialName("profile_id") val profileId: String? = null
)

// --- PATIENT PROFILE & DOCTOR LINK ---
@Serializable
data class LinkedDoctorInfo(
    @SerialName("doctor_id") val doctorId: String? = null,
    @SerialName("doctor_name") val doctorName: String? = null,
    @SerialName("clinic_name") val clinicName: String? = null,
    @SerialName("clinic_phone") val clinicPhone: String? = null,
    @SerialName("linked_at") val linkedAt: String? = null
)

@Serializable
data class PatientProfileFull(
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("birth_year") val birthYear: Int? = null,
    @SerialName("straw_stage") val strawStage: String? = null,
    @SerialName("linked_doctor") val linkedDoctor: LinkedDoctorInfo? = null,
    @SerialName("current_medications") val currentMedications: List<String> = emptyList()
)

@Serializable
data class LinkDoctorRequest(
    @SerialName("practice_code") val practiceCode: String
)

@Serializable
data class LinkDoctorResponse(
    val success: Boolean = true,
    val message: String = "",
    @SerialName("doctor_name") val doctorName: String? = null,
    @SerialName("clinic_name") val clinicName: String? = null,
    @SerialName("clinic_phone") val clinicPhone: String? = null
)

// --- ADAPTIVE QUESTIONNAIRE ---
@Serializable
data class AdaptiveQuestionDto(
    val code: String,
    val name: String = "",
    @SerialName("prompt_text") val promptText: String = "",
    @SerialName("question_text") val legacyQuestionText: String = "",
    val domain: String = "general",
    @SerialName("input_type") val inputType: String = "likert_0_4",
    val options: List<String> = emptyList(),
    @SerialName("requires_frequency") val requiresFrequency: Boolean = false,
    @SerialName("frequency_label") val frequencyLabel: String? = null,
    val category: String = "core",
    val tier: String = "core"
) {
    val resolvedTitle: String
        get() = name.ifBlank { domain.replace("_", " ").replaceFirstChar { it.uppercase() } }

    val resolvedPrompt: String
        get() = promptText.ifBlank { legacyQuestionText }

    val isAdaptive: Boolean
        get() = category == "adaptive" || tier == "adaptive"
}

@Serializable
data class AdaptiveSessionDto(
    @SerialName("session_id") val sessionId: String,
    @SerialName("assessment_date") val assessmentDate: String,
    val status: String = "in_progress",
    @SerialName("core_count") val coreCount: Int = 7,
    @SerialName("rotating_count") val rotatingCount: Int = 6,
    @SerialName("adaptive_count") val adaptiveCount: Int = 0,
    val questions: List<AdaptiveQuestionDto> = emptyList(),
    val answers: Map<String, JsonElement> = emptyMap(),
    @SerialName("is_completed") val isCompleted: Boolean = false
)

@Serializable
data class DraftSaveRequest(
    val answers: Map<String, JsonElement>
)

@Serializable
data class DraftSaveResponse(
    val success: Boolean = true,
    @SerialName("session_id") val sessionId: String = "",
    val status: String = "in_progress",
    val questions: List<AdaptiveQuestionDto> = emptyList(),
    val answers: Map<String, JsonElement> = emptyMap()
)

@Serializable
data class SessionCompleteRequest(
    @SerialName("final_answers") val finalAnswers: Map<String, JsonElement>,
    @SerialName("time_to_complete_seconds") val timeToCompleteSeconds: Int = 60
)

@Serializable
data class SessionCompleteResponse(
    val success: Boolean = true,
    val message: String = "",
    @SerialName("assessment_id") val assessmentId: String? = null
)

@Serializable
data class RotationStatusDto(
    @SerialName("cycle_number") val cycleNumber: Int = 1,
    @SerialName("coverage_pct") val coveragePct: Float = 0f,
    @SerialName("completed_count") val completedCount: Int = 0,
    @SerialName("total_rotating") val totalRotating: Int = 18
)

// --- BASELINE MRS ---
@Serializable
data class BaselineMrsRequest(
    val responses: Map<String, Int>,
    @SerialName("cycle_length_variation_days") val cycleLengthVariationDays: Int = 0,
    @SerialName("amenorrhea_days") val amenorrheaDays: Int = 0,
    @SerialName("is_bilateral_oophorectomy") val isBilateralOophorectomy: Boolean = false
)

@Serializable
data class MrsScoreBreakdown(
    @SerialName("total_score") val totalScore: Int = 0,
    val severity: String = "Minimal",
    @SerialName("somato_vegetative") val somatoVegetative: Int = 0,
    val psychological: Int = 0,
    val urogenital: Int = 0
)

@Serializable
data class BaselineMrsResponse(
    val success: Boolean = true,
    @SerialName("mrs_score") val mrsScore: MrsScoreBreakdown = MrsScoreBreakdown(),
    @SerialName("straw_stage") val strawStage: String = "",
    @SerialName("straw_stage_label") val strawStageLabel: String = ""
)

// --- ASSESSMENT HISTORY (CALENDAR) ---
@Serializable
data class HistoryResponseValue(
    val intensity: Int = 0,
    val frequency: Int? = null
)

@Serializable
data class HistoryBleedingValue(
    val status: String = "none",
    @SerialName("duration_days") val durationDays: Int = 0,
    @SerialName("has_clots") val hasClots: Boolean = false,
    @SerialName("basal_body_temp") val basalBodyTemp: Double? = null,
    @SerialName("pelvic_pain_intensity") val pelvicPainIntensity: Int = 0
)

@Serializable
data class AssessmentHistoryItemDto(
    @SerialName("assessment_id") val assessmentId: String = "",
    val date: String = "",
    val responses: Map<String, HistoryResponseValue> = emptyMap(),
    val bleeding: HistoryBleedingValue? = null
)

// --- SYMPTOM TAXONOMY ---
@Serializable
data class SymptomTaxonomyItemDto(
    val code: String,
    val name: String,
    val domain: String = "general"
)

// --- LABS (BACKEND-ALIGNED) ---
@Serializable
data class BackendLabAnalyteDto(
    val id: String? = null,
    @SerialName("analyte_name") val analyteName: String,
    @SerialName("numeric_value") val numericValue: Double,
    val unit: String = "",
    @SerialName("reference_range_low") val referenceRangeLow: Double? = null,
    @SerialName("reference_range_high") val referenceRangeHigh: Double? = null,
    val flag: String? = null,
    @SerialName("is_verified_by_user") val isVerifiedByUser: Boolean = false
)

@Serializable
data class BackendLabReportDto(
    val id: String,
    @SerialName("file_name") val fileName: String = "",
    @SerialName("report_date") val reportDate: String? = null,
    val status: String = "pending_verification",
    @SerialName("raw_ocr_text") val rawOcrText: String? = null,
    val analytes: List<BackendLabAnalyteDto> = emptyList()
)

@Serializable
data class VerifyLabAnalyteInput(
    @SerialName("analyte_name") val analyteName: String,
    @SerialName("numeric_value") val numericValue: Double,
    val unit: String = "",
    @SerialName("reference_range_low") val referenceRangeLow: Double? = null,
    @SerialName("reference_range_high") val referenceRangeHigh: Double? = null
)

@Serializable
data class VerifyLabReportRequest(
    @SerialName("report_date") val reportDate: String? = null,
    val analytes: List<VerifyLabAnalyteInput>
)

// --- ALERTS, APPOINTMENTS, MESSAGES, MEDICATIONS (BACKEND-ALIGNED) ---
@Serializable
data class BackendAlertDto(
    val id: String,
    @SerialName("trigger_type") val triggerType: String = "",
    @SerialName("condition_code") val conditionCode: String = "",
    @SerialName("condition_name") val conditionName: String = "",
    @SerialName("confidence_score") val confidenceScore: Double = 0.0,
    @SerialName("severity_level") val severityLevel: String = "warning",
    val description: String = "",
    @SerialName("recommended_action") val recommendedAction: String = "",
    @SerialName("is_acknowledged_by_patient") val isAcknowledgedByPatient: Boolean = false,
    @SerialName("created_at") val createdAt: String? = null
)

@Serializable
data class BackendAppointmentDto(
    val id: String,
    @SerialName("patient_id") val patientId: String = "",
    @SerialName("doctor_id") val doctorId: String = "",
    @SerialName("requested_date") val requestedDate: String = "",
    val reason: String = "",
    val status: String = "pending",
    @SerialName("meeting_link") val meetingLink: String? = null,
    @SerialName("doctor_notes") val doctorNotes: String? = null,
    @SerialName("doctor_name") val doctorName: String? = null
)

@Serializable
data class BackendMessageDto(
    val id: String,
    @SerialName("patient_id") val patientId: String = "",
    @SerialName("doctor_id") val doctorId: String = "",
    @SerialName("sender_role") val senderRole: String = "patient",
    @SerialName("message_text") val messageText: String = "",
    @SerialName("is_read") val isRead: Boolean = false,
    @SerialName("created_at") val createdAt: String = ""
)

@Serializable
data class BackendMedicationDto(
    val id: String,
    val name: String,
    val dosage: String = "",
    val frequency: String = "",
    val category: String = "supplement",
    val instructions: String? = null,
    @SerialName("is_active") val isActive: Boolean = true,
    @SerialName("taken_today") val takenToday: Boolean = false
)

@Serializable
data class BackendAdherenceDto(
    @SerialName("adherence_rate_pct") val adherenceRatePct: Double = 0.0,
    @SerialName("total_active_medications") val totalActiveMedications: Int = 0,
    @SerialName("total_doses_logged") val totalDosesLogged: Int = 0,
    @SerialName("streak_days") val streakDays: Int = 0
)
