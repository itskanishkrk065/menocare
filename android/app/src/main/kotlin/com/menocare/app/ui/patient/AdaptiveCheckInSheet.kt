package com.menocare.app.ui.patient

import android.app.Activity
import android.content.Intent
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.clinical.SymptomCodeMapper
import com.menocare.app.core.theme.MenoCareRadii
import com.menocare.app.core.theme.MenoCareSizes
import com.menocare.app.core.theme.MenoCareSpacing
import com.menocare.app.core.ui.*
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
    var activeStep by remember { mutableIntStateOf(0) } // 0=Core, 1=Rotating, 2=Follow-ups/Notes
    val startTimeMs = remember { System.currentTimeMillis() }

    var freeText by remember { mutableStateOf("") }
    var isClassifying by remember { mutableStateOf(false) }
    var classifyError by remember { mutableStateOf<String?>(null) }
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
                errorMessage = err.message ?: "Could not load today's daily check-in."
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
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        dragHandle = { BottomSheetDefaults.DragHandle() }
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = MenoCareSpacing.md)
                .padding(bottom = MenoCareSpacing.lg),
            verticalArrangement = Arrangement.spacedBy(MenoCareSpacing.sm)
        ) {
            // Sheet Header
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Daily Check-In", style = MaterialTheme.typography.headlineMedium)
                    session?.let { s ->
                        val adaptiveCount = s.questions.count { it.isAdaptive }
                        Text(
                            "${s.coreCount} daily essentials • ${s.rotatingCount} rotating" +
                                if (adaptiveCount > 0) " • $adaptiveCount follow-up" else "",
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.onSurfaceVariant
                        )
                    }
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Default.Close, contentDescription = "Close check-in")
                }
            }

            if (errorMessage != null) {
                ErrorStateBanner(message = errorMessage!!)
            }

            if (isLoading) {
                LoadingStateCard("Preparing your daily questions...")
            } else if (session != null) {
                val questions = session!!.questions
                val coreQuestions = questions.filter { it.category == "core" || (it.tier == "core" && !it.isAdaptive && !it.code.startsWith("ROT_")) }
                val rotatingQuestions = questions.filter { it.category == "rotating" || it.code.startsWith("ROT_") }
                val adaptiveQuestions = questions.filter { it.isAdaptive }
                val baseQuestions = questions.filter { !it.isAdaptive }
                val answeredBaseCount = baseQuestions.count { answers.containsKey(it.code) }

                // Progress bar + count
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    LinearProgressIndicator(
                        progress = {
                            if (baseQuestions.isEmpty()) 0f else answeredBaseCount.toFloat() / baseQuestions.size
                        },
                        modifier = Modifier.fillMaxWidth()
                    )
                    Text(
                        "$answeredBaseCount of ${baseQuestions.size} required questions answered",
                        style = MaterialTheme.typography.labelMedium,
                        color = colors.onSurfaceVariant
                    )
                }

                // Guided 3-step selector
                val step3Label = if (adaptiveQuestions.isNotEmpty()) "Follow-Up (${adaptiveQuestions.size})" else "Notes"
                SegmentedSelector(
                    options = listOf(
                        0 to "Core (${coreQuestions.size})",
                        1 to "Rotating (${rotatingQuestions.size})",
                        2 to step3Label
                    ),
                    selected = activeStep,
                    onSelect = { activeStep = it }
                )

                // Scrollable step content
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f, fill = false)
                        .heightIn(max = 460.dp)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(MenoCareSpacing.sm)
                ) {
                    when (activeStep) {
                        0 -> coreQuestions.forEach { q ->
                            AdaptiveQuestionCard(
                                question = q,
                                currentAnswer = answers[q.code],
                                onAnswerChanged = { v, sync -> syncDraft(q.code, v, sync) }
                            )
                        }
                        1 -> rotatingQuestions.forEach { q ->
                            AdaptiveQuestionCard(
                                question = q,
                                currentAnswer = answers[q.code],
                                onAnswerChanged = { v, sync -> syncDraft(q.code, v, sync) }
                            )
                        }
                        else -> {
                            adaptiveQuestions.forEach { q ->
                                AdaptiveQuestionCard(
                                    question = q,
                                    currentAnswer = answers[q.code],
                                    onAnswerChanged = { v, sync -> syncDraft(q.code, v, sync) }
                                )
                            }

                            // Optional Voice / Free-Text Symptom Intake
                            BentoCard {
                                Text("Additional Symptoms (Optional)", style = MaterialTheme.typography.titleMedium)
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    "Describe anything else you noticed today, or use voice input.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = colors.onSurfaceVariant
                                )
                                Spacer(modifier = Modifier.height(8.dp))
                                OutlinedTextField(
                                    value = freeText,
                                    onValueChange = { freeText = it },
                                    placeholder = { Text("e.g. Woke at 3am with night sweats, mild knee stiffness") },
                                    trailingIcon = {
                                        IconButton(onClick = {
                                            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                                                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                                                putExtra(RecognizerIntent.EXTRA_PROMPT, "Describe how you are feeling today")
                                            }
                                            runCatching { voiceLauncher.launch(intent) }
                                        }) {
                                            Icon(Icons.Default.Mic, contentDescription = "Voice symptom input")
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(MenoCareRadii.md)
                                )
                                if (classifyError != null) {
                                    Spacer(modifier = Modifier.height(6.dp))
                                    Text(classifyError!!, style = MaterialTheme.typography.bodyMedium, color = colors.error)
                                }
                                Spacer(modifier = Modifier.height(8.dp))
                                FilledTonalButton(
                                    onClick = {
                                        if (freeText.isBlank()) return@FilledTonalButton
                                        isClassifying = true
                                        classifyError = null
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
                                                    classifyError = "Could not extract symptoms right now. You can still submit your check-in."
                                                }
                                        }
                                    },
                                    enabled = !isClassifying && freeText.isNotBlank()
                                ) {
                                    Text(if (isClassifying) "Analysing..." else "Extract Symptoms")
                                }

                                classification?.let { cls ->
                                    Spacer(modifier = Modifier.height(10.dp))
                                    Text("Tap to confirm detected symptoms:", style = MaterialTheme.typography.labelMedium)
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
                        }
                    }
                }

                // Step / Submit Action Row
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    if (activeStep > 0) {
                        OutlinedButton(
                            onClick = { activeStep-- },
                            modifier = Modifier.height(MenoCareSizes.buttonHeight),
                            shape = RoundedCornerShape(MenoCareRadii.md)
                        ) { Text("Back") }
                    }
                    if (activeStep < 2) {
                        Button(
                            onClick = { activeStep++ },
                            modifier = Modifier.weight(1f).height(MenoCareSizes.buttonHeight),
                            shape = RoundedCornerShape(MenoCareRadii.md)
                        ) {
                            Text(if (activeStep == 0) "Next: Rotating Questions" else "Next: Review & Notes")
                        }
                    } else {
                        Button(
                            onClick = {
                                if (answeredBaseCount < baseQuestions.size) {
                                    errorMessage = "Please answer all ${baseQuestions.size} required questions (${baseQuestions.size - answeredBaseCount} remaining)."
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
                                    }.onFailure {
                                        isSubmitting = false
                                        errorMessage = "Could not submit your check-in right now. Your answers are saved—please try again."
                                    }
                                }
                            },
                            enabled = !isSubmitting,
                            modifier = Modifier.weight(1f).height(MenoCareSizes.buttonHeight),
                            shape = RoundedCornerShape(MenoCareRadii.md)
                        ) {
                            Text(if (isSubmitting) "Submitting..." else "Complete Daily Check-In")
                        }
                    }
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
        containerColor = if (question.isAdaptive) colors.primaryContainer.copy(alpha = 0.35f) else colors.surface
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = SymptomCodeMapper.labelFor(question.code, question.resolvedTitle),
                style = MaterialTheme.typography.titleMedium,
                color = colors.onSurface,
                modifier = Modifier.weight(1f)
            )
            Spacer(modifier = Modifier.width(8.dp))
            SeverityPill(
                label = if (question.isAdaptive) "Follow-Up"
                else SymptomCodeMapper.domainLabel(question.domain)
            )
        }
        if (question.resolvedPrompt.isNotBlank()) {
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = question.resolvedPrompt,
                style = MaterialTheme.typography.bodyMedium,
                color = colors.onSurfaceVariant
            )
        }
        Spacer(modifier = Modifier.height(10.dp))

        when (question.inputType) {
            "likert_0_4" -> {
                val obj = currentAnswer as? JsonObject
                val intensity = obj?.get("intensity")?.jsonPrimitive?.intOrNull
                    ?: (currentAnswer as? JsonPrimitive)?.intOrNull
                val frequency = obj?.get("frequency")?.jsonPrimitive?.intOrNull ?: 1
                val fullLabels = listOf("None", "Mild", "Moderate", "Severe", "Very Severe")

                // Accessible 5-level severity selector with full wording
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    (0..4).forEach { score ->
                        val selected = intensity == score
                        Surface(
                            modifier = Modifier
                                .defaultMinSize(minHeight = MenoCareSizes.minTouchTarget)
                                .clip(RoundedCornerShape(MenoCareRadii.sm))
                                .clickable {
                                    val payload = buildJsonObject {
                                        put("intensity", score)
                                        if (question.requiresFrequency && score > 0) put("frequency", frequency)
                                    }
                                    onAnswerChanged(payload, true)
                                },
                            shape = RoundedCornerShape(MenoCareRadii.sm),
                            color = if (selected) colors.primary else colors.surfaceVariant,
                            border = BorderStroke(
                                1.dp,
                                if (selected) colors.primary else colors.outline.copy(alpha = 0.5f)
                            )
                        ) {
                            Box(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = "$score · ${fullLabels[score]}",
                                    style = MaterialTheme.typography.labelLarge,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                    color = if (selected) colors.onPrimary else colors.onSurface,
                                    textAlign = TextAlign.Center
                                )
                            }
                        }
                    }
                }

                if (question.requiresFrequency && (intensity ?: 0) > 0) {
                    Spacer(modifier = Modifier.height(10.dp))
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(colors.surfaceVariant.copy(alpha = 0.5f), RoundedCornerShape(MenoCareRadii.sm))
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            question.frequencyLabel ?: "Episodes today",
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.weight(1f)
                        )
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            FilledTonalIconButton(
                                onClick = {
                                    val next = (frequency - 1).coerceAtLeast(1)
                                    onAnswerChanged(buildJsonObject {
                                        put("intensity", intensity ?: 1)
                                        put("frequency", next)
                                    }, true)
                                },
                                modifier = Modifier.size(40.dp)
                            ) { Text("-", style = MaterialTheme.typography.titleMedium) }
                            Text(
                                "$frequency",
                                style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum")
                            )
                            FilledTonalIconButton(
                                onClick = {
                                    val next = (frequency + 1).coerceAtMost(50)
                                    onAnswerChanged(buildJsonObject {
                                        put("intensity", intensity ?: 1)
                                        put("frequency", next)
                                    }, true)
                                },
                                modifier = Modifier.size(40.dp)
                            ) { Text("+", style = MaterialTheme.typography.titleMedium) }
                        }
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
                    shape = RoundedCornerShape(MenoCareRadii.md)
                )
            }
        }
    }
}
