package com.menocare.app.ui.patient

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.ui.*
import com.menocare.app.data.model.ConsultationPrepDto
import com.menocare.app.data.model.DoctorQuestionCreateRequest
import com.menocare.app.data.model.DoctorQuestionDto
import kotlinx.coroutines.async
import kotlinx.coroutines.launch

@Composable
fun CareCompanionScreen() {
    val repository = MenoCareApplication.instance.container.repository
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme

    var questions by remember { mutableStateOf<List<DoctorQuestionDto>>(emptyList()) }
    var preps by remember { mutableStateOf<List<ConsultationPrepDto>>(emptyList()) }
    var isLoading by remember { mutableStateOf(true) }
    var newQuestionText by remember { mutableStateOf("") }
    var feedback by remember { mutableStateOf<String?>(null) }

    fun loadCompanion() {
        isLoading = true
        scope.launch {
            val qDef = async { repository.getDoctorQuestions() }
            val pDef = async { repository.getConsultationPreps() }
            qDef.await().onSuccess { questions = it }
            pDef.await().onSuccess { preps = it }
            isLoading = false
        }
    }

    LaunchedEffect(Unit) { loadCompanion() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        SectionHeader(
            title = "Care Companion & Visit Prep",
            subtitle = "Prepare questions and share a structured summary with your doctor"
        )

        if (feedback != null) {
            BentoCard(containerColor = colors.primaryContainer) {
                Text(feedback!!, color = colors.onPrimaryContainer)
            }
        }

        // Add Question
        BentoCard {
            Text("Questions for Your Doctor", style = MaterialTheme.typography.titleLarge)
            Spacer(modifier = Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                OutlinedTextField(
                    value = newQuestionText,
                    onValueChange = { newQuestionText = it },
                    placeholder = { Text("Add a question for your next visit...") },
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(12.dp)
                )
                Button(
                    onClick = {
                        if (newQuestionText.isBlank()) return@Button
                        scope.launch {
                            repository.createDoctorQuestion(DoctorQuestionCreateRequest(newQuestionText.trim()))
                                .onSuccess {
                                    newQuestionText = ""
                                    loadCompanion()
                                }
                        }
                    }
                ) { Text("Add") }
            }
        }

        if (isLoading) {
            LoadingStateCard("Loading questions & visit preps...")
        } else {
            questions.forEach { q ->
                BentoCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(q.questionText, style = MaterialTheme.typography.bodyLarge)
                            Text(
                                "${q.category} • ${q.status}",
                                style = MaterialTheme.typography.labelMedium,
                                color = colors.onSurfaceVariant
                            )
                        }
                        IconButton(onClick = {
                            scope.launch { repository.deleteDoctorQuestion(q.id).onSuccess { loadCompanion() } }
                        }) {
                            Icon(Icons.Outlined.Delete, contentDescription = "Delete question")
                        }
                    }
                }
            }

            SectionHeader(title = "Consultation Prep Summaries")
            Button(
                onClick = {
                    scope.launch {
                        repository.saveConsultationPrep("Upcoming Consultation Prep", 30)
                            .onSuccess {
                                feedback = "Consultation prep generated and saved."
                                loadCompanion()
                            }
                            .onFailure {
                                feedback = it.message ?: "Unable to generate prep summary."
                            }
                    }
                },
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            ) {
                Text("Generate & Save 30-Day Visit Prep")
            }

            preps.forEach { prep ->
                BentoCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(prep.title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                        SeverityPill(label = if (prep.sharedAt != null) "Shared" else "Draft")
                    }
                    if (prep.summaryText.isNotBlank()) {
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(prep.summaryText, style = MaterialTheme.typography.bodyMedium)
                    }
                    if (prep.sharedAt == null && prep.id.isNotBlank()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        FilledTonalButton(
                            onClick = {
                                scope.launch {
                                    repository.shareConsultationPrep(prep.id)
                                        .onSuccess {
                                            feedback = "Prep summary shared with your linked clinician."
                                            loadCompanion()
                                        }
                                        .onFailure {
                                            feedback = it.message ?: "Link a doctor in Settings before sharing."
                                        }
                                }
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Share with Linked Doctor")
                        }
                    }
                }
            }
        }
    }
}
