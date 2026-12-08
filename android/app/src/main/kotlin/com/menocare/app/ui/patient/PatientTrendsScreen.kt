package com.menocare.app.ui.patient

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.theme.*
import com.menocare.app.core.ui.*
import com.menocare.app.data.model.BackendAnalyticsChartsDto
import com.menocare.app.data.model.ChartPoint
import com.menocare.app.ui.components.CanvasLineChart
import com.menocare.app.ui.navigation.Screen
import kotlinx.coroutines.launch
import java.util.Locale

private val SYMPTOM_SERIES_OPTIONS = listOf(
    "VM_HF" to "Hot Flashes",
    "VM_NS" to "Night Sweats",
    "SL_SQ" to "Sleep",
    "PS_MD" to "Mood",
    "PS_AX" to "Anxiety",
    "PH_FT" to "Fatigue"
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

    fun loadCharts() {
        isLoading = true
        errorMessage = null
        scope.launch {
            repository.getBackendCharts(selectedDays)
                .onSuccess {
                    charts = it
                    isLoading = false
                }
                .onFailure { err ->
                    isLoading = false
                    errorMessage = err.message ?: "Unable to load symptom trends."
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
            title = "Symptom Trends",
            subtitle = "Longitudinal trajectories & 7-day rolling averages",
            actionLabel = "Alerts & Screening",
            onActionClick = { onNavigate(Screen.PatientInsights.route) }
        )

        SegmentedSelector(
            options = listOf(7 to "7d", 30 to "30d", 90 to "90d"),
            selected = selectedDays,
            onSelect = { selectedDays = it }
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            SYMPTOM_SERIES_OPTIONS.forEach { (code, label) ->
                FilterChip(
                    selected = selectedCode == code,
                    onClick = { selectedCode = code },
                    label = { Text(label, maxLines = 1) }
                )
            }
        }

        if (isLoading) {
            LoadingStateCard("Loading $selectedDays-day trends...")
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
            val selectedLabel = SYMPTOM_SERIES_OPTIONS.firstOrNull { it.first == selectedCode }?.second ?: selectedCode
            val lineColor = when (selectedCode) {
                "VM_HF", "VM_NS" -> semantic.chartTertiary
                "SL_SQ" -> semantic.chartSecondary
                "PS_MD", "PS_AX" -> semantic.chartQuaternary
                else -> semantic.chartPrimary
            }

            BentoCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("$selectedLabel ($selectedDays days)", style = MaterialTheme.typography.titleLarge)
                        Text(
                            "${dto.totalRecordedDays} recorded day(s) • ${dto.adherenceRatePct.toInt()}% tracking",
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.onSurfaceVariant
                        )
                    }
                    summary?.let {
                        SeverityPill(label = it.trend.replace("_", " ").replaceFirstChar { c -> c.uppercase() })
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))

                if (series.size < 2) {
                    EmptyStateCard(
                        title = "More check-ins needed",
                        description = "At least 2 recorded $selectedLabel entries in this $selectedDays-day window are needed to plot a trend."
                    )
                } else {
                    CanvasLineChart(
                        points = series,
                        lineColor = lineColor,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(200.dp)
                    )
                }
            }

            if (summary != null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(MenoCareSpacing.sm)
                ) {
                    MetricBentoCard(
                        label = "Mean Intensity",
                        value = String.format(Locale.US, "%.1f / 4", summary.meanIntensity),
                        supportingText = "Across assessed days",
                        accentColor = lineColor,
                        modifier = Modifier.weight(1f)
                    )
                    MetricBentoCard(
                        label = "Presence Rate",
                        value = "${summary.presenceRatePct.toInt()}%",
                        supportingText = "30d baseline: ${String.format(Locale.US, "%.1f", summary.currentSma30)}",
                        accentColor = colors.primary,
                        modifier = Modifier.weight(1f)
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedButton(
                    onClick = { onNavigate(Screen.PatientInsights.route) },
                    modifier = Modifier.weight(1f)
                ) { Text("Alerts & Screening") }
                OutlinedButton(
                    onClick = { onNavigate(Screen.HealthJourney.route) },
                    modifier = Modifier.weight(1f)
                ) { Text("Health Journey") }
            }
        }
    }
}
