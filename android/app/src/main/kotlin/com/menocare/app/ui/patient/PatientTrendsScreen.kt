package com.menocare.app.ui.patient

import androidx.compose.foundation.background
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
import com.menocare.app.data.model.AnalyticsChartsDto
import com.menocare.app.data.model.ChartPoint
import com.menocare.app.ui.components.CanvasLineChart
import com.menocare.app.ui.navigation.Screen
import kotlinx.coroutines.launch

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PatientTrendsScreen(
    onNavigate: (String) -> Unit = {}
) {
    val repository = MenoCareApplication.instance.container.repository
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme

    var selectedDays by remember { mutableIntStateOf(30) }
    var selectedDomain by remember { mutableStateOf("All") }
    var charts by remember { mutableStateOf<AnalyticsChartsDto?>(null) }
    var isLoading by remember { mutableStateOf(true) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    fun loadCharts() {
        isLoading = true
        errorMessage = null
        scope.launch {
            repository.getCharts(selectedDays)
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
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        SectionHeader(
            title = "Symptom Trends",
            subtitle = "Longitudinal trajectories & rolling averages",
            actionLabel = "Clinical Insights",
            onActionClick = { onNavigate(Screen.PatientInsights.route) }
        )

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(7, 30, 90).forEach { d ->
                FilterChip(
                    selected = selectedDays == d,
                    onClick = { selectedDays = d },
                    label = { Text("${d}d") }
                )
            }
        }

        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("All", "Vasomotor", "Sleep", "Mood", "Cognitive").forEach { domain ->
                FilterChip(
                    selected = selectedDomain == domain,
                    onClick = { selectedDomain = domain },
                    label = { Text(domain) }
                )
            }
        }

        if (isLoading) {
            LoadingStateCard("Loading $selectedDays-day trends...")
        } else if (errorMessage != null) {
            ErrorStateBanner(message = errorMessage!!, onRetry = { loadCharts() })
        } else if (charts != null) {
            val activePoints: List<ChartPoint> = when (selectedDomain) {
                "Vasomotor" -> charts!!.vasomotorTrend
                "Sleep" -> charts!!.sleepTrend
                "Mood" -> charts!!.moodTrend
                "Cognitive" -> charts!!.cognitiveTrend
                else -> charts!!.overallTrend
            }
            val lineColor = when (selectedDomain) {
                "Vasomotor" -> BlushStrong
                "Sleep" -> LavenderStrong
                "Mood" -> ButterStrong
                "Cognitive" -> PowderBlueStrong
                else -> colors.primary
            }

            BentoCard {
                Text("$selectedDomain Trajectory ($selectedDays days)", style = MaterialTheme.typography.titleLarge)
                Spacer(modifier = Modifier.height(10.dp))
                if (activePoints.isEmpty()) {
                    Text(
                        "No $selectedDomain check-in entries recorded in this window.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.onSurfaceVariant
                    )
                } else {
                    CanvasLineChart(
                        points = activePoints,
                        lineColor = lineColor,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(200.dp)
                    )
                }
            }

            BentoCard(containerColor = colors.primaryContainer.copy(alpha = 0.45f)) {
                Text("Clinical Summary", style = MaterialTheme.typography.titleMedium)
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = charts!!.narrativeSummary?.takeIf { it.isNotBlank() }
                        ?: "Log daily check-ins consistently to generate statistical Mann-Kendall trend summaries.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.onSurfaceVariant
                )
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
