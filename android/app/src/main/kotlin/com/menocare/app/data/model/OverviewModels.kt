package com.menocare.app.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class OverviewPeriodInfoDto(
    val days: Int = 30,
    @SerialName("start_date") val startDate: String = "",
    @SerialName("end_date") val endDate: String = "",
    @SerialName("latest_recorded_date") val latestRecordedDate: String? = null,
    @SerialName("logged_days") val loggedDays: Int = 0,
    @SerialName("complete_days") val completeDays: Int = 0,
    @SerialName("incomplete_days") val incompleteDays: Int = 0,
    @SerialName("adherence_pct") val adherencePct: Double = 0.0
)

@Serializable
data class OverallSummaryDto(
    val headline: String = "",
    val detail: String = "",
    @SerialName("avg_daily_burden") val avgDailyBurden: Double? = null,
    @SerialName("prev_avg_daily_burden") val prevAvgDailyBurden: Double? = null,
    @SerialName("burden_delta") val burdenDelta: Double? = null,
    @SerialName("scale_max") val scaleMax: Int = 24,
    @SerialName("burden_tier") val burdenTier: String? = null,
    val direction: String = "insufficient_data",
    @SerialName("complete_days_used") val completeDaysUsed: Int = 0,
    @SerialName("scale_explanation") val scaleExplanation: String = ""
)

@Serializable
data class MostFrequentSymptomDto(
    val code: String = "",
    val name: String = "",
    @SerialName("reported_days") val reportedDays: Int = 0,
    @SerialName("assessed_days") val assessedDays: Int = 0,
    @SerialName("frequency_pct") val frequencyPct: Double = 0.0
)

@Serializable
data class DaysLoggedDto(
    @SerialName("logged_days") val loggedDays: Int = 0,
    @SerialName("complete_days") val completeDays: Int = 0,
    @SerialName("total_days") val totalDays: Int = 30,
    @SerialName("adherence_pct") val adherencePct: Double = 0.0
)

@Serializable
data class SleepIndicatorDto(
    @SerialName("assessed_days") val assessedDays: Int = 0,
    @SerialName("reported_days") val reportedDays: Int = 0,
    @SerialName("frequency_pct") val frequencyPct: Double = 0.0,
    @SerialName("avg_severity_when_reported") val avgSeverityWhenReported: Double = 0.0,
    @SerialName("avg_intensity_across_assessed") val avgIntensityAcrossAssessed: Double = 0.0,
    @SerialName("severity_label") val severityLabel: String = "None"
)

@Serializable
data class KeyIndicatorsDto(
    @SerialName("most_frequent_symptom") val mostFrequentSymptom: MostFrequentSymptomDto? = null,
    @SerialName("days_logged") val daysLogged: DaysLoggedDto = DaysLoggedDto(),
    @SerialName("sleep_disruption") val sleepDisruption: SleepIndicatorDto = SleepIndicatorDto()
)

@Serializable
data class SymptomRankingItemDto(
    val code: String,
    val name: String,
    val group: String = "Physical & Other",
    val domain: String = "general",
    @SerialName("assessed_days") val assessedDays: Int = 0,
    @SerialName("reported_days") val reportedDays: Int = 0,
    @SerialName("reporting_frequency_pct") val reportingFrequencyPct: Double = 0.0,
    @SerialName("avg_severity_when_reported") val avgSeverityWhenReported: Double = 0.0,
    @SerialName("avg_intensity_across_assessed") val avgIntensityAcrossAssessed: Double = 0.0,
    @SerialName("severity_label") val severityLabel: String = "None",
    val direction: String = "insufficient_data",
    @SerialName("delta_avg_intensity") val deltaAvgIntensity: Double = 0.0
)

@Serializable
data class BurdenSeriesPointDto(
    val date: String,
    val burden: Double? = null,
    @SerialName("sma_7") val sma7: Double? = null,
    val status: String? = null
)

@Serializable
data class DistributionGroupDto(
    val group: String,
    @SerialName("burden_points") val burdenPoints: Double = 0.0,
    @SerialName("total_burden_points") val totalBurdenPoints: Double = 0.0,
    @SerialName("share_pct") val sharePct: Double = 0.0
)

@Serializable
data class MedicationOverviewStatsDto(
    @SerialName("active_count") val activeCount: Int = 0,
    @SerialName("taken_doses") val takenDoses: Int = 0,
    @SerialName("expected_doses") val expectedDoses: Int = 0,
    @SerialName("adherence_pct") val adherencePct: Double? = null,
    @SerialName("taken_today_count") val takenTodayCount: Int = 0
)

