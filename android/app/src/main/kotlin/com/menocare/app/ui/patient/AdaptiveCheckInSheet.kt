package com.menocare.app.ui.patient

import android.app.Activity
import android.content.Intent
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.ui.BentoCard
import com.menocare.app.core.ui.ErrorStateBanner
import com.menocare.app.core.ui.LoadingStateCard
import com.menocare.app.core.ui.SeverityPill
import com.menocare.app.data.model.*
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun AdaptiveCheckInSheet(
    onDismiss: () -> Unit,
    onSubmitSuccess: () -> Unit
) {
    val repository = MenoCareApplication.instance.container.repository
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme

    var session by remember { mutableStateOf<AdaptiveSessionDto?>(null) }
    val answers = remember { mutableStateMapOf<String, JsonElement>() }
    var isLoading by remember { mutableStateOf(true) }
    var isSubmitting by remember { mutableStateOf(false) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    val startTimeMs = remember { System.currentTimeMillis() }

    // Voice / Free-text NLP Intake state
    var freeText by remember { mutableStateOf("") }
    var isClassifying by remember { mutableStateOf(false) }
    var classification by remember { mutableStateOf<ClassificationResult?>(null) }
    val confirmedCodes = remember { mutableStateListOf<String>() }
    val rejectedCodes = remember { mutableStateListOf<String>() }

    val voiceLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val spoken = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
            if (!spoken.isNullOrBlank()) {
                freeText = if (freeText.isBlank()) spoken else "$freeText. $spoken"
            }
        }
    }

    LaunchedEffect(Unit) {
        isLoading = true
        repository.getDailyAdaptiveSession()
            .onSuccess { dto ->
                session = dto
                answers.clear()
                answers.putAll(dto.answers)
                isLoading = false
            }
            .onFailure { err ->
                isLoading = false
                errorMessage = err.message ?: "Could not load today's adaptive check-in."
            }
    }

    fun syncDraft(code: String, value: JsonElement, syncServer: Boolean = true) {
        answers[code] = value
        val currentSession = session ?: return
        if (!syncServer) return
        scope.launch {
            repository.saveAdaptiveDraft(currentSession.sessionId, DraftSaveRequest(answers.toMap()))
                .onSuccess { updated ->
                    session = currentSession.copy(questions = updated.questions)
                }
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = colors.background,
        dragHandle = { BottomSheetDefaults.DragHandle() }
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text("Daily Adaptive Check-In", style = MaterialTheme.typography.headlineMedium)
                    session?.let {
                        Text(
                            "${it.coreCount} core • ${it.rotatingCount} rotating • ${it.questions.count { q -> q.tier == "adaptive" }} adaptive",
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.onSurfaceVariant
                        )
                    }
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Default.Close, contentDescription = "Close")
                }
            }

            if (errorMessage != null) {
                ErrorStateBanner(message = errorMessage!!)
            }

            if (isLoading) {
                LoadingStateCard("Preparing your daily questions...")
            } else if (session != null) {
                val questions = session!!.questions
                val baseQuestions = questions.filter { it.tier != "adaptive" }
                val answeredBaseCount = baseQuestions.count { q -> answers.containsKey(q.code) }

                LinearProgressIndicator(
                    progress = {
                        if (baseQuestions.isEmpty()) 0f else answeredBaseCount.toFloat() / baseQuestions.size
                    },
                    modifier = Modifier.fillMaxWidth()
                )
                Text(
                    "$answeredBaseCount of ${baseQuestions.size} base questions answered",
                    style = MaterialTheme.typography.labelMedium,
                    color = colors.onSurfaceVariant
                )

                questions.forEach { q ->
                    AdaptiveQuestionCard(
                        question = q,
                        currentAnswer = answers[q.code],
                        onAnswerChanged = { newVal, sync -> syncDraft(q.code, newVal, sync) }
                    )
                }

                // Voice / Free-text Symptom Intake
                BentoCard {
                    Text("Describe Other Symptoms (Optional)", style = MaterialTheme.typography.titleMedium)
                    Spacer(modifier = Modifier.height(6.dp))
                    OutlinedTextField(
                        value = freeText,
                        onValueChange = { freeText = it },
                        placeholder = { Text("e.g. Woke up at 3am drenched in sweat, mild knee ache") },
                        trailingIcon = {
                            IconButton(onClick = {
                                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                                    putExtra(RecognizerIntent.EXTRA_PROMPT, "Describe how you are feeling today")
                                }
                                runCatching { voiceLauncher.launch(intent) }
                            }) {
                                Icon(Icons.Default.Mic, contentDescription = "Voice input")
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp)
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    FilledTonalButton(
                        onClick = {
                            if (freeText.isBlank()) return@FilledTonalButton
                            isClassifying = true
                            scope.launch {
                                repository.classifySymptoms(freeText)
                                    .onSuccess { res ->
                                        classification = res
                                        confirmedCodes.clear()
                                        rejectedCodes.clear()
                                        confirmedCodes.addAll(res.suggestedCategories.map { it.categoryCode })
                                        isClassifying = false
                                    }
                                    .onFailure {
                                        isClassifying = false
                                    }
                            }
                        },
                        enabled = !isClassifying && freeText.isNotBlank()
                    ) {
                        Text(if (isClassifying) "Analysing..." else "Extract Symptoms")
                    }

                    classification?.let { cls ->
                        Spacer(modifier = Modifier.height(10.dp))
                        Text("Tap to confirm or exclude detected symptoms:", style = MaterialTheme.typography.labelMedium)
                        Spacer(modifier = Modifier.height(6.dp))
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            cls.suggestedCategories.forEach { cat ->
                                val isConfirmed = confirmedCodes.contains(cat.categoryCode)
                                FilterChip(
                                    selected = isConfirmed,
                                    onClick = {
                                        if (isConfirmed) {
                                            confirmedCodes.remove(cat.categoryCode)
                                            rejectedCodes.add(cat.categoryCode)
                                        } else {
                                            rejectedCodes.remove(cat.categoryCode)
                                            confirmedCodes.add(cat.categoryCode)
                                        }
                                    },
                                    label = { Text(cat.categoryName) },
                                    leadingIcon = if (isConfirmed) {
                                        { Icon(Icons.Default.Check, null, Modifier.size(16.dp)) }
                                    } else null
                                )
                            }
                        }
                    }
                }

                Button(
                    onClick = {
                        if (answeredBaseCount < baseQuestions.size) {
                            errorMessage = "Please answer all ${baseQuestions.size} core & rotating questions before submitting."
                            return@Button
                        }
                        isSubmitting = true
                        errorMessage = null
                        val elapsedSec = ((System.currentTimeMillis() - startTimeMs) / 1000).toInt().coerceIn(10, 3600)
                        scope.launch {
                            classification?.let { cls ->
                                repository.confirmSymptoms(
                                    cls.extractionId,
                                    ConfirmSymptomsRequest(
                                        confirmedCodes = confirmedCodes.toList(),
                                        rejectedCodes = rejectedCodes.toList()
                                    )
                                )
                            }
                            repository.completeAdaptiveSession(
                                session!!.sessionId,
                                SessionCompleteRequest(
                                    finalAnswers = answers.toMap(),
                                    timeToCompleteSeconds = elapsedSec
                                )
                            ).onSuccess {
                                isSubmitting = false
                                onSubmitSuccess()
                            }.onFailure { err ->
                                isSubmitting = false
                                errorMessage = err.message ?: "Failed to submit daily check-in."
                            }
                        }
                    },
                    enabled = !isSubmitting,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(50.dp),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Text(if (isSubmitting) "Submitting..." else "Complete Daily Check-In")
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AdaptiveQuestionCard(
    question: AdaptiveQuestionDto,
    currentAnswer: JsonElement?,
    onAnswerChanged: (JsonElement, Boolean) -> Unit
) {
    val colors = MaterialTheme.colorScheme
    BentoCard(
        containerColor = if (question.tier == "adaptive") colors.primaryContainer.copy(alpha = 0.35f) else colors.surface
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                question.domain.replace("_", " ").replaceFirstChar { it.uppercase() },
                style = MaterialTheme.typography.labelMedium,
                color = colors.primary
            )
            if (question.tier == "adaptive") {
                SeverityPill(label = "Follow-Up")
            }
        }
        Spacer(modifier = Modifier.height(6.dp))
        Text(question.questionText, style = MaterialTheme.typography.titleMedium)
        Spacer(modifier = Modifier.height(10.dp))

        when (question.inputType) {
            "likert_0_4" -> {
                val obj = currentAnswer as? JsonObject
                val intensity = obj?.get("intensity")?.jsonPrimitive?.intOrNull
                    ?: (currentAnswer as? JsonPrimitive)?.intOrNull
                val frequency = obj?.get("frequency")?.jsonPrimitive?.intOrNull ?: 1
                val labels = listOf("None", "Mild", "Mod", "Severe", "V.Sev")

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    (0..4).forEach { score ->
                        val selected = intensity == score
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .background(
                                    if (selected) colors.primary else colors.surfaceVariant,
                                    RoundedCornerShape(10.dp)
                                )
                                .clickable {
                                    val payload = buildJsonObject {
                                        put("intensity", score)
                                        if (question.requiresFrequency && score > 0) put("frequency", frequency)
                                    }
                                    onAnswerChanged(payload, true)
                                }
                                .padding(vertical = 10.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(
                                    "$score",
                                    style = MaterialTheme.typography.labelLarge,
                                    color = if (selected) colors.onPrimary else colors.onSurface
                                )
                                Text(
                                    labels[score],
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (selected) colors.onPrimary else colors.onSurfaceVariant
                                )
                            }
                        }
                    }
                }

                if (question.requiresFrequency && (intensity ?: 0) > 0) {
                    Spacer(modifier = Modifier.height(8.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Text("Episodes today:", style = MaterialTheme.typography.bodyMedium)
                        FilledTonalIconButton(
                            onClick = {
                                val next = (frequency - 1).coerceAtLeast(1)
                                onAnswerChanged(buildJsonObject {
                                    put("intensity", intensity ?: 1)
                                    put("frequency", next)
                                }, true)
                            },
                            modifier = Modifier.size(32.dp)
                        ) { Text("-") }
                        Text("$frequency", style = MaterialTheme.typography.titleMedium)
                        FilledTonalIconButton(
                            onClick = {
                                val next = frequency + 1
                                onAnswerChanged(buildJsonObject {
                                    put("intensity", intensity ?: 1)
                                    put("frequency", next)
                                }, true)
                            },
                            modifier = Modifier.size(32.dp)
                        ) { Text("+") }
                    }
                }
            }
            "categorical_bleeding" -> {
                val current = (currentAnswer as? JsonPrimitive)?.contentOrNull
                val opts = if (question.options.isNotEmpty()) question.options
                else listOf("none", "spotting", "light", "normal", "heavy")
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    opts.forEach { opt ->
                        FilterChip(
                            selected = current == opt,
                            onClick = { onAnswerChanged(JsonPrimitive(opt), true) },
                            label = { Text(opt.replaceFirstChar { it.uppercase() }) }
                        )
                    }
                }
            }
            "boolean" -> {
                val current = (currentAnswer as? JsonPrimitive)?.booleanOrNull
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = current == true,
                        onClick = { onAnswerChanged(JsonPrimitive(true), false) },
                        label = { Text("Yes") }
                    )
                    FilterChip(
                        selected = current == false,
                        onClick = { onAnswerChanged(JsonPrimitive(false), false) },
                        label = { Text("No") }
                    )
                }
            }
            "single_choice" -> {
                val current = (currentAnswer as? JsonPrimitive)?.contentOrNull
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    question.options.forEach { opt ->
                        FilterChip(
                            selected = current == opt,
                            onClick = { onAnswerChanged(JsonPrimitive(opt), false) },
                            label = { Text(opt) }
                        )
                    }
                }
            }
            else -> {
                var textVal by remember(currentAnswer) {
                    mutableStateOf((currentAnswer as? JsonPrimitive)?.contentOrNull.orEmpty())
                }
                OutlinedTextField(
                    value = textVal,
                    onValueChange = {
                        textVal = it
                        onAnswerChanged(JsonPrimitive(it), false)
                    },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp)
                )
            }
        }
    }
}
