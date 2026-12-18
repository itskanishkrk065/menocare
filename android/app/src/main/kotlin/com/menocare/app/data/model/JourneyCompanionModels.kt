package com.menocare.app.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

// --- HEALTH JOURNEY ---
@Serializable
data class TimelineItemDto(
    val id: String = "",
    val date: String = "",
    val category: String = "general",
    val title: String = "",
    val summary: String = "",
    val priority: String = "normal"
)

@Serializable
data class TimelineResponseDto(
    val items: List<TimelineItemDto> = emptyList(),
    val total: Int = 0
)

@Serializable
data class JournalEntryDto(
    val id: String,
    val title: String = "",
    val body: String = "",
    val category: String = "reflection",
    @SerialName("mood_tag") val moodTag: String? = null,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String? = null
)

@Serializable
data class JournalEntryCreateRequest(
    val title: String,
    val body: String,
    val category: String = "reflection",
    @SerialName("mood_tag") val moodTag: String? = null
)

@Serializable
data class MilestoneDto(
    val id: String = "",
    @SerialName("milestone_key") val milestoneKey: String = "",
    val title: String = "",
    val description: String = "",
    val achieved: Boolean = false,
    @SerialName("achieved_at") val achievedAt: String? = null
)

@Serializable
data class SavedInsightDto(
    val id: String,
    @SerialName("item_type") val itemType: String = "",
    @SerialName("ref_id") val refId: String = "",
    val title: String = "",
    val summary: String = "",
    val note: String? = null,
    @SerialName("created_at") val createdAt: String = ""
)

@Serializable
data class SavedInsightCreateRequest(
    @SerialName("item_type") val itemType: String,
    @SerialName("ref_id") val refId: String,
    val title: String,
    val summary: String,
    val note: String? = null
)

@Serializable
data class WeeklyReflectionDto(
    @SerialName("period_days") val periodDays: Int = 7,
    @SerialName("has_enough_data") val hasEnoughData: Boolean = false,
    val headline: String = "",
    val highlights: List<String> = emptyList(),
    val summary: String = ""
)

// --- CARE COMPANION ---
@Serializable
data class CareCompanionOverviewDto(
    @SerialName("open_questions_count") val openQuestionsCount: Int = 0,
    @SerialName("saved_preps_count") val savedPrepsCount: Int = 0,
    @SerialName("upcoming_appointments_count") val upcomingAppointmentsCount: Int = 0,
    @SerialName("linked_doctor_name") val linkedDoctorName: String? = null
)

@Serializable
data class DoctorQuestionDto(
    val id: String,
    @SerialName("question_text") val questionText: String = "",
    val category: String = "symptoms",
    val priority: String = "normal",
    val status: String = "open",
    @SerialName("created_at") val createdAt: String = ""
)

@Serializable
data class DoctorQuestionCreateRequest(
    @SerialName("question_text") val questionText: String,
    val category: String = "symptoms",
    val priority: String = "normal"
)

@Serializable
data class DoctorQuestionUpdateRequest(
    @SerialName("question_text") val questionText: String? = null,
    val status: String? = null,
    val priority: String? = null
)

@Serializable
data class ConsultationPrepDto(
    val id: String = "",
    val title: String = "",
    @SerialName("summary_text") val summaryText: String = "",
    @SerialName("included_questions") val includedQuestions: List<String> = emptyList(),
    @SerialName("shared_at") val sharedAt: String? = null,
    @SerialName("created_at") val createdAt: String = ""
)

@Serializable
data class ConsultationPrepRequest(
    val title: String = "Upcoming Visit Prep",
    val days: Int = 30
)

@Serializable
data class ConsultationPrepShareRequest(
    @SerialName("confirm_share") val confirmShare: Boolean = true
)

// --- CLINICAL REPORTS ---
@Serializable
data class ClinicalReportResponseDto(
    val id: String = "",
    @SerialName("start_date") val startDate: String = "",
    @SerialName("end_date") val endDate: String = "",
    @SerialName("is_fallback_template") val isFallbackTemplate: Boolean = false,
    @SerialName("ai_summary") val aiSummary: Map<String, JsonElement> = emptyMap(),
    @SerialName("analytical_payload") val analyticalPayload: Map<String, JsonElement> = emptyMap()
)

// --- PERSONALISATION & GOALS ---
@Serializable
data class PersonalisationProfileDto(
    @SerialName("preferred_display_name") val preferredDisplayName: String? = null,
    @SerialName("health_priorities") val healthPriorities: List<String> = emptyList(),
    @SerialName("explanation_style") val explanationStyle: String = "concise",
    @SerialName("default_reporting_period") val defaultReportingPeriod: Int = 30,
    @SerialName("weekly_reflections_enabled") val weeklyReflectionsEnabled: Boolean = true,
    @SerialName("appearance_mode") val appearanceMode: String = "light",
    @SerialName("accent_palette") val accentPalette: String = "sage",
    @SerialName("text_scale") val textScale: String = "standard",
    @SerialName("display_density") val displayDensity: String = "comfortable",
    @SerialName("motion_preference") val motionPreference: String = "standard"
)

@Serializable
data class PersonalisationUpdateRequest(
    @SerialName("preferred_display_name") val preferredDisplayName: String? = null,
    @SerialName("health_priorities") val healthPriorities: List<String>? = null,
    @SerialName("explanation_style") val explanationStyle: String? = null,
    @SerialName("default_reporting_period") val defaultReportingPeriod: Int? = null,
    @SerialName("weekly_reflections_enabled") val weeklyReflectionsEnabled: Boolean? = null,
    @SerialName("appearance_mode") val appearanceMode: String? = null,
    @SerialName("accent_palette") val accentPalette: String? = null,
    @SerialName("text_scale") val textScale: String? = null,
    @SerialName("display_density") val displayDensity: String? = null,
    @SerialName("motion_preference") val motionPreference: String? = null
)

@Serializable
data class PersonalGoalDto(
    val id: String,
    val title: String,
    val category: String = "wellness",
    @SerialName("target_description") val targetDescription: String? = null,
    val status: String = "active",
    @SerialName("progress_pct") val progressPct: Int = 0
)

@Serializable
data class PersonalGoalCreateRequest(
    val title: String,
    val category: String = "wellness",
    @SerialName("target_description") val targetDescription: String? = null
)

@Serializable
data class PersonalGoalUpdateRequest(
    val status: String? = null,
    @SerialName("progress_pct") val progressPct: Int? = null
)
