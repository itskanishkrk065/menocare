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
import com.menocare.app.core.theme.LocalSemanticColors
import com.menocare.app.core.theme.MenoCareRadii
import com.menocare.app.core.theme.MenoCareSpacing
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
    val semantic = LocalSemanticColors.current

    var medications by remember { mutableStateOf<List<BackendMedicationDto>>(emptyList()) }
    var adherence by remember { mutableStateOf<BackendAdherenceDto?>(null) }
    var isLoading by remember { mutableStateOf(true) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var showAddDialog by remember { mutableStateOf(false) }
    var pendingDeleteMed by remember { mutableStateOf<BackendMedicationDto?>(null) }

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
            .padding(MenoCareSpacing.md),
        verticalArrangement = Arrangement.spacedBy(MenoCareSpacing.sm)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text("Medications & Adherence", style = MaterialTheme.typography.titleLarge)
                Text(
                    "Daily checklist & 30-day consistency",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.onSurfaceVariant
                )
            }
            FilledTonalButton(
                onClick = { showAddDialog = true },
                shape = RoundedCornerShape(MenoCareRadii.md)
            ) {
                Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(4.dp))
                Text("Add")
            }
        }

        if (isLoading && medications.isEmpty()) {
            LoadingStateCard("Loading your medication plan...")
        } else if (errorMessage != null) {
            ErrorStateBanner(message = errorMessage!!, onRetry = { loadCare() })
        }

        // Adherence Summary Card (using backend `adherence_rate_pct`)
        val adh = adherence
        val takenTodayCount = medications.count { it.takenToday }
        BentoCard(containerColor = colors.primaryContainer.copy(alpha = 0.5f)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("30-Day Adherence", style = MaterialTheme.typography.titleMedium)
                    Text(
                        text = if (medications.isNotEmpty())
                            "$takenTodayCount of ${medications.size} taken today" +
                                (adh?.let { " • ${it.totalDosesLogged} total doses logged" } ?: "")
                        else
                            "Add active medications to track adherence",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.onSurfaceVariant
                    )
                }
                Spacer(modifier = Modifier.width(12.dp))
                Text(
                    text = if (medications.isNotEmpty() && adh != null)
                        "${adh.adherenceRatePct.toInt()}%"
                    else "—",
                    style = MaterialTheme.typography.headlineLarge.copy(fontFeatureSettings = "tnum"),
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
                BentoCard(contentPadding = PaddingValues(MenoCareSpacing.sm)) {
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
                        Spacer(modifier = Modifier.width(6.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Text(
                                    med.name,
                                    style = MaterialTheme.typography.titleMedium,
                                    modifier = Modifier.weight(1f, fill = false)
                                )
                                SeverityPill(
                                    label = if (med.takenToday) "Taken" else "Due today",
                                    containerColor = if (med.takenToday) semantic.successContainer else colors.surfaceVariant,
                                    contentColor = if (med.takenToday) semantic.success else colors.onSurfaceVariant
                                )
                            }
                            Text(
                                "${med.dosage} • ${med.frequency.replace("_", " ").replaceFirstChar { it.uppercase() }}",
                                style = MaterialTheme.typography.bodyMedium,
                                color = colors.onSurfaceVariant
                            )
                            if (!med.instructions.isNullOrBlank()) {
                                Spacer(modifier = Modifier.height(2.dp))
                                Text(
                                    med.instructions,
                                    style = MaterialTheme.typography.labelMedium,
                                    color = colors.primary
                                )
                            }
                        }
                        IconButton(onClick = { pendingDeleteMed = med }) {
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
    }

    // Delete Confirmation Dialog
    pendingDeleteMed?.let { med ->
        AlertDialog(
            onDismissRequest = { pendingDeleteMed = null },
            title = { Text("Remove Medication?") },
            text = { Text("Remove ${med.name} (${med.dosage}) from your active medication routine?") },
            confirmButton = {
                Button(
                    onClick = {
                        pendingDeleteMed = null
                        scope.launch { repository.deleteMedication(med.id).onSuccess { loadCare() } }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = colors.error)
                ) { Text("Remove") }
            },
            dismissButton = {
                TextButton(onClick = { pendingDeleteMed = null }) { Text("Cancel") }
            }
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
                        shape = RoundedCornerShape(MenoCareRadii.md)
                    )
                    OutlinedTextField(
                        value = dosage,
                        onValueChange = { dosage = it },
                        label = { Text("Dosage (e.g. 50 mcg, 200 mg)") },
                        shape = RoundedCornerShape(MenoCareRadii.md)
                    )
                    OutlinedTextField(
                        value = frequency,
                        onValueChange = { frequency = it },
                        label = { Text("Frequency (e.g. Once daily)") },
                        shape = RoundedCornerShape(MenoCareRadii.md)
                    )
                    OutlinedTextField(
                        value = instructions,
                        onValueChange = { instructions = it },
                        label = { Text("Instructions (optional)") },
                        shape = RoundedCornerShape(MenoCareRadii.md)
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
