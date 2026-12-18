package com.menocare.app.ui.patient

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay

private enum class BreathingPhase(val label: String, val durationSec: Int) {
    INHALE("Inhale gently", 4),
    HOLD("Hold softly", 7),
    EXHALE("Exhale slowly", 8)
}

@Composable
fun BreathingReliefDialog(onDismiss: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    var isRunning by remember { mutableStateOf(true) }
    var phase by remember { mutableStateOf(BreathingPhase.INHALE) }
    var secondsLeft by remember { mutableIntStateOf(BreathingPhase.INHALE.durationSec) }
    var cyclesCompleted by remember { mutableIntStateOf(0) }

    LaunchedEffect(isRunning, phase) {
        if (!isRunning) return@LaunchedEffect
        while (secondsLeft > 0 && isRunning) {
            delay(1000L)
            secondsLeft--
        }
        if (isRunning && secondsLeft == 0) {
            val next = when (phase) {
                BreathingPhase.INHALE -> BreathingPhase.HOLD
                BreathingPhase.HOLD -> BreathingPhase.EXHALE
                BreathingPhase.EXHALE -> {
                    cyclesCompleted++
                    BreathingPhase.INHALE
                }
            }
            phase = next
            secondsLeft = next.durationSec
        }
    }

    val targetScale = when (phase) {
        BreathingPhase.INHALE -> 1.15f
        BreathingPhase.HOLD -> 1.15f
        BreathingPhase.EXHALE -> 0.78f
    }
    val animatedScale by animateFloatAsState(
        targetValue = targetScale,
        animationSpec = tween(durationMillis = 900),
        label = "breathScale"
    )

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("4-7-8 Breathing Relief") },
        text = {
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Text(
                    "Guided paced breathing helps calm vasomotor hot flashes and nervous tension.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.onSurfaceVariant
                )

                Box(
                    modifier = Modifier
                        .size(140.dp)
                        .scale(animatedScale)
                        .background(colors.primaryContainer, CircleShape),
                    contentAlignment = Alignment.Center
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            text = "${secondsLeft}s",
                            style = MaterialTheme.typography.headlineLarge,
                            color = colors.onPrimaryContainer
                        )
                        Text(
                            text = phase.label,
                            style = MaterialTheme.typography.labelMedium,
                            color = colors.onPrimaryContainer
                        )
                    }
                }

                Text(
                    "Cycles completed: $cyclesCompleted / 4 recommended",
                    style = MaterialTheme.typography.labelLarge,
                    color = colors.primary
                )
            }
        },
        confirmButton = {
            FilledTonalButton(onClick = { isRunning = !isRunning }) {
                Text(if (isRunning) "Pause" else "Resume")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Close") }
        }
    )
}
