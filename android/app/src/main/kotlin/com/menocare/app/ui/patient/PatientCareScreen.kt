package com.menocare.app.ui.patient

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.ui.*
import com.menocare.app.data.model.BackendAdherenceDto
import com.menocare.app.data.model.BackendMedicationDto
import com.menocare.app.data.model.CreateMedicationRequest
import kotlinx.coroutines.async
import kotlinx.coroutines.launch

@Composable
fun PatientCareScreen() {
    val repository = MenoCareApplication.instance.container.repository
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme

    var medications by remember { mutableStateOf<List<BackendMedicationDto>>(emptyList()) }
    var adherence by remember { mutableStateOf<BackendAdherenceDto?>(null) }
    var isLoading by remember { mutableStateOf(true) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var showAddDialog by remember { mutableStateOf(false) }

    fun loadCare() {
        isLoading = true
        errorMessage = null
        scope.launch {
            val medsDef = async { repository.getMedications() }
            val adhDef = async { repository.getAdherenceStats() }
            medsDef.await()
                .onSuccess { medications = it }
                .onFailure { errorMessage = it.message ?: "Unable to load medications." }
            adhDef.await().onSuccess { adherence = it }
            isLoading = false
        }
    }

    LaunchedEffect(Unit) { loadCare() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        SectionHeader(
            title = "Medications & Adherence",
            subtitle = "Daily therapy checklist & 30-day consistency",
            actionLabel = "Add",
            onActionClick = { showAddDialog = true }
        )

        if (isLoading && medications.isEmpty()) {
            LoadingStateCard("Loading your medication plan...")
        } else if (errorMessage != null) {
            ErrorStateBanner(message = errorMessage!!, onRetry = { loadCare() })
        }

        // Adherence Card (live data, no hardcoded 94%)
        BentoCard(containerColor = colors.primaryContainer.copy(alpha = 0.5f)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text("30-Day Adherence", style = MaterialTheme.typography.titleMedium)
                    val adh = adherence
                    Text(
                        text = if (adh != null && adh.expectedCount > 0)
                            "${adh.takenCount} of ${adh.expectedCount} doses logged"
                        else
                            "Add active medications to track adherence",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.onSurfaceVariant
                    )
                }
                Text(
                    text = adherence?.let { "${it.adherencePct.toInt()}%" } ?: "—",
                    style = MaterialTheme.typography.headlineLarge,
                    color = colors.primary
                )
            }
        }

        if (medications.isEmpty() && !isLoading) {
            EmptyStateCard(
                title = "No active medications",
                description = "Add HRT, supplements, or prescriptions to track daily doses.",
                actionLabel = "Add Medication",
                onAction = { showAddDialog = true }
            )
        } else {
            medications.forEach { med ->
                BentoCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Checkbox(
                            checked = med.takenToday,
                            onCheckedChange = {
                                scope.launch {
                                    repository.toggleMedication(med.id).onSuccess { loadCare() }
                                }
                            }
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(med.name, style = MaterialTheme.typography.titleMedium)
                            Text(
                                "${med.dosage} • ${med.frequency}",
                                style = MaterialTheme.typography.bodyMedium,
                                color = colors.onSurfaceVariant
                            )
                            if (!med.instructions.isNullOrBlank()) {
                                Text(
                                    med.instructions,
                                    style = MaterialTheme.typography.labelMedium,
                                    color = colors.primary
                                )
                            }
                        }
                        IconButton(onClick = {
                            scope.launch {
                                repository.deleteMedication(med.id).onSuccess { loadCare() }
                            }
                        }) {
                            Icon(
                                Icons.Outlined.Delete,
                                contentDescription = "Remove ${med.name}",
                                tint = colors.onSurfaceVariant
                            )
                        }
                    }
                }
            }
        }

        ExtendedFloatingActionButton(
            onClick = { showAddDialog = true },
            icon = { Icon(Icons.Default.Add, contentDescription = null) },
            text = { Text("Add Medication") }
        )
    }

    if (showAddDialog) {
        var name by remember { mutableStateOf("") }
        var dosage by remember { mutableStateOf("") }
        var frequency by remember { mutableStateOf("Once daily") }
        var instructions by remember { mutableStateOf("") }

        AlertDialog(
            onDismissRequest = { showAddDialog = false },
            title = { Text("Add Medication") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it },
                        label = { Text("Medication / Supplement Name") },
                        shape = RoundedCornerShape(12.dp)
                    )
                    OutlinedTextField(
                        value = dosage,
                        onValueChange = { dosage = it },
                        label = { Text("Dosage (e.g. 50 mcg, 200 mg)") },
                        shape = RoundedCornerShape(12.dp)
                    )
                    OutlinedTextField(
                        value = frequency,
                        onValueChange = { frequency = it },
                        label = { Text("Frequency (e.g. Once daily)") },
                        shape = RoundedCornerShape(12.dp)
                    )
                    OutlinedTextField(
                        value = instructions,
                        onValueChange = { instructions = it },
                        label = { Text("Instructions (optional)") },
                        shape = RoundedCornerShape(12.dp)
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        if (name.isBlank() || dosage.isBlank()) return@Button
                        scope.launch {
                            repository.createMedication(
                                CreateMedicationRequest(
                                    name = name.trim(),
                                    dosage = dosage.trim(),
                                    frequency = frequency.trim(),
                                    instructions = instructions.trim().takeIf { it.isNotBlank() }
                                )
                            ).onSuccess {
                                showAddDialog = false
                                loadCare()
                            }
                        }
                    }
                ) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = { showAddDialog = false }) { Text("Cancel") }
            }
        )
    }
}
