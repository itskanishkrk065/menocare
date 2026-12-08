package com.menocare.app.ui.patient

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.ui.*
import com.menocare.app.data.model.*
import com.menocare.app.ui.navigation.Screen
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import java.util.Locale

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

    var selectedDays by remember { mutableIntStateOf(30) }
    var isLoading by remember { mutableStateOf(true) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var overview by remember { mutableStateOf<PatientOverviewResponseDto?>(null) }
    var alerts by remember { mutableStateOf<List<BackendAlertDto>>(emptyList()) }
    var appointments by remember { mutableStateOf<List<BackendAppointmentDto>>(emptyList()) }
    var flashLogging by remember { mutableStateOf(false) }
    var flashFeedback by remember { mutableStateOf<String?>(null) }
    var symptomQuery by remember { mutableStateOf("") }

    fun loadDashboard(days: Int) {
        isLoading = true
        errorMessage = null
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
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Period Selector Chips
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                "Window:",
                style = MaterialTheme.typography.labelLarge,
                color = colors.onSurfaceVariant
            )
            listOf(7, 30, 60, 90).forEach { days ->
                FilterChip(
                    selected = selectedDays == days,
                    onClick = { selectedDays = days },
                    label = { Text("${days}d") }
                )
            }
        }

        if (isLoading && overview == null) {
            LoadingStateCard("Loading your ${selectedDays}-day clinical overview...")
        }

        if (errorMessage != null) {
            ErrorStateBanner(
                message = errorMessage!!,
                onRetry = { loadDashboard(selectedDays) }
            )
        }

        if (flashFeedback != null) {
            BentoCard(containerColor = colors.primaryContainer) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        flashFeedback!!,
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.onPrimaryContainer
                    )
                    TextButton(onClick = { flashFeedback = null }) { Text("Dismiss") }
                }
            }
        }

        val data = overview

        // 1. Daily Pulse Hero Card
        BentoCard(containerColor = colors.primaryContainer.copy(alpha = 0.55f)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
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
                            ?: "Track daily symptoms to unlock personalised clinical patterns.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.onSurfaceVariant
                    )
                }
                if (data != null) {
                    SeverityPill(
                        label = "${data.period.loggedDays}/${data.period.days}d",
                        containerColor = colors.surface,
                        contentColor = colors.primary
                    )
                }
            }

            Spacer(modifier = Modifier.height(14.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Button(
                    onClick = onOpenCheckIn,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Icon(Icons.Default.EditNote, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        if (data?.dataQuality?.hasCheckedInToday == true) "Update Check-In" else "Daily Check-In"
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
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Icon(Icons.Default.LocalFireDepartment, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(if (flashLogging) "..." else "Flash +1")
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                TextButton(onClick = onOpenMrs, modifier = Modifier.weight(1f)) {
                    Text("Baseline MRS Scale")
                }
                TextButton(onClick = onOpenBreathing, modifier = Modifier.weight(1f)) {
                    Text("4-7-8 Breathing")
                }
            }
        }

        // 2. Symptom Burden Series (0-24)
        if (data != null) {
            BentoCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Daily Symptom Burden", style = MaterialTheme.typography.titleLarge)
                        Text(
                            data.overallSummary.detail.ifBlank { "0–24 composite severity across core domains" },
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.onSurfaceVariant
                        )
                    }
                    val avg = data.overallSummary.avgDailyBurden
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = if (avg != null) String.format(Locale.US, "%.1f / 24", avg) else "—",
                            style = MaterialTheme.typography.headlineMedium,
                            color = colors.primary
                        )
                        data.overallSummary.burdenTier?.let { tier ->
                            SeverityPill(label = tier)
                        }
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))

                val validPoints = data.burdenSeries.mapNotNull { it.burden?.toFloat() }
                if (validPoints.size >= 2) {
                    val lineColor = colors.primary
                    val fillColor = colors.primaryContainer.copy(alpha = 0.45f)
                    Canvas(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(140.dp)
                    ) {
                        val maxVal = 24f
                        val stepX = size.width / (validPoints.size - 1).coerceAtLeast(1)
                        val linePath = Path()
                        val areaPath = Path()

                        validPoints.forEachIndexed { idx, value ->
                            val x = idx * stepX
                            val y = size.height - ((value.coerceIn(0f, maxVal) / maxVal) * size.height)
                            if (idx == 0) {
                                linePath.moveTo(x, y)
                                areaPath.moveTo(x, size.height)
                                areaPath.lineTo(x, y)
                            } else {
                                linePath.lineTo(x, y)
                                areaPath.lineTo(x, y)
                            }
                            if (idx == validPoints.lastIndex) {
                                areaPath.lineTo(x, size.height)
                                areaPath.close()
                            }
                        }

                        drawPath(path = areaPath, color = fillColor)
                        drawPath(
                            path = linePath,
                            color = lineColor,
                            style = Stroke(width = 3.dp.toPx(), cap = StrokeCap.Round)
                        )
                        validPoints.forEachIndexed { idx, value ->
                            val x = idx * stepX
                            val y = size.height - ((value.coerceIn(0f, maxVal) / maxVal) * size.height)
                            drawCircle(color = lineColor, radius = 3.5.dp.toPx(), center = Offset(x, y))
                        }
                    }
                } else {
                    Text(
                        "Complete at least 2 full daily check-ins to plot your burden curve.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.onSurfaceVariant
                    )
                }
            }

            // 3. Bento Summary Grid (Meds, Sleep, Observations, Next Visit)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                BentoCard(
                    modifier = Modifier
                        .weight(1f)
                        .clickable { onNavigate(Screen.PatientCare.route) }
                ) {
                    val meds = data.dailyLife.medications
                    Text("Medications", style = MaterialTheme.typography.labelLarge, color = colors.onSurfaceVariant)
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = if (meds.activeCount > 0) "${meds.takenTodayCount}/${meds.activeCount} today" else "None active",
                        style = MaterialTheme.typography.titleLarge,
                        color = colors.primary
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = meds.adherencePct?.let { "${it.toInt()}% adherence" } ?: "Tap to manage",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.onSurfaceVariant
                    )
                }

                BentoCard(
                    modifier = Modifier
                        .weight(1f)
                        .clickable { onNavigate(Screen.PatientTrends.route) }
                ) {
                    val sleep = data.keyIndicators.sleepDisruption
                    Text("Sleep Impact", style = MaterialTheme.typography.labelLarge, color = colors.onSurfaceVariant)
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = sleep.severityLabel,
                        style = MaterialTheme.typography.titleLarge,
                        color = colors.primary
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "${sleep.frequencyPct.toInt()}% of logged days",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.onSurfaceVariant
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                val activeAlerts = alerts.count { !it.isAcknowledgedByPatient }
                BentoCard(
                    modifier = Modifier
                        .weight(1f)
                        .clickable { onNavigate(Screen.PatientInsights.route) }
                ) {
                    Text("Clinical Insights", style = MaterialTheme.typography.labelLarge, color = colors.onSurfaceVariant)
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = "$activeAlerts Active",
                        style = MaterialTheme.typography.titleLarge,
                        color = if (activeAlerts > 0) colors.error else colors.primary
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text("Alerts & screening", style = MaterialTheme.typography.bodyMedium, color = colors.onSurfaceVariant)
                }

                val nextVisit = appointments.firstOrNull { it.status != "cancelled" }
                BentoCard(
                    modifier = Modifier
                        .weight(1f)
                        .clickable { onNavigate(Screen.PatientTelehealth.route) }
                ) {
                    Text("Next Visit", style = MaterialTheme.typography.labelLarge, color = colors.onSurfaceVariant)
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = nextVisit?.requestedDate?.take(10) ?: "None booked",
                        style = MaterialTheme.typography.titleLarge,
                        color = colors.primary
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = nextVisit?.status?.replaceFirstChar { it.uppercase() } ?: "Request visit",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.onSurfaceVariant
                    )
                }
            }

            // 4. Quick Access Destinations
            SectionHeader(title = "Care & Tracking")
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
                    onClick = { onNavigate(Screen.CareCompanion.route) },
                    label = { Text("Care Companion") },
                    leadingIcon = { Icon(Icons.Outlined.Forum, null, Modifier.size(18.dp)) }
                )
                AssistChip(
                    onClick = { onNavigate(Screen.HealthJourney.route) },
                    label = { Text("Health Journey") },
                    leadingIcon = { Icon(Icons.Outlined.AutoStories, null, Modifier.size(18.dp)) }
                )
                AssistChip(
                    onClick = { onNavigate(Screen.SymptomsAndFactors.route) },
                    label = { Text("Triggers & Map") },
                    leadingIcon = { Icon(Icons.Outlined.AccessibilityNew, null, Modifier.size(18.dp)) }
                )
                AssistChip(
                    onClick = { onNavigate(Screen.PatientLabs.route) },
                    label = { Text("Lab Reports") },
                    leadingIcon = { Icon(Icons.Outlined.Science, null, Modifier.size(18.dp)) }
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
                subtitle = "Tracked severity and frequency over $selectedDays days"
            )
            OutlinedTextField(
                value = symptomQuery,
                onValueChange = { symptomQuery = it },
                placeholder = { Text("Filter symptoms...") },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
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
                filtered.take(10).forEach { item ->
                    BentoCard(
                        modifier = Modifier.clickable { onNavigate(Screen.PatientTrends.route) },
                        contentPadding = PaddingValues(14.dp)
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
                                    style = MaterialTheme.typography.titleMedium,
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
