package com.menocare.app.ui.patient

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.ui.ErrorStateBanner
import com.menocare.app.core.ui.SeverityPill
import com.menocare.app.data.model.BaselineMrsRequest
import com.menocare.app.data.model.BaselineMrsResponse
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

private val MRS_ITEMS = listOf(
    "MRS_01" to "Hot flashes, sweating (episodes of sweating)",
    "MRS_02" to "Heart discomfort (unusual awareness of heart beat, racing)",
    "MRS_03" to "Sleep problems (difficulty falling asleep, waking early)",
    "MRS_04" to "Depressive mood (feeling down, sad, on the verge of tears)",
    "MRS_05" to "Irritability (feeling nervous, inner tension, aggressive)",
    "MRS_06" to "Anxiety (inner restlessness, feeling panicky)",
    "MRS_07" to "Physical and mental exhaustion (general decrease in performance)",
    "MRS_08" to "Sexual problems (change in sexual desire, activity, satisfaction)",
    "MRS_09" to "Bladder problems (difficulty urinating, increased need, incontinence)",
    "MRS_10" to "Dryness of vagina (sensation of dryness or burning)",
    "MRS_11" to "Joint and muscular discomfort (pain in joints, rheumatoid complaints)"
)

@Composable
fun MrsAssessmentDialog(
    onDismiss: () -> Unit,
    onCompleted: () -> Unit = {}
) {
    val repository = MenoCareApplication.instance.container.repository
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme

    val scores = remember {
        mutableStateMapOf<String, Int>().apply {
            MRS_ITEMS.forEach { (code, _) -> put(code, 0) }
        }
    }
    var amenorrheaDays by remember { mutableFloatStateOf(0f) }
    var cycleVariationDays by remember { mutableFloatStateOf(0f) }
    var isOophorectomy by remember { mutableStateOf(false) }
    var isSubmitting by remember { mutableStateOf(false) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var result by remember { mutableStateOf<BaselineMrsResponse?>(null) }

    val totalScore = scores.values.sum()

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("Menopause Rating Scale")
                SeverityPill(label = "$totalScore / 44")
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .heightIn(max = 440.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                if (errorMessage != null) {
                    ErrorStateBanner(message = errorMessage!!)
                }

                if (result != null) {
                    Text(
                        "Baseline MRS Saved",
                        style = MaterialTheme.typography.titleLarge,
                        color = colors.primary
                    )
                    Text("Total Score: ${result!!.mrsScore.totalScore}/44 (${result!!.mrsScore.severity})")
                    Text("STRAW+10 Stage: ${result!!.strawStageLabel}")
                } else {
                    Text(
                        "Rate each symptom from 0 (None) to 4 (Very Severe):",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.onSurfaceVariant
                    )
                    MRS_ITEMS.forEach { (code, label) ->
                        val current = scores[code] ?: 0
                        Column {
                            Text("$label ($current/4)", style = MaterialTheme.typography.labelLarge)
                            Slider(
                                value = current.toFloat(),
                                onValueChange = { scores[code] = it.roundToInt().coerceIn(0, 4) },
                                valueRange = 0f..4f,
                                steps = 3
                            )
                        }
                    }
                    HorizontalDivider()
                    Text("Cycle Context for STRAW+10 Staging", style = MaterialTheme.typography.titleMedium)
                    Text("Days since last period: ${amenorrheaDays.roundToInt()}", style = MaterialTheme.typography.bodyMedium)
                    Slider(value = amenorrheaDays, onValueChange = { amenorrheaDays = it }, valueRange = 0f..400f)
                    Text("Cycle length variation (days): ${cycleVariationDays.roundToInt()}", style = MaterialTheme.typography.bodyMedium)
                    Slider(value = cycleVariationDays, onValueChange = { cycleVariationDays = it }, valueRange = 0f..45f)
                    Row {
                        Checkbox(checked = isOophorectomy, onCheckedChange = { isOophorectomy = it })
                        Text("History of bilateral oophorectomy", modifier = Modifier.padding(top = 12.dp))
                    }
                }
            }
        },
        confirmButton = {
            if (result != null) {
                Button(onClick = {
                    onCompleted()
                    onDismiss()
                }) { Text("Done") }
            } else {
                Button(
                    onClick = {
                        isSubmitting = true
                        errorMessage = null
                        scope.launch {
                            repository.submitBaselineMrs(
                                BaselineMrsRequest(
                                    responses = scores.toMap(),
                                    cycleLengthVariationDays = cycleVariationDays.roundToInt(),
                                    amenorrheaDays = amenorrheaDays.roundToInt(),
                                    isBilateralOophorectomy = isOophorectomy
                                )
                            ).onSuccess {
                                isSubmitting = false
                                result = it
                            }.onFailure { err ->
                                isSubmitting = false
                                errorMessage = err.message ?: "Unable to submit MRS assessment."
                            }
                        }
                    },
                    enabled = !isSubmitting
                ) { Text(if (isSubmitting) "Saving..." else "Submit MRS") }
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Close") }
        }
    )
}
