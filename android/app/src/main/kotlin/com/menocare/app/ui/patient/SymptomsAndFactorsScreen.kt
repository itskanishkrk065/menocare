package com.menocare.app.ui.patient

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.network.TokenManager
import com.menocare.app.core.ui.*
import com.menocare.app.data.local.DailyFactorEntry
import com.menocare.app.data.model.AssessmentHistoryItemDto
import kotlinx.coroutines.launch
import java.time.LocalDate

private val SUPPORTIVE_HABITS = listOf("Morning walk", "Cool bedroom", "Hydration 2L+", "Mindful breathing")
private val COMMON_TRIGGERS = listOf("Caffeine", "Alcohol", "Spicy food", "High stress", "Late screen time", "Warm room")

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SymptomsAndFactorsScreen() {
    val container = MenoCareApplication.instance.container
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme
    val userId = TokenManager.getUserId() ?: "default"
    val today = LocalDate.now().toString()

    val factorEntries by container.triggerFactorsStore
        .observeEntries(userId)
        .collectAsState(initial = emptyMap())
    val todayEntry = factorEntries[today] ?: DailyFactorEntry(date = today)

    var history by remember { mutableStateOf<List<AssessmentHistoryItemDto>>(emptyList()) }
    LaunchedEffect(Unit) {
        container.repository.getAssessmentHistory().onSuccess { history = it }
    }

    val recent30 = history.take(30)
    val headSleepCount = recent30.count { item ->
        item.responses.any { (k, v) -> (k.contains("SL") || k.contains("COG") || k.contains("PS")) && v.intensity >= 2 }
    }
    val chestFaceCount = recent30.count { item ->
        item.responses.any { (k, v) -> k.contains("VM") && v.intensity >= 2 }
    }
    val pelvicCount = recent30.count { item ->
        (item.bleeding?.status ?: "none") != "none" ||
            item.responses.any { (k, v) -> (k.contains("URO") || k.contains("BL")) && v.intensity >= 2 }
    }
    val jointCount = recent30.count { item ->
        item.responses.any { (k, v) -> k.contains("PH") && v.intensity >= 2 }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        SectionHeader(
            title = "Symptoms & Daily Factors",
            subtitle = "Anatomical symptom concentration & local habit/trigger tracking"
        )

        BentoCard {
            Text("30-Day Body Hotspot Summary", style = MaterialTheme.typography.titleLarge)
            Spacer(modifier = Modifier.height(10.dp))
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                HotspotTile("Head & Sleep", "$headSleepCount days", Modifier.weight(1f))
                HotspotTile("Chest, Neck & Face", "$chestFaceCount days", Modifier.weight(1f))
            }
            Spacer(modifier = Modifier.height(10.dp))
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                HotspotTile("Period & Pelvic", "$pelvicCount days", Modifier.weight(1f))
                HotspotTile("Joints & Energy", "$jointCount days", Modifier.weight(1f))
            }
        }

        BentoCard {
            Text("Today's Supportive Habits", style = MaterialTheme.typography.titleMedium)
            Spacer(modifier = Modifier.height(8.dp))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SUPPORTIVE_HABITS.forEach { habit ->
                    val selected = todayEntry.supportiveHabits.contains(habit)
                    FilterChip(
                        selected = selected,
                        onClick = {
                            scope.launch {
                                container.triggerFactorsStore.toggleFactor(userId, today, habit, isHabit = true)
                            }
                        },
                        label = { Text(habit) }
                    )
                }
            }

            Spacer(modifier = Modifier.height(14.dp))
            Text("Today's Potential Triggers", style = MaterialTheme.typography.titleMedium)
            Spacer(modifier = Modifier.height(8.dp))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                COMMON_TRIGGERS.forEach { trigger ->
                    val selected = todayEntry.triggers.contains(trigger)
                    FilterChip(
                        selected = selected,
                        onClick = {
                            scope.launch {
                                container.triggerFactorsStore.toggleFactor(userId, today, trigger, isHabit = false)
                            }
                        },
                        label = { Text(trigger) }
                    )
                }
            }
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                "Logged on ${factorEntries.size} day(s) locally on this device.",
                style = MaterialTheme.typography.labelMedium,
                color = colors.onSurfaceVariant
            )
        }

        // Factor-Symptom Correlation Deltas (mirrors web factorCorrelation.ts)
        val correlations = remember(history, factorEntries) {
            if (history.size < 3) emptyList()
            else {
                val allFactors = SUPPORTIVE_HABITS + COMMON_TRIGGERS
                allFactors.mapNotNull { factor ->
                    val withVals = mutableListOf<Double>()
                    val withoutVals = mutableListOf<Double>()
                    history.forEach { item ->
                        val dayKey = item.date.take(10)
                        val avgInt = item.responses.values.takeIf { it.isNotEmpty() }
                            ?.map { it.intensity.toDouble() }?.average() ?: return@forEach
                        val entry = factorEntries[dayKey]
                        val hasFactor = entry != null &&
                            (entry.supportiveHabits.contains(factor) || entry.triggers.contains(factor))
                        if (hasFactor) withVals.add(avgInt) else withoutVals.add(avgInt)
                    }
                    if (withVals.size >= 2 && withoutVals.isNotEmpty()) {
                        val delta = withVals.average() - withoutVals.average()
                        if (kotlin.math.abs(delta) >= 0.3) Triple(factor, delta, withVals.size) else null
                    } else null
                }
            }
        }

        BentoCard {
            Text("Factor Patterns", style = MaterialTheme.typography.titleLarge)
            Spacer(modifier = Modifier.height(6.dp))
            if (correlations.isEmpty()) {
                Text(
                    "Log daily factors alongside check-ins for at least 3 days to surface symptom correlations.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.onSurfaceVariant
                )
            } else {
                correlations.forEach { (factor, delta, count) ->
                    val direction = if (delta > 0) "+${String.format(java.util.Locale.US, "%.1f", delta)} higher"
                    else "${String.format(java.util.Locale.US, "%.1f", delta)} lower"
                    Text(
                        "• $factor ($count days): $direction average symptom intensity",
                        style = MaterialTheme.typography.bodyMedium
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                }
            }
        }
    }
}

@Composable
private fun HotspotTile(title: String, count: String, modifier: Modifier = Modifier) {
    val colors = MaterialTheme.colorScheme
    BentoCard(
        modifier = modifier,
        containerColor = colors.surfaceVariant.copy(alpha = 0.6f),
        contentPadding = PaddingValues(12.dp)
    ) {
        Text(title, style = MaterialTheme.typography.labelLarge)
        Spacer(modifier = Modifier.height(4.dp))
        Text(count, style = MaterialTheme.typography.titleLarge, color = colors.primary)
    }
}