@Serializable
data class DailyLifeDto(
    val sleep: SleepIndicatorDto = SleepIndicatorDto(),
    val medications: MedicationOverviewStatsDto = MedicationOverviewStatsDto()
)

@Serializable
data class NextActionDto(
    val id: String = "",
    val title: String = "",
    val description: String = "",
    @SerialName("action_label") val actionLabel: String = "",
    val target: String = "",
    val priority: String = "medium"
)

@Serializable
data class DataQualityDto(
    @SerialName("has_checked_in_today") val hasCheckedInToday: Boolean = false
)

@Serializable
data class PatientOverviewResponseDto(
    @SerialName("metric_version") val metricVersion: String = "2.0.0",
    val timezone: String = "UTC",
    val period: OverviewPeriodInfoDto = OverviewPeriodInfoDto(),
    @SerialName("overall_summary") val overallSummary: OverallSummaryDto = OverallSummaryDto(),
    @SerialName("key_indicators") val keyIndicators: KeyIndicatorsDto = KeyIndicatorsDto(),
    @SerialName("symptom_ranking") val symptomRanking: List<SymptomRankingItemDto> = emptyList(),
    @SerialName("burden_series") val burdenSeries: List<BurdenSeriesPointDto> = emptyList(),
    val distribution: List<DistributionGroupDto> = emptyList(),
    @SerialName("daily_life") val dailyLife: DailyLifeDto = DailyLifeDto(),
    @SerialName("next_actions") val nextActions: List<NextActionDto> = emptyList(),
    @SerialName("data_quality") val dataQuality: DataQualityDto = DataQualityDto()
)

// --- TRENDS (/analytics/charts) ---
@Serializable
data class BackendChartPointDto(
    val date: String,
    @SerialName("raw_score") val rawScore: Float = 0f,
    @SerialName("sma_7") val sma7: Float? = null,
    @SerialName("sma_30") val sma30: Float? = null
)

@Serializable
data class SymptomTrendSummaryDto(
    val name: String = "",
    val trend: String = "insufficient_data",
    val confidence: String = "low",
    @SerialName("p_value") val pValue: Double = 1.0,
    @SerialName("presence_rate_pct") val presenceRatePct: Double = 0.0,
    @SerialName("mean_intensity") val meanIntensity: Double = 0.0,
    @SerialName("current_sma_30") val currentSma30: Double = 0.0
)

@Serializable
data class BackendAnalyticsChartsDto(
    @SerialName("evaluation_window_days") val evaluationWindowDays: Int = 30,
    @SerialName("adherence_rate_pct") val adherenceRatePct: Double = 0.0,
    @SerialName("total_recorded_days") val totalRecordedDays: Int = 0,
    @SerialName("symptom_summary") val symptomSummary: Map<String, SymptomTrendSummaryDto> = emptyMap(),
    @SerialName("time_series_data") val timeSeriesData: Map<String, List<BackendChartPointDto>> = emptyMap()
)

// --- DIFFERENTIAL & TREND ANOMALIES ---
@Serializable
data class DifferentialConditionDto(
    @SerialName("condition_code") val conditionCode: String = "",
    @SerialName("condition_name") val conditionName: String = "",
    val tier: String = "B",
    @SerialName("confidence_score") val confidenceScore: Double = 0.0,
    @SerialName("is_gated") val isGated: Boolean = false,
    val description: String = "",
    @SerialName("recommended_action") val recommendedAction: String = "",
    val rationale: String = ""
)

@Serializable
data class DifferentialResponseDto(
    @SerialName("patient_id") val patientId: String = "",
    @SerialName("straw_stage") val strawStage: String? = null,
    val screenings: List<DifferentialConditionDto> = emptyList(),
    @SerialName("verified_labs_used") val verifiedLabsUsed: Map<String, Double> = emptyMap()
)

@Serializable
data class ClinicalTrendAnomalyDto(
    val id: String,
    @SerialName("observation_type") val observationType: String = "",
    @SerialName("detection_date") val detectionDate: String = "",
    @SerialName("comparison_period_days") val comparisonPeriodDays: Int = 30,
    @SerialName("reason_for_flagging") val reasonForFlagging: String = "",
    val status: String = "unreviewed"
)
