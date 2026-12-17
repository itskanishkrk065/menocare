package com.menocare.app.ui.patient

import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.VideoCall
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.ui.*
import com.menocare.app.data.model.BackendAppointmentDto
import com.menocare.app.data.model.RequestAppointmentRequest
import kotlinx.coroutines.launch
import java.time.LocalDate

@Composable
fun PatientTelehealthScreen() {
    val repository = MenoCareApplication.instance.container.repository
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme

    var appointments by remember { mutableStateOf<List<BackendAppointmentDto>>(emptyList()) }
    var isLoading by remember { mutableStateOf(true) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var showRequestDialog by remember { mutableStateOf(false) }

    fun loadAppointments() {
        isLoading = true
        errorMessage = null
        scope.launch {
            repository.getAppointments()
                .onSuccess {
                    appointments = it
                    isLoading = false
                }
                .onFailure { err ->
                    isLoading = false
                    errorMessage = err.message ?: "Unable to load telehealth appointments."
                }
        }
    }

    LaunchedEffect(Unit) { loadAppointments() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        SectionHeader(
            title = "Telehealth & Visits",
            subtitle = "Video consultations with your linked specialist",
            actionLabel = "Request Visit",
            onActionClick = { showRequestDialog = true }
        )

        if (isLoading) {
            LoadingStateCard("Loading your appointments...")
        } else if (errorMessage != null) {
            ErrorStateBanner(message = errorMessage!!, onRetry = { loadAppointments() })
        }

        if (appointments.isEmpty() && !isLoading) {
            EmptyStateCard(
                title = "No scheduled appointments",
                description = "Request a video consultation with your linked clinician.",
                actionLabel = "Request Appointment",
                onAction = { showRequestDialog = true }
            )
        } else {
            appointments.forEach { appt ->
                BentoCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(appt.requestedDate.take(16).replace("T", " "), style = MaterialTheme.typography.titleMedium)
                            appt.doctorName?.let {
                                Text("With $it", style = MaterialTheme.typography.bodyMedium, color = colors.primary)
                            }
                        }
                        SeverityPill(label = appt.status.replaceFirstChar { it.uppercase() })
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(appt.reason, style = MaterialTheme.typography.bodyMedium)
                    if (!appt.doctorNotes.isNullOrBlank()) {
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            "Clinician note: ${appt.doctorNotes}",
                            style = MaterialTheme.typography.labelMedium,
                            color = colors.onSurfaceVariant
                        )
                    }
                    if (!appt.meetingLink.isNullOrBlank() && appt.status != "cancelled") {
                        Spacer(modifier = Modifier.height(12.dp))
                        Button(
                            onClick = {
                                val intent = CustomTabsIntent.Builder().build()
                                intent.launchUrl(context, Uri.parse(appt.meetingLink))
                            },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp)
                        ) {
                            Icon(Icons.Default.VideoCall, contentDescription = null)
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Join Video Consultation")
                        }
                    }
                }
            }
        }

        ExtendedFloatingActionButton(
            onClick = { showRequestDialog = true },
            icon = { Icon(Icons.Default.Add, contentDescription = null) },
            text = { Text("Request Appointment") }
        )
    }

    if (showRequestDialog) {
        var reason by remember { mutableStateOf("") }
        var preferredDate by remember { mutableStateOf(LocalDate.now().plusDays(3).toString()) }
        var reqError by remember { mutableStateOf<String?>(null) }

        AlertDialog(
            onDismissRequest = { showRequestDialog = false },
            title = { Text("Request Telehealth Visit") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (reqError != null) {
                        Text(reqError!!, color = colors.error, style = MaterialTheme.typography.bodyMedium)
                    }
                    OutlinedTextField(
                        value = preferredDate,
                        onValueChange = { preferredDate = it },
                        label = { Text("Preferred Date (YYYY-MM-DD)") },
                        shape = RoundedCornerShape(12.dp)
                    )
                    OutlinedTextField(
                        value = reason,
                        onValueChange = { reason = it },
                        label = { Text("Reason for Consultation") },
                        minLines = 2,
                        shape = RoundedCornerShape(12.dp)
                    )
                }
            },
            confirmButton = {
                Button(onClick = {
                    if (reason.isBlank()) {
                        reqError = "Please enter a reason for the visit."
                        return@Button
                    }
                    scope.launch {
                        repository.requestAppointment(
                            RequestAppointmentRequest(
                                reason = reason.trim(),
                                requestedDate = preferredDate.trim()
                            )
                        ).onSuccess {
                            showRequestDialog = false
                            loadAppointments()
                        }.onFailure { err ->
                            reqError = err.message ?: "Link a doctor in Settings first to request visits."
                        }
                    }
                }) { Text("Submit") }
            },
            dismissButton = {
                TextButton(onClick = { showRequestDialog = false }) { Text("Cancel") }
            }
        )
    }
}
