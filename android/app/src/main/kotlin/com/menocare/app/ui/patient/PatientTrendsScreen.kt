package com.menocare.app.ui.patient

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.clinical.SymptomCodeMapper
import com.menocare.app.core.theme.*
import com.menocare.app.core.ui.*
import com.menocare.app.data.model.BackendAnalyticsChartsDto
import com.menocare.app.data.model.ChartPoint
import com.menocare.app.data.model.SymptomTrendSummaryDto
import com.menocare.app.ui.components.CanvasLineChart
import com.menocare.app.ui.navigation.Screen
import kotlinx.coroutines.launch
import java.util.Locale

private val DEFAULT_SYMPTOM_SERIES = listOf(
    "VM_HF",
    "VM_NS",
    "SL_SQ",
    "PS_MD",
    "PS_AX",
    "PH_FT"
)

@Composable
fun PatientTrendsScreen(
    onNavigate: (String) -> Unit = {}
) {
    val repository = MenoCareApplication.instance.container.repository
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme
    val semantic = LocalSemanticColors.current

    var selectedDays by remember { mutableIntStateOf(30) }
    var selectedCode by remember { mutableStateOf("VM_HF") }
    var charts by remember { mutableStateOf<BackendAnalyticsChartsDto?>(null) }
    var isLoading by remember { mutableStateOf(true) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var showStatsDetail by remember { mutableStateOf(false) }

    fun loadCharts() {
        isLoading = true
        errorMessage = null
        scope.launch {
            repository.getBackendCharts(selectedDays)
                .onSuccess { dto ->
                    charts = dto
                    val availableKeys = (dto.symptomSummary.keys + dto.timeSeriesData.keys).distinct()
                    if (availableKeys.isNotEmpty() && selectedCode !in availableKeys) {
                        selectedCode = availableKeys.first()
                    }
                    isLoading = false
                }
                .onFailure {
                    isLoading = false
                    errorMessage = "We couldn't load your symptom patterns right now. Please check your connection and try again."
                }
        }
    }

    LaunchedEffect(selectedDays) { loadCharts() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .verticalScroll(rememberScrollState())
            .padding(MenoCareSpacing.md),
        verticalArrangement = Arrangement.spacedBy(MenoCareSpacing.sm)
    ) {
        SectionHeader(
            title = "Symptom Insights",
            subtitle = "How your symptoms are shifting over time",
            actionLabel = "Observations",
            onActionClick = { onNavigate(Screen.PatientInsights.route) }
        )

        SegmentedSelector(
            options = listOf(7 to "7 days", 30 to "30 days", 90 to "90 days"),
            selected = selectedDays,
            onSelect = { selectedDays = it }
        )

        val availableCodes = remember(charts) {
            val dto = charts
            if (dto == null) DEFAULT_SYMPTOM_SERIES
            else (dto.symptomSummary.keys + dto.timeSeriesData.keys)
                .distinct()
                .ifEmpty { DEFAULT_SYMPTOM_SERIES }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            availableCodes.forEach { code ->
                val rawName = charts?.symptomSummary?.get(code)?.name
                val label = SymptomCodeMapper.labelFor(code, rawName)
                FilterChip(
                    selected = selectedCode == code,
                    onClick = { selectedCode = code },
                    label = { Text(label, maxLines = 1) }
                )
            }
        }

        if (isLoading) {
            LoadingStateCard("Reviewing your $selectedDays-day symptom patterns...")
        } else if (errorMessage != null) {
            ErrorStateBanner(message = errorMessage!!, onRetry = { loadCharts() })
        } else if (charts != null) {
            val dto = charts!!
            val series = dto.timeSeriesData[selectedCode].orEmpty().map { pt ->
                ChartPoint(
                    date = pt.date,
                    score = pt.rawScore,
                    rollingAvg7d = pt.sma7,
                    baseline30d = pt.sma30
                )
            }
            val summary = dto.symptomSummary[selectedCode]
            val selectedLabel = SymptomCodeMapper.labelFor(selectedCode, summary?.name)
            val lineColor = when {
                selectedCode.contains("VM") -> semantic.chartTertiary
                selectedCode.contains("SL") -> semantic.chartSecondary
                selectedCode.contains("PS") -> semantic.chartQuaternary
                else -> semantic.chartPrimary
            }

            // 1. Plain-language trajectory card
            BentoCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.Top
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(selectedLabel, style = MaterialTheme.typography.titleLarge)
                        Text(
                            plainLanguageSummary(selectedLabel, summary, series.size),
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.onSurfaceVariant
                        )
                    }
                    Spacer(modifier = Modifier.width(8.dp))
                    SeverityPill(
                        label = friendlyTrendLabel(summary?.trend),
                        containerColor = trendPillContainer(summary?.trend, colors, semantic),
                        contentColor = trendPillContent(summary?.trend, colors, semantic)
                    )
                }

                Spacer(modifier = Modifier.height(12.dp))

                if (series.size < 2) {
                    EmptyStateCard(
                        title = "Still building your baseline",
                        description = "Log a few more daily check-ins to see how $selectedLabel shifts over this $selectedDays-day window."
                    )
                } else {
                    CanvasLineChart(
                        points = series,
                        lineColor = lineColor,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(200.dp)
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        "${dto.totalRecordedDays} check-in days recorded in the last $selectedDays days",
                        style = MaterialTheme.typography.labelMedium,
                        color = colors.onSurfaceVariant
                    )
                }
            }

            // 2. Pattern Summary + Expandable Details
            if (summary != null) {
                BentoCard(
                    modifier = Modifier.clickable { showStatsDetail = !showStatsDetail }
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Pattern Summary", style = MaterialTheme.typography.titleMedium)
                            Text(
                                patternOverviewCopy(summary),
                                style = MaterialTheme.typography.bodyMedium,
                                color = colors.onSurfaceVariant
                            )
                        }
                        Icon(
                            imageVector = if (showStatsDetail) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                            contentDescription = if (showStatsDetail) "Hide details" else "Show details",
                            tint = colors.onSurfaceVariant
                        )
                    }

                    AnimatedVisibility(visible = showStatsDetail) {
                        Column {
                            Spacer(modifier = Modifier.height(12.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(MenoCareSpacing.sm)
                            ) {
                                MetricBentoCard(
                                    label = "Typical Intensity",
                                    value = "${String.format(Locale.US, "%.1f", summary.meanIntensity)} / 4",
                                    supportingText = SymptomCodeMapper.severityLabel(summary.meanIntensity.toInt()),
                                    accentColor = lineColor,
                                    modifier = Modifier.weight(1f)
                                )
                                MetricBentoCard(
                                    label = "Days Noticed",
                                    value = "${summary.presenceRatePct.toInt()}%",
                                    supportingText = "30d average: ${String.format(Locale.US, "%.1f", summary.currentSma30)}",
                                    accentColor = colors.primary,
                                    modifier = Modifier.weight(1f)
                                )
                            }
                        }
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedButton(
                    onClick = { onNavigate(Screen.PatientInsights.route) },
                    modifier = Modifier.weight(1f)
                ) { Text("Clinical Observations") }
                OutlinedButton(
                    onClick = { onNavigate(Screen.HealthJourney.route) },
                    modifier = Modifier.weight(1f)
                ) { Text("Health Journey") }
            }
        }
    }
}

