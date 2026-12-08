package com.menocare.app.ui.patient

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.network.TokenManager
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

    var isLoading by remember { mutableStateOf(true) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var alerts by remember { mutableStateOf<List<BackendAlertDto>>(emptyList()) }
    var differential by remember { mutableStateOf<DifferentialResponseDto?>(null) }
    var anomalies by remember { mutableStateOf<List<ClinicalTrendAnomalyDto>>(emptyList()) }

    fun loadAll() {
        isLoading = true
        errorMessage = null
        scope.launch {
            val alertsDef = async { repository.getAlerts() }
            val diffDef = async { repository.getDifferential() }
            val profileId = TokenManager.getProfileId()
            val anomDef = profileId?.let { async { repository.getPatientAnomalies(it) } }

            alertsDef.await().onSuccess { alerts = it }.onFailure { errorMessage = it.message }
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
            title = "Health Insights & Screening",
            subtitle = "Observations and screening patterns to discuss with your clinician"
        )

        if (isLoading) {
            LoadingStateCard("Evaluating your clinical insights...")
        } else {
            if (errorMessage != null) {
                ErrorStateBanner(message = errorMessage!!, onRetry = { loadAll() })
            }

            // 1. Active Alerts
            val activeAlerts = alerts.filter { !it.isAcknowledgedByPatient }
            SectionHeader(title = "Clinical Observations (${activeAlerts.size})")
            if (activeAlerts.isEmpty()) {
                EmptyStateCard(
                    title = "No active observations",
                    description = "All clinical observations have been reviewed."
                )
            } else {
                activeAlerts.forEach { alert ->
                    BentoCard(
                        containerColor = if (alert.severityLevel == "emergency" || alert.severityLevel == "urgent")
                            colors.errorContainer else colors.surface
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                alert.conditionName,
                                style = MaterialTheme.typography.titleMedium,
                                modifier = Modifier.weight(1f)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            SeverityPill(label = alert.severityLevel.uppercase())
                        }
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(alert.description, style = MaterialTheme.typography.bodyMedium)
                        if (alert.recommendedAction.isNotBlank()) {
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                "Suggested next step: ${alert.recommendedAction}",
                                style = MaterialTheme.typography.labelMedium,
                                color = colors.primary
                            )
                        }
                        Spacer(modifier = Modifier.height(10.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilledTonalButton(onClick = {
                                scope.launch { repository.acknowledgeAlert(alert.id).onSuccess { loadAll() } }
                            }) { Text("Acknowledge") }
                            OutlinedButton(onClick = {
                                scope.launch {
                                    repository.createSavedInsight(
                                        SavedInsightCreateRequest(
                                            itemType = "alert",
                                            refId = alert.id,
                                            title = alert.conditionName,
                                            summary = alert.description
                                        )
                                    )
                                }
                            }) { Text("Save") }
                        }
                    }
                }
            }

            // 2. Trend Anomalies
            if (anomalies.isNotEmpty()) {
                SectionHeader(title = "Trend Anomalies (${anomalies.size})")
                anomalies.forEach { anomaly ->
                    BentoCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(anomaly.observationType.replace("_", " "), style = MaterialTheme.typography.titleMedium)
                            SeverityPill(label = anomaly.status)
                        }
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(anomaly.reasonForFlagging, style = MaterialTheme.typography.bodyMedium)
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

            // 3. Differential Screening (using backend `screenings` list)
            differential?.let { diff ->
                SectionHeader(
                    title = "Differential Screening",
                    subtitle = "Informational screening patterns only — not a medical diagnosis"
                )
                val activeConditions = diff.screenings.filter { !it.isGated && it.confidenceScore >= 25.0 }
                if (activeConditions.isEmpty()) {
                    EmptyStateCard(
                        title = "No elevated screening patterns",
                        description = "Tier B screening patterns unlock after 14 recorded days or verified lab reports."
                    )
                } else {
                    activeConditions.forEach { cond ->
                        BentoCard {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(cond.conditionName, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                                SeverityPill(label = "${cond.confidenceScore.toInt()}% pattern")
                            }
                            val body = cond.description.ifBlank { cond.rationale }
                            if (body.isNotBlank()) {
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(body, style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                }
            }
        }
    }
}
