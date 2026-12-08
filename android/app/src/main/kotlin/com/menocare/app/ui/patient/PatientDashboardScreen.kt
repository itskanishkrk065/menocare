package com.menocare.app.ui.patient

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.theme.*
import com.menocare.app.core.ui.*
import com.menocare.app.data.model.*
import com.menocare.app.ui.navigation.Screen
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import java.util.Locale
import kotlin.math.roundToInt

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PatientDashboardScreen(
    onOpenCheckIn: () -> Unit,
    onOpenMrs: () -> Unit,
    onOpenBreathing: () -> Unit,
    onNavigate: (String) -> Unit,
    refreshTrigger: Int = 0
) {
    val repository = MenoCareApplication.instance.container.repository
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme
    val semantic = LocalSemanticColors.current

    var selectedDays by remember { mutableIntStateOf(30) }
    var isLoading by remember { mutableStateOf(true) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var overview by remember { mutableStateOf<PatientOverviewResponseDto?>(null) }
    var alerts by remember { mutableStateOf<List<BackendAlertDto>>(emptyList()) }
    var appointments by remember { mutableStateOf<List<BackendAppointmentDto>>(emptyList()) }
    var flashLogging by remember { mutableStateOf(false) }
    var flashFeedback by remember { mutableStateOf<String?>(null) }
    var symptomQuery by remember { mutableStateOf("") }
    var selectedChartIdx by remember { mutableStateOf<Int?>(null) }

    fun loadDashboard(days: Int) {
        isLoading = true
        errorMessage = null
        selectedChartIdx = null
        scope.launch {
            val overviewDef = async { repository.getPatientOverview(days) }
            val alertsDef = async { repository.getAlerts() }
            val apptDef = async { repository.getAppointments() }

            overviewDef.await()
                .onSuccess { overview = it }
                .onFailure { errorMessage = it.message ?: "Unable to load patient overview." }
            alertsDef.await().onSuccess { alerts = it }
            apptDef.await().onSuccess { appointments = it }
            isLoading = false
        }
    }

    LaunchedEffect(selectedDays, refreshTrigger) {
        loadDashboard(selectedDays)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = MenoCareSpacing.md, vertical = MenoCareSpacing.sm),
        verticalArrangement = Arrangement.spacedBy(MenoCareSpacing.sm)
    ) {
        // Compact Segmented Time Window Selector
        SegmentedSelector(
            options = listOf(7 to "7d", 30 to "30d", 60 to "60d", 90 to "90d"),
            selected = selectedDays,
            onSelect = { selectedDays = it }
        )

        if (isLoading && overview == null) {
            LoadingStateCard("Loading your $selectedDays-day overview...")
        }

        if (errorMessage != null) {
            ErrorStateBanner(message = errorMessage!!, onRetry = { loadDashboard(selectedDays) })
        }

        if (flashFeedback != null) {
            BentoCard(
                containerColor = semantic.successContainer,
                borderColor = semantic.success.copy(alpha = 0.4f),
                contentPadding = PaddingValues(horizontal = MenoCareSpacing.md, vertical = MenoCareSpacing.xs)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        flashFeedback!!,
                        style = MaterialTheme.typography.bodyMedium,
                        color = semantic.success
                    )
                    TextButton(onClick = { flashFeedback = null }) { Text("Dismiss") }
                }
            }
        }

        val data = overview

        // 1. Compact Check-In Summary Card
        BentoCard(containerColor = colors.primaryContainer.copy(alpha = 0.55f)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = if (data?.dataQuality?.hasCheckedInToday == true)
                            "Today's check-in complete"
                        else
                            "Ready for today's check-in",
                        style = MaterialTheme.typography.headlineMedium,
                        color = colors.onBackground
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = data?.overallSummary?.headline?.takeIf { it.isNotBlank() }
                            ?: "Track daily symptoms to surface patterns over time.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.onSurfaceVariant
                    )
                }
                if (data != null) {
                    Spacer(modifier = Modifier.width(8.dp))
                    SeverityPill(
                        label = "${data.period.loggedDays}/${data.period.days}d",
                        containerColor = colors.surface,
                        contentColor = colors.primary
                    )
                }
            }

            Spacer(modifier = Modifier.height(12.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Button(
                    onClick = onOpenCheckIn,
                    modifier = Modifier
                        .weight(1f)
                        .height(MenoCareSizes.buttonHeight),
                    shape = RoundedCornerShape(MenoCareRadii.md)
                ) {
                    Icon(Icons.Default.EditNote, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        if (data?.dataQuality?.hasCheckedInToday == true) "Update Check-In" else "Daily Check-In",
                        maxLines = 1
                    )
                }
                OutlinedButton(
                    onClick = {
                        flashLogging = true
                        scope.launch {
                            repository.quickFlashLog()
                                .onSuccess {
                                    flashLogging = false
                                    flashFeedback = "Hot flash logged for today."
                                    loadDashboard(selectedDays)
                                }
                                .onFailure { err ->
                                    flashLogging = false
                                    flashFeedback = err.message ?: "Failed to log hot flash."
                                }
                        }
                    },
                    enabled = !flashLogging,
                    modifier = Modifier.height(MenoCareSizes.buttonHeight),
                    shape = RoundedCornerShape(MenoCareRadii.md)
                ) {
                    Icon(Icons.Default.LocalFireDepartment, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(if (flashLogging) "..." else "Flash +1")
                }
            }
        }

        // 2. Symptom Burden Visualisation (0-24) with Y-axis, X-axis, gap handling & tap tooltip
        if (data != null) {
            BentoCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.Top
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Daily Symptom Burden", style = MaterialTheme.typography.titleLarge)
                        Text(
                            "0 = none, 24 = maximum composite score",
                            style = MaterialTheme.typography.labelMedium,
                            color = colors.onSurfaceVariant
                        )
                    }
                    val avg = data.overallSummary.avgDailyBurden
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = if (avg != null) String.format(Locale.US, "%.1f / 24", avg) else "—",
                            style = MaterialTheme.typography.headlineMedium.copy(fontFeatureSettings = "tnum"),
                            color = colors.primary
                        )
                        data.overallSummary.burdenTier?.let { tier ->
                            SeverityPill(label = "$tier avg")
                        }
                    }
                }

                Spacer(modifier = Modifier.height(10.dp))

                val recordedSeries = data.burdenSeries.filter { it.burden != null }
                if (recordedSeries.size >= 2) {
                    val activePoint = selectedChartIdx?.let { recordedSeries.getOrNull(it) }
                    if (activePoint != null) {
                        Surface(
                            shape = RoundedCornerShape(MenoCareRadii.sm),
                            color = colors.surfaceVariant,
                            modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp)
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(activePoint.date, style = MaterialTheme.typography.labelMedium)
                                Text(
                                    "Entry: ${String.format(Locale.US, "%.1f", activePoint.burden ?: 0.0)} / 24" +
                                        (activePoint.sma7?.let { " • 7d avg: ${String.format(Locale.US, "%.1f", it)}" } ?: ""),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = colors.primary
                                )
                            }
                        }
                    }

                    val lineColor = semantic.chartPrimary
                    val gridColor = colors.outline.copy(alpha = 0.45f)

                    Row(
                        modifier = Modifier.fillMaxWidth().height(150.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        // Y-axis ticks
                        Column(
                            modifier = Modifier.fillMaxHeight().padding(end = 6.dp),
                            verticalArrangement = Arrangement.SpaceBetween,
                            horizontalAlignment = Alignment.End
                        ) {
                            Text("24", style = MaterialTheme.typography.labelSmall, color = colors.onSurfaceVariant)
                            Text("12", style = MaterialTheme.typography.labelSmall, color = colors.onSurfaceVariant)
                            Text("0", style = MaterialTheme.typography.labelSmall, color = colors.onSurfaceVariant)
                        }

                        Canvas(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .semantics {
                                    contentDescription = "Symptom burden chart across ${recordedSeries.size} recorded days"
                                }
                                .pointerInput(recordedSeries) {
                                    detectTapGestures { offset ->
                                        if (recordedSeries.size > 1) {
                                            val step = size.width.toFloat() / (recordedSeries.size - 1)
                                            val idx = (offset.x / step).roundToInt().coerceIn(0, recordedSeries.lastIndex)
                                            selectedChartIdx = idx
                                        }
                                    }
                                }
                        ) {
                            val maxVal = 24f
                            // Reference gridlines at 0, 12, 24
                            listOf(0f, 0.5f, 1f).forEach { frac ->
                                val y = size.height * frac
                                drawLine(
                                    color = gridColor,
                                    start = Offset(0f, y),
                                    end = Offset(size.width, y),
                                    strokeWidth = 1.dp.toPx()
                                )
                            }

                            val stepX = size.width / (recordedSeries.size - 1).coerceAtLeast(1)
                            val linePath = Path()
                            val areaPath = Path()

                            recordedSeries.forEachIndexed { idx, pt ->
                                val valFloat = (pt.burden ?: 0.0).toFloat().coerceIn(0f, maxVal)
                                val x = idx * stepX
                                val y = size.height - ((valFloat / maxVal) * size.height)
                                if (idx == 0) {
                                    linePath.moveTo(x, y)
                                    areaPath.moveTo(x, size.height)
                                    areaPath.lineTo(x, y)
                                } else {
                                    linePath.lineTo(x, y)
                                    areaPath.lineTo(x, y)
                                }
                                if (idx == recordedSeries.lastIndex) {
                                    areaPath.lineTo(x, size.height)
                                    areaPath.close()
                                }
                            }

                            drawPath(
                                path = areaPath,
                                brush = Brush.verticalGradient(
                                    colors = listOf(lineColor.copy(alpha = 0.28f), lineColor.copy(alpha = 0.02f))
                                )
                            )
                            drawPath(
                                path = linePath,
                                color = lineColor,
                                style = Stroke(width = 2.5.dp.toPx(), cap = StrokeCap.Round)
                            )

                            recordedSeries.forEachIndexed { idx, pt ->
                                val valFloat = (pt.burden ?: 0.0).toFloat().coerceIn(0f, maxVal)
                                val x = idx * stepX
                                val y = size.height - ((valFloat / maxVal) * size.height)
                                val isSel = selectedChartIdx == idx
                                drawCircle(
                                    color = lineColor,
                                    radius = if (isSel) 5.5.dp.toPx() else 3.dp.toPx(),
                                    center = Offset(x, y)
                                )
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(4.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(start = 24.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(recordedSeries.first().date.drop(5), style = MaterialTheme.typography.labelSmall, color = colors.onSurfaceVariant)
                        Text("${recordedSeries.size} entries (tap point)", style = MaterialTheme.typography.labelSmall, color = colors.onSurfaceVariant)
                        Text(recordedSeries.last().date.drop(5), style = MaterialTheme.typography.labelSmall, color = colors.onSurfaceVariant)
                    }
                } else {
                    Text(
                        "Complete at least 2 daily check-ins to plot your symptom burden trend.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.onSurfaceVariant
                    )
                }
            }

            // 3. Balanced 2x2 Bento Summary Grid
            val meds = data.dailyLife.medications
            val sleep = data.keyIndicators.sleepDisruption
            val activeAlerts = alerts.count { !it.isAcknowledgedByPatient }
            val nextVisit = appointments.firstOrNull { it.status != "cancelled" }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(MenoCareSpacing.sm)
            ) {
                MetricBentoCard(
                    label = "Medications",
                    value = if (meds.activeCount > 0) "${meds.takenTodayCount}/${meds.activeCount} today" else "None active",
                    supportingText = meds.adherencePct?.let { "${it.toInt()}% adherence" } ?: "Tap to manage",
                    icon = Icons.Outlined.Medication,
                    modifier = Modifier.weight(1f),
                    onClick = { onNavigate(Screen.PatientCare.route) }
                )
                MetricBentoCard(
                    label = "Sleep Impact",
                    value = sleep.severityLabel,
                    supportingText = "${sleep.frequencyPct.toInt()}% of logged days",
                    icon = Icons.Outlined.Bedtime,
                    accentColor = semantic.chartSecondary,
                    modifier = Modifier.weight(1f),
                    onClick = { onNavigate(Screen.PatientTrends.route) }
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(MenoCareSpacing.sm)
            ) {
                MetricBentoCard(
                    label = "Observations",
                    value = if (activeAlerts > 0) "$activeAlerts Active" else "All Clear",
                    supportingText = "Alerts & screening",
                    icon = Icons.Outlined.HealthAndSafety,
                    accentColor = if (activeAlerts > 0) colors.error else semantic.success,
                    modifier = Modifier.weight(1f),
                    onClick = { onNavigate(Screen.PatientInsights.route) }
                )
                MetricBentoCard(
                    label = "Next Visit",
                    value = nextVisit?.requestedDate?.take(10) ?: "None booked",
                    supportingText = nextVisit?.status?.replaceFirstChar { it.uppercase() } ?: "Request visit",
                    icon = Icons.Outlined.VideoCall,
                    accentColor = semantic.info,
                    modifier = Modifier.weight(1f),
                    onClick = { onNavigate(Screen.PatientTelehealth.route) }
                )
            }

            // 4. Quick Tools & Care Shortcuts
            SectionHeader(title = "Tools & Care Team")
            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                AssistChip(
                    onClick = { onNavigate(Screen.PatientCalendar.route) },
                    label = { Text("Cycle Calendar") },
                    leadingIcon = { Icon(Icons.Outlined.CalendarMonth, null, Modifier.size(18.dp)) }
                )
                AssistChip(
                    onClick = { onNavigate(Screen.PatientChat.route) },
                    label = { Text("Care Chat") },
                    leadingIcon = { Icon(Icons.Outlined.ChatBubbleOutline, null, Modifier.size(18.dp)) }
                )
                AssistChip(
                    onClick = { onNavigate(Screen.CareCompanion.route) },
                    label = { Text("Visit Prep") },
                    leadingIcon = { Icon(Icons.Outlined.Forum, null, Modifier.size(18.dp)) }
                )
                AssistChip(
                    onClick = onOpenMrs,
                    label = { Text("MRS Scale") },
                    leadingIcon = { Icon(Icons.Outlined.Assessment, null, Modifier.size(18.dp)) }
                )
                AssistChip(
                    onClick = onOpenBreathing,
                    label = { Text("4-7-8 Breathing") },
                    leadingIcon = { Icon(Icons.Outlined.Air, null, Modifier.size(18.dp)) }
                )
                AssistChip(
                    onClick = { onNavigate(Screen.ClinicalReports.route) },
                    label = { Text("PDF Report") },
                    leadingIcon = { Icon(Icons.Outlined.Description, null, Modifier.size(18.dp)) }
                )
            }

            // 5. Searchable Symptom Explorer
            SectionHeader(
                title = "Symptom Explorer",
                subtitle = "Average severity across $selectedDays days"
            )
            OutlinedTextField(
                value = symptomQuery,
                onValueChange = { symptomQuery = it },
                placeholder = { Text("Search symptoms...") },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(MenoCareRadii.md)
            )

            val filtered = data.symptomRanking.filter {
                symptomQuery.isBlank() || it.name.contains(symptomQuery, ignoreCase = true)
            }
            if (filtered.isEmpty()) {
                EmptyStateCard(
                    title = "No matching symptoms",
                    description = "Complete daily check-ins to populate your symptom breakdown."
                )
            } else {
                filtered.take(8).forEach { item ->
                    BentoCard(
                        modifier = Modifier.clickable { onNavigate(Screen.PatientTrends.route) },
                        contentPadding = PaddingValues(MenoCareSpacing.sm)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(item.name, style = MaterialTheme.typography.titleMedium)
                                Text(
                                    "${item.group} • ${item.reportingFrequencyPct.toInt()}% of days • ${item.direction.replace("_", " ")}",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = colors.onSurfaceVariant
                                )
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                Text(
                                    String.format(Locale.US, "%.1f/4", item.avgIntensityAcrossAssessed),
                                    style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum"),
                                    fontWeight = FontWeight.Bold,
                                    color = colors.primary
                                )
                                Text(
                                    item.severityLabel,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = colors.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
