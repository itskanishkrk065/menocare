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
import com.menocare.app.core.theme.*
import com.menocare.app.core.ui.*
import com.menocare.app.data.model.*
import kotlinx.coroutines.async
import kotlinx.coroutines.launch

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MyMenoCareSettingsScreen(
    onSignOut: () -> Unit
) {
    val container = MenoCareApplication.instance.container
    val repository = container.repository
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme
    val currentTheme by container.themePreferences.themeConfig.collectAsState(initial = ThemeUiConfig())

    var profile by remember { mutableStateOf<PatientProfileFull?>(null) }
    var personalisation by remember { mutableStateOf<PersonalisationProfileDto?>(null) }
    var preferredNameInput by remember { mutableStateOf("") }
    val selectedPriorities = remember { mutableStateListOf<String>() }
    var goals by remember { mutableStateOf<List<PersonalGoalDto>>(emptyList()) }
    var practiceCodeInput by remember { mutableStateOf("") }
    var newGoalTitle by remember { mutableStateOf("") }
    var feedback by remember { mutableStateOf<String?>(null) }
    var isLoading by remember { mutableStateOf(true) }

    fun loadAll() {
        isLoading = true
        scope.launch {
            val pDef = async { repository.getPatientProfile() }
            val persDef = async { repository.getPersonalisation() }
            val gDef = async { repository.getPersonalGoals() }
            pDef.await().onSuccess { profile = it }
            persDef.await().onSuccess { pers ->
                personalisation = pers
                preferredNameInput = pers.preferredDisplayName.orEmpty()
                selectedPriorities.clear()
                selectedPriorities.addAll(pers.healthPriorities.take(3))
            }
            gDef.await().onSuccess { goals = it }
            isLoading = false
        }
    }

    LaunchedEffect(Unit) { loadAll() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        SectionHeader(
            title = "My MenoCare & Settings",
            subtitle = "Doctor access, personal goals, and appearance"
        )

        if (feedback != null) {
            BentoCard(containerColor = colors.primaryContainer) {
                Text(feedback!!, color = colors.onPrimaryContainer)
            }
        }

        if (isLoading && profile == null) {
            LoadingStateCard("Loading profile & preferences...")
        }

        // 1. Doctor Linking
        BentoCard {
            Text("Care Team Access", style = MaterialTheme.typography.titleLarge)
            Spacer(modifier = Modifier.height(6.dp))
            val linked = profile?.linkedDoctor
            if (linked != null && !linked.doctorName.isNullOrBlank()) {
                Text("Linked Clinician: ${linked.doctorName}", style = MaterialTheme.typography.titleMedium, color = colors.primary)
                linked.clinicName?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
                Spacer(modifier = Modifier.height(10.dp))
                OutlinedButton(
                    onClick = {
                        scope.launch {
                            repository.unlinkDoctor()
                                .onSuccess {
                                    feedback = "Doctor access revoked."
                                    loadAll()
                                }
                                .onFailure { feedback = it.message }
                        }
                    }
                ) { Text("Unlink Clinician") }
            } else {
                Text("Not currently linked to a clinician.", style = MaterialTheme.typography.bodyMedium)
                Spacer(modifier = Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = practiceCodeInput,
                        onValueChange = { practiceCodeInput = it },
                        label = { Text("Practice Code") },
                        placeholder = { Text("DR-SHARMA-91A") },
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(12.dp)
                    )
                    Button(
                        onClick = {
                            if (practiceCodeInput.isBlank()) return@Button
                            scope.launch {
                                repository.linkDoctor(practiceCodeInput)
                                    .onSuccess {
                                        feedback = it.message.ifBlank { "Linked to clinician." }
                                        practiceCodeInput = ""
                                        loadAll()
                                    }
                                    .onFailure { feedback = it.message ?: "Invalid practice code." }
                            }
                        },
                        modifier = Modifier.align(Alignment.CenterVertically)
                    ) { Text("Link") }
                }
            }
        }

        // 1b. Profile & Health Priorities
        BentoCard {
            Text("Profile & Priorities", style = MaterialTheme.typography.titleLarge)
            Spacer(modifier = Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = preferredNameInput,
                    onValueChange = { preferredNameInput = it },
                    label = { Text("Preferred Display Name") },
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(12.dp)
                )
                Button(
                    onClick = {
                        scope.launch {
                            repository.updatePersonalisation(
                                PersonalisationUpdateRequest(
                                    preferredDisplayName = preferredNameInput.trim().takeIf { it.isNotBlank() },
                                    healthPriorities = selectedPriorities.toList()
                                )
                            ).onSuccess { feedback = "Profile preferences saved." }
                        }
                    },
                    modifier = Modifier.align(Alignment.CenterVertically)
                ) { Text("Save") }
            }
            Spacer(modifier = Modifier.height(10.dp))
            Text("Top Health Priorities (up to 3)", style = MaterialTheme.typography.labelLarge)
            Spacer(modifier = Modifier.height(6.dp))
            val priorityChips = listOf(
                "hot_flashes_night_sweats" to "Hot flashes",
                "sleep" to "Sleep",
                "mood_wellbeing" to "Mood",
                "anxiety_stress" to "Stress",
                "fatigue_energy" to "Energy",
                "joint_muscle" to "Joints",
                "period_cycle" to "Cycle",
                "intimate_pelvic" to "Pelvic"
            )
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                priorityChips.forEach { (key, label) ->
                    val active = selectedPriorities.contains(key)
                    FilterChip(
                        selected = active,
                        onClick = {
                            if (active) selectedPriorities.remove(key)
                            else if (selectedPriorities.size < 3) selectedPriorities.add(key)
                        },
                        label = { Text(label) }
                    )
                }
            }
        }

        // 2. Personal Goals
        BentoCard {
            Text("Personal Wellness Goals", style = MaterialTheme.typography.titleLarge)
            Spacer(modifier = Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = newGoalTitle,
                    onValueChange = { newGoalTitle = it },
                    placeholder = { Text("Add a goal (e.g. Sleep 7h+)") },
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(12.dp)
                )
                Button(
                    onClick = {
                        if (newGoalTitle.isBlank()) return@Button
                        scope.launch {
                            repository.createPersonalGoal(PersonalGoalCreateRequest(newGoalTitle.trim()))
                                .onSuccess {
                                    newGoalTitle = ""
                                    loadAll()
                                }
                        }
                    },
                    modifier = Modifier.align(Alignment.CenterVertically)
                ) { Text("Add") }
            }
            Spacer(modifier = Modifier.height(8.dp))
            goals.forEach { g ->
                Row(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("• ${g.title} (${g.status})", modifier = Modifier.weight(1f))
                    IconButton(onClick = {
                        scope.launch { repository.deletePersonalGoal(g.id).onSuccess { loadAll() } }
                    }) {
                        Icon(Icons.Outlined.Delete, contentDescription = "Delete goal")
                    }
                }
            }
        }

        // 3. Appearance & Accessibility
        BentoCard {
            Text("Appearance & Accessibility", style = MaterialTheme.typography.titleLarge)
            Spacer(modifier = Modifier.height(10.dp))

            Text("Theme Mode", style = MaterialTheme.typography.labelLarge)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                AppearanceMode.entries.forEach { mode ->
                    FilterChip(
                        selected = currentTheme.appearanceMode == mode,
                        onClick = {
                            scope.launch {
                                container.themePreferences.update(appearanceMode = mode)
                                repository.updatePersonalisation(PersonalisationUpdateRequest(appearanceMode = mode.key))
                            }
                        },
                        label = { Text(mode.label) }
                    )
                }
            }

            Spacer(modifier = Modifier.height(10.dp))
            Text("Accent Palette", style = MaterialTheme.typography.labelLarge)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                AccentPalette.entries.forEach { palette ->
                    FilterChip(
                        selected = currentTheme.palette == palette,
                        onClick = {
                            scope.launch {
                                container.themePreferences.update(palette = palette)
                                repository.updatePersonalisation(PersonalisationUpdateRequest(accentPalette = palette.key))
                            }
                        },
                        label = { Text(palette.label) }
                    )
                }
            }

            Spacer(modifier = Modifier.height(10.dp))
            Text("Text Size", style = MaterialTheme.typography.labelLarge)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TextScaleMode.entries.forEach { scale ->
                    FilterChip(
                        selected = currentTheme.textScale == scale,
                        onClick = {
                            scope.launch {
                                container.themePreferences.update(textScale = scale)
                                repository.updatePersonalisation(PersonalisationUpdateRequest(textScale = scale.key))
                            }
                        },
                        label = { Text(scale.label) }
                    )
                }
            }
            Spacer(modifier = Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Reduced Motion", style = MaterialTheme.typography.bodyLarge)
                Switch(
                    checked = currentTheme.reducedMotion,
                    onCheckedChange = { checked ->
                        scope.launch {
                            container.themePreferences.update(reducedMotion = checked)
                            repository.updatePersonalisation(
                                PersonalisationUpdateRequest(motionPreference = if (checked) "reduced" else "standard")
                            )
                        }
                    }
                )
            }
        }

        OutlinedButton(
            onClick = onSignOut,
            modifier = Modifier.fillMaxWidth().height(48.dp),
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = colors.error)
        ) {
            Text("Sign Out")
        }
    }
}
