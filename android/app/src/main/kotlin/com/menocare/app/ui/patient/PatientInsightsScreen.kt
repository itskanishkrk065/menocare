package com.menocare.app.ui.patient

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.network.TokenManager
import com.menocare.app.core.theme.LocalSemanticColors
import com.menocare.app.core.theme.MenoCareSpacing
import com.menocare.app.core.ui.*
import com.menocare.app.data.model.*
import kotlinx.coroutines.async
import kotlinx.coroutines.launch

@Composable
fun PatientInsightsScreen() {
    val repository = MenoCareApplication.instance.container.repository
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme
    val semantic = LocalSemanticColors.current

    var isLoading by remember { mutableStateOf(true) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var alerts by remember { mutableStateOf<List<BackendAlertDto>>(emptyList()) }
    var differential by remember { mutableStateOf<DifferentialResponseDto?>(null) }
    var anomalies by remember { mutableStateOf<List<ClinicalTrendAnomalyDto>>(emptyList()) }
    var expandedAlertId by remember { mutableStateOf<String?>(null) }

    fun loadAll() {
        isLoading = true
        errorMessage = null
        scope.launch {
            val alertsDef = async { repository.getAlerts() }
            val diffDef = async { repository.getDifferential() }
            val profileId = TokenManager.getProfileId()
            val anomDef = profileId?.let { async { repository.getPatientAnomalies(it) } }

            alertsDef.await()
                .onSuccess { alerts = it }
                .onFailure { errorMessage = "Unable to load your health observations right now. Please try again." }
            diffDef.await().onSuccess { differential = it }
            anomDef?.await()?.onSuccess { anomalies = it }
            isLoading = false
        }
    }

    LaunchedEffect(Unit) { loadAll() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .verticalScroll(rememberScrollState())
            .padding(MenoCareSpacing.md),
        verticalArrangement = Arrangement.spacedBy(MenoCareSpacing.sm)
    ) {
        SectionHeader(
            title = "Health Observations",
            subtitle = "Patterns from your check-ins to share with your clinician"
        )

        if (isLoading) {
            LoadingStateCard("Reviewing your logged patterns...")
        } else {
            if (errorMessage != null) {
                ErrorStateBanner(message = errorMessage!!, onRetry = { loadAll() })
            }

            // Important Clinical Context Banner (Non-diagnostic)
            BentoCard(containerColor = colors.surfaceContainerLow) {
                Row(
                    verticalAlignment = Alignment.Top,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        Icons.Outlined.Info,
                        contentDescription = null,
                        tint = colors.primary,
                        modifier = Modifier.size(20.dp).padding(top = 2.dp)
                    )
                    Text(
                        "These notes highlight patterns in your check-ins for discussion with your care team. They are not a medical diagnosis.",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.onSurfaceVariant
                    )
                }
            }

            // 1. Active Observations (reframed safely from BackendAlertDto)
            val activeAlerts = alerts.filter { !it.isAcknowledgedByPatient }
            SectionHeader(title = "Notes for Discussion (${activeAlerts.size})")
            if (activeAlerts.isEmpty()) {
                EmptyStateCard(
                    title = "No open notes right now",
                    description = "Keep logging daily check-ins. Any notable patterns will appear here for your next visit."
                )
            } else {
                activeAlerts.forEach { alert ->
                    val isExpanded = expandedAlertId == alert.id
                    val isUrgent = alert.severityLevel.equals("emergency", ignoreCase = true) ||
                        alert.severityLevel.equals("urgent", ignoreCase = true)
                    val safeTitle = sanitizeConditionTitle(alert.conditionName)
                    val recordedSummary = sanitizeClinicalCopy(alert.description)
                    val clinicianQuestions = buildClinicianQuestions(alert)

                    BentoCard(
                        containerColor = if (isUrgent) semantic.warningContainer.copy(alpha = 0.45f) else colors.surface,
                        modifier = Modifier.clickable {
                            expandedAlertId = if (isExpanded) null else alert.id
                        }
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                safeTitle,
                                style = MaterialTheme.typography.titleMedium,
                                modifier = Modifier.weight(1f)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            SeverityPill(
                                label = friendlyPriorityLabel(alert.severityLevel),
                                containerColor = if (isUrgent) semantic.warningContainer else colors.primaryContainer,
                                contentColor = if (isUrgent) semantic.warning else colors.onPrimaryContainer
                            )
                        }

                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            "What was recorded",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = colors.primary
                        )
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(recordedSummary, style = MaterialTheme.typography.bodyMedium)

                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            "Pattern noted for discussion • Not a diagnosis",
                            style = MaterialTheme.typography.labelSmall,
                            color = colors.onSurfaceVariant
                        )

                        AnimatedVisibility(visible = isExpanded) {
                            Column(modifier = Modifier.padding(top = 10.dp)) {
                                HorizontalDivider(color = colors.outlineVariant)
                                Spacer(modifier = Modifier.height(8.dp))
                                Text(
                                    "Questions for your clinician",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.SemiBold,
                                    color = colors.primary
                                )
                                Spacer(modifier = Modifier.height(4.dp))
                                clinicianQuestions.forEach { question ->
                                    Text(
                                        "• $question",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = colors.onSurfaceVariant
                                    )
                                    Spacer(modifier = Modifier.height(2.dp))
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(8.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                FilledTonalButton(onClick = {
                                    scope.launch { repository.acknowledgeAlert(alert.id).onSuccess { loadAll() } }
                                }) { Text("Got It") }
                                OutlinedButton(onClick = {
                                    scope.launch {
                                        repository.createSavedInsight(
                                            SavedInsightCreateRequest(
                                                itemType = "alert",
                                                refId = alert.id,
                                                title = safeTitle,
                                                summary = recordedSummary
                                            )
                                        )
                                    }
                                }) { Text("Save for Visit") }
                            }
                            Icon(
                                imageVector = if (isExpanded) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                                contentDescription = if (isExpanded) "Hide questions" else "Show questions",
                                tint = colors.onSurfaceVariant
                            )
                        }
                    }
                }
            }

            // 2. Trend Shifts
            if (anomalies.isNotEmpty()) {
                SectionHeader(title = "Recent Symptom Shifts (${anomalies.size})")
                anomalies.forEach { anomaly ->
                    BentoCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                anomaly.observationType.replace("_", " ").replaceFirstChar { it.uppercase() },
                                style = MaterialTheme.typography.titleMedium,
                                modifier = Modifier.weight(1f)
                            )
                            SeverityPill(label = anomaly.status.replace("_", " ").replaceFirstChar { it.uppercase() })
                        }
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(sanitizeClinicalCopy(anomaly.reasonForFlagging), style = MaterialTheme.typography.bodyMedium)
                        if (anomaly.status == "unreviewed") {
                            Spacer(modifier = Modifier.height(8.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                TextButton(onClick = {
                                    scope.launch { repository.acknowledgeAnomaly(anomaly.id).onSuccess { loadAll() } }
                                }) { Text("Acknowledge") }
                                TextButton(onClick = {
                                    scope.launch { repository.dismissAnomaly(anomaly.id).onSuccess { loadAll() } }
                                }) { Text("Dismiss") }
                            }
                        }
                    }
                }
            }

            // 3. Informational Patterns
            differential?.let { diff ->
                SectionHeader(
                    title = "Related Patterns",
                    subtitle = "Background context only — review any questions with your clinician"
                )
                val activeConditions = diff.screenings.filter { !it.isGated && it.confidenceScore >= 25.0 }
                if (activeConditions.isEmpty()) {
                    EmptyStateCard(
                        title = "No highlighted patterns",
                        description = "Patterns become clearer after 14 check-in days or verified lab results."
                    )
                } else {
                    activeConditions.forEach { cond ->
                        BentoCard {
                            Text(sanitizeConditionTitle(cond.conditionName), style = MaterialTheme.typography.titleMedium)
                            val body = sanitizeClinicalCopy(cond.description.ifBlank { cond.rationale })
                            if (body.isNotBlank()) {
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(body, style = MaterialTheme.typography.bodyMedium, color = colors.onSurfaceVariant)
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun friendlyPriorityLabel(severity: String): String = when (severity.trim().lowercase()) {
    "emergency", "urgent" -> "Discuss Soon"
    "moderate", "warning" -> "Worth Sharing"
    else -> "For Your Visit"
}

private fun sanitizeConditionTitle(raw: String): String {
    val trimmed = raw.trim()
    return when {
        trimmed.contains("Ovarian Cyst", ignoreCase = true) ->
            "Pelvic Pain & Cycle Pattern to Discuss"
        else -> trimmed
            .replace("Potential ", "")
            .replace(Regex("\\s*\\([^)]*\\)"), "")
            .trim()
            .ifBlank { "Symptom Pattern to Discuss" }
    }
}

private fun sanitizeClinicalCopy(raw: String): String {
    return raw
        .replace(Regex("Clinical pattern detected\\s*\\([^)]*%\\s*confidence\\):\\s*", RegexOption.IGNORE_CASE), "")
        .replace(Regex("\\bDr\\.\\s*Dr\\.", RegexOption.IGNORE_CASE), "Dr.")
        .replace(Regex("Recommended workup:.*$", RegexOption.IGNORE_CASE), "")
        .trim()
        .ifBlank { "A recurring symptom pattern was noted in your recent check-ins." }
}

private fun buildClinicianQuestions(alert: BackendAlertDto): List<String> {
    val cleanAction = sanitizeClinicalCopy(alert.recommendedAction)
    val base = mutableListOf(
        "Could these recent symptoms be related to my current cycle or hormone transition?",
        "What options or tests would you recommend we review at my next visit?"
    )
    if (cleanAction.isNotBlank() &&
        !cleanAction.contains("ultrasound", ignoreCase = true) &&
        !cleanAction.contains("A recurring symptom pattern", ignoreCase = true)
    ) {
        base.add(0, cleanAction)
    }
    return base
}
