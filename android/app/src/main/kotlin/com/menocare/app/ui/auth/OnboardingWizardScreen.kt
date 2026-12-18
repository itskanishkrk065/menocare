package com.menocare.app.ui.auth

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.theme.AccentPalette
import com.menocare.app.core.theme.AppearanceMode
import com.menocare.app.core.theme.TextScaleMode
import com.menocare.app.core.ui.BentoCard
import com.menocare.app.data.model.PersonalisationUpdateRequest
import kotlinx.coroutines.launch

private val PRIORITY_OPTIONS = listOf(
    "hot_flashes_night_sweats" to "Hot flashes & night sweats",
    "sleep" to "Sleep quality",
    "mood_wellbeing" to "Mood & emotional balance",
    "anxiety_stress" to "Anxiety & stress",
    "fatigue_energy" to "Energy & fatigue",
    "joint_muscle" to "Joint & muscle comfort",
    "period_cycle" to "Cycle tracking",
    "intimate_pelvic" to "Pelvic & intimate health"
)

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun OnboardingWizardScreen(
    onFinished: () -> Unit
) {
    val container = MenoCareApplication.instance.container
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme

    var preferredName by remember { mutableStateOf("") }
    val selectedPriorities = remember { mutableStateListOf<String>() }
    var selectedPalette by remember { mutableStateOf(AccentPalette.SAGE) }
    var selectedAppearance by remember { mutableStateOf(AppearanceMode.LIGHT) }
    var selectedTextScale by remember { mutableStateOf(TextScaleMode.STANDARD) }
    var isSaving by remember { mutableStateOf(false) }

    Scaffold(
        containerColor = colors.background,
        topBar = {
            TopAppBar(
                title = { Text("Personalise Your MenoCare") },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = colors.surface)
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            BentoCard {
                Text("What should we call you?", style = MaterialTheme.typography.titleLarge)
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = preferredName,
                    onValueChange = { preferredName = it },
                    label = { Text("Preferred display name (optional)") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp)
                )
            }

            BentoCard {
                Text("Top Health Priorities (up to 3)", style = MaterialTheme.typography.titleLarge)
                Spacer(modifier = Modifier.height(8.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    PRIORITY_OPTIONS.forEach { (key, label) ->
                        val selected = selectedPriorities.contains(key)
                        FilterChip(
                            selected = selected,
                            onClick = {
                                if (selected) selectedPriorities.remove(key)
                                else if (selectedPriorities.size < 3) selectedPriorities.add(key)
                            },
                            label = { Text(label) }
                        )
                    }
                }
            }

            BentoCard {
                Text("Appearance & Palette", style = MaterialTheme.typography.titleLarge)
                Spacer(modifier = Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    AppearanceMode.entries.forEach { mode ->
                        FilterChip(
                            selected = selectedAppearance == mode,
                            onClick = {
                                selectedAppearance = mode
                                scope.launch { container.themePreferences.update(appearanceMode = mode) }
                            },
                            label = { Text(mode.label) }
                        )
                    }
                }
                Spacer(modifier = Modifier.height(8.dp))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    AccentPalette.entries.forEach { palette ->
                        FilterChip(
                            selected = selectedPalette == palette,
                            onClick = {
                                selectedPalette = palette
                                scope.launch { container.themePreferences.update(palette = palette) }
                            },
                            label = { Text(palette.label) }
                        )
                    }
                }
                Spacer(modifier = Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TextScaleMode.entries.forEach { scale ->
                        FilterChip(
                            selected = selectedTextScale == scale,
                            onClick = {
                                selectedTextScale = scale
                                scope.launch { container.themePreferences.update(textScale = scale) }
                            },
                            label = { Text(scale.label) }
                        )
                    }
                }
            }

            Button(
                onClick = {
                    isSaving = true
                    scope.launch {
                        container.themePreferences.update(
                            appearanceMode = selectedAppearance,
                            palette = selectedPalette,
                            textScale = selectedTextScale
                        )
                        container.repository.updatePersonalisation(
                            PersonalisationUpdateRequest(
                                preferredDisplayName = preferredName.trim().takeIf { it.isNotBlank() },
                                healthPriorities = selectedPriorities.toList(),
                                appearanceMode = selectedAppearance.key,
                                accentPalette = selectedPalette.key,
                                textScale = selectedTextScale.key
                            )
                        )
                        isSaving = false
                        onFinished()
                    }
                },
                enabled = !isSaving,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp),
                shape = RoundedCornerShape(14.dp)
            ) {
                Text(if (isSaving) "Saving..." else "Save & Open Dashboard")
            }

            TextButton(
                onClick = onFinished,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Skip for now")
            }
        }
    }
}