private fun friendlyTrendLabel(rawTrend: String?): String = when (rawTrend?.lowercase()) {
    "improving", "decreasing" -> "Easing"
    "worsening", "increasing" -> "Increasing"
    "stable" -> "Steady"
    else -> "Building data"
}

@Composable
private fun trendPillContainer(
    rawTrend: String?,
    colors: ColorScheme,
    semantic: MenoCareSemanticColors
) = when (rawTrend?.lowercase()) {
    "improving", "decreasing" -> semantic.successContainer
    "worsening", "increasing" -> semantic.warningContainer
    else -> colors.surfaceVariant
}

@Composable
private fun trendPillContent(
    rawTrend: String?,
    colors: ColorScheme,
    semantic: MenoCareSemanticColors
) = when (rawTrend?.lowercase()) {
    "improving", "decreasing" -> semantic.success
    "worsening", "increasing" -> semantic.warning
    else -> colors.onSurfaceVariant
}

private fun plainLanguageSummary(
    label: String,
    summary: SymptomTrendSummaryDto?,
    pointCount: Int
): String {
    if (pointCount < 2 || summary == null) {
        return "Keep logging daily check-ins to reveal how $label behaves over time."
    }
    return when (summary.trend.lowercase()) {
        "improving", "decreasing" -> "$label has been gradually easing across recent check-ins."
        "worsening", "increasing" -> "$label has appeared a bit more often or more strongly lately."
        "stable" -> "$label has stayed relatively steady across your recent check-ins."
        else -> "More check-ins will help clarify whether $label is shifting."
    }
}

private fun patternOverviewCopy(summary: SymptomTrendSummaryDto): String {
    val level = SymptomCodeMapper.severityLabel(summary.meanIntensity.toInt()).lowercase()
    val frequency = summary.presenceRatePct.toInt()
    val confidenceCopy = when (summary.confidence.lowercase()) {
        "high" -> "clear pattern"
        "moderate" -> "emerging pattern"
        else -> "early pattern (more check-ins will sharpen this)"
    }
    return "Average intensity is $level, noted on $frequency% of days • $confidenceCopy. Tap for numbers."
}
