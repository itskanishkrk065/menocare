package com.menocare.app.ui.patient

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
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

private val PRIORITY_CHIPS = listOf(
    "hot_flashes_night_sweats" to "Hot flashes",
    "sleep" to "Sleep",
    "mood_wellbeing" to "Mood",
    "anxiety_stress" to "Stress",
    "fatigue_energy" to "Energy",
    "joint_muscle" to "Joints",
    "period_cycle" to "Cycle",
    "intimate_pelvic" to "Pelvic"
)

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
    var preferredNameInput by remember { mutableStateOf("") }
    val selectedPriorities = remember { mutableStateListOf<String>() }
    var goals by remember { mutableStateOf<List<PersonalGoalDto>>(emptyList()) }
    var feedback by remember { mutableStateOf<String?>(null) }
    var isLoading by remember { mutableStateOf(true) }

    // Dialog states for clean native Android Settings UX
    var showLinkDialog by remember { mutableStateOf(false) }
    var showProfileDialog by remember { mutableStateOf(false) }
    var showAddGoalDialog by remember { mutableStateOf(false) }
    var showPaletteDialog by remember { mutableStateOf(false) }
    var showAppearanceDialog by remember { mutableStateOf(false) }
    var showTextScaleDialog by remember { mutableStateOf(false) }

    fun loadAll() {
        isLoading = true
        scope.launch {
            val pDef = async { repository.getPatientProfile() }
            val persDef = async { repository.getPersonalisation() }
            val gDef = async { repository.getPersonalGoals() }
            pDef.await().onSuccess { profile = it }
            persDef.await().onSuccess { pers ->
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
            .padding(MenoCareSpacing.md),
        verticalArrangement = Arrangement.spacedBy(MenoCareSpacing.sm)
    ) {
        SectionHeader(
            title = "My MenoCare",
            subtitle = "Profile, care team access, goals, and display preferences"
        )

        if (feedback != null) {
            BentoCard(containerColor = colors.primaryContainer) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(feedback!!, color = colors.onPrimaryContainer, modifier = Modifier.weight(1f))
                    TextButton(onClick = { feedback = null }) { Text("OK") }
                }
            }
        }

        if (isLoading && profile == null) {
            LoadingStateCard("Loading settings...")
        }

        // 1. Care Team Category
        SettingsCategoryHeader("Care Team")
        BentoCard(contentPadding = PaddingValues(horizontal = MenoCareSpacing.md, vertical = MenoCareSpacing.xs)) {
            val linked = profile?.linkedDoctor
            if (linked != null && !linked.doctorName.isNullOrBlank()) {
                PreferenceRow(
                    title = linked.doctorName,
                    subtitle = linked.clinicName ?: "Linked clinician",
                    icon = Icons.Outlined.MedicalServices,
                    trailing = {
                        TextButton(onClick = {
                            scope.launch {
                                repository.unlinkDoctor()
                                    .onSuccess { feedback = "Doctor access revoked."; loadAll() }
                                    .onFailure { feedback = it.message }
                            }
                        }) { Text("Unlink", color = colors.error) }
                    }
                )
            } else {
                PreferenceRow(
                    title = "Link a Clinician",
                    subtitle = "Enter your doctor's practice code",
                    icon = Icons.Outlined.PersonAdd,
                    onClick = { showLinkDialog = true }
                )
            }
        }

        // 2. Profile & Goals Category
        SettingsCategoryHeader("Profile & Wellness Goals")
        BentoCard(contentPadding = PaddingValues(horizontal = MenoCareSpacing.md, vertical = MenoCareSpacing.xs)) {
            PreferenceRow(
                title = "Display Name & Health Priorities",
                subtitle = (preferredNameInput.ifBlank { "Default name" }) +
                    " • ${selectedPriorities.size}/3 priorities",
                icon = Icons.Outlined.Badge,
                onClick = { showProfileDialog = true }
            )
            HorizontalDivider(color = colors.outline.copy(alpha = 0.4f))
            PreferenceRow(
                title = "Personal Wellness Goals",
                subtitle = if (goals.isEmpty()) "No active goals" else "${goals.size} active goal(s)",
                icon = Icons.Outlined.Flag,
                trailing = {
                    TextButton(onClick = { showAddGoalDialog = true }) { Text("Add") }
                },
                onClick = { showAddGoalDialog = true }
            )
            goals.forEach { g ->
                HorizontalDivider(color = colors.outline.copy(alpha = 0.25f))
                Row(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("• ${g.title}", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                    IconButton(onClick = {
                        scope.launch { repository.deletePersonalGoal(g.id).onSuccess { loadAll() } }
                    }) {
                        Icon(Icons.Outlined.Delete, contentDescription = "Delete goal", modifier = Modifier.size(18.dp))
                    }
                }
            }
        }

        // 3. Appearance & Accessibility Category
        SettingsCategoryHeader("Appearance & Accessibility")
        BentoCard(contentPadding = PaddingValues(horizontal = MenoCareSpacing.md, vertical = MenoCareSpacing.xs)) {
            PreferenceRow(
                title = "Theme Mode",
                subtitle = currentTheme.appearanceMode.label,
                icon = Icons.Outlined.DarkMode,
                onClick = { showAppearanceDialog = true }
            )
            HorizontalDivider(color = colors.outline.copy(alpha = 0.4f))
            PreferenceRow(
                title = "Colour Palette",
                subtitle = currentTheme.palette.label,
                icon = Icons.Outlined.Palette,
                onClick = { showPaletteDialog = true }
            )
            HorizontalDivider(color = colors.outline.copy(alpha = 0.4f))
            PreferenceRow(
                title = "Text Size",
                subtitle = currentTheme.textScale.label,
                icon = Icons.Outlined.FormatSize,
                onClick = { showTextScaleDialog = true }
            )
            HorizontalDivider(color = colors.outline.copy(alpha = 0.4f))
            PreferenceRow(
                title = "Reduced Motion",
                subtitle = "Minimise transitions and animations",
                icon = Icons.Outlined.MotionPhotosOff,
                trailing = {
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
            )
        }

        // 4. Account Category
        SettingsCategoryHeader("Account")
        OutlinedButton(
            onClick = onSignOut,
            modifier = Modifier
                .fillMaxWidth()
                .height(MenoCareSizes.buttonHeight),
            shape = RoundedCornerShape(MenoCareRadii.md),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = colors.error)
        ) {
            Text("Sign Out")
        }
    }

    // --- Dialogs ---
    if (showLinkDialog) {
        var code by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showLinkDialog = false },
            title = { Text("Link Clinician") },
            text = {
                OutlinedTextField(
                    value = code,
                    onValueChange = { code = it },
                    label = { Text("Practice Code") },
                    placeholder = { Text("DR-SHARMA-91A") },
                    shape = RoundedCornerShape(MenoCareRadii.md)
                )
            },
            confirmButton = {
                Button(onClick = {
                    if (code.isBlank()) return@Button
                    scope.launch {
                        repository.linkDoctor(code)
                            .onSuccess {
                                showLinkDialog = false
                                feedback = it.message.ifBlank { "Linked to clinician." }
                                loadAll()
                            }
                            .onFailure { feedback = it.message ?: "Invalid practice code." }
                    }
                }) { Text("Link") }
            },
            dismissButton = { TextButton(onClick = { showLinkDialog = false }) { Text("Cancel") } }
        )
    }

    if (showProfileDialog) {
        AlertDialog(
            onDismissRequest = { showProfileDialog = false },
            title = { Text("Profile & Priorities") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = preferredNameInput,
                        onValueChange = { preferredNameInput = it },
                        label = { Text("Preferred Display Name") },
                        shape = RoundedCornerShape(MenoCareRadii.md)
                    )
                    Text("Select up to 3 priorities:", style = MaterialTheme.typography.labelLarge)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        PRIORITY_CHIPS.forEach { (key, label) ->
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
            },
            confirmButton = {
                Button(onClick = {
                    scope.launch {
                        repository.updatePersonalisation(
                            PersonalisationUpdateRequest(
                                preferredDisplayName = preferredNameInput.trim().takeIf { it.isNotBlank() },
                                healthPriorities = selectedPriorities.toList()
                            )
                        ).onSuccess {
                            showProfileDialog = false
                            feedback = "Profile preferences saved."
                        }
                    }
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { showProfileDialog = false }) { Text("Cancel") } }
        )
    }

    if (showAddGoalDialog) {
        var goalTitle by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showAddGoalDialog = false },
            title = { Text("New Wellness Goal") },
            text = {
                OutlinedTextField(
                    value = goalTitle,
                    onValueChange = { goalTitle = it },
                    label = { Text("Goal (e.g. Sleep 7h+)") },
                    shape = RoundedCornerShape(MenoCareRadii.md)
                )
            },
            confirmButton = {
                Button(onClick = {
                    if (goalTitle.isBlank()) return@Button
                    scope.launch {
                        repository.createPersonalGoal(PersonalGoalCreateRequest(goalTitle.trim()))
                            .onSuccess {
                                showAddGoalDialog = false
                                loadAll()
                            }
                    }
                }) { Text("Add") }
            },
            dismissButton = { TextButton(onClick = { showAddGoalDialog = false }) { Text("Cancel") } }
        )
    }

    if (showAppearanceDialog) {
        SelectionDialog(
            title = "Theme Mode",
            options = AppearanceMode.entries.map { it to it.label },
            selected = currentTheme.appearanceMode,
            onSelect = { mode ->
                showAppearanceDialog = false
                scope.launch {
                    container.themePreferences.update(appearanceMode = mode)
                    repository.updatePersonalisation(PersonalisationUpdateRequest(appearanceMode = mode.key))
                }
            },
            onDismiss = { showAppearanceDialog = false }
        )
    }

    if (showPaletteDialog) {
        SelectionDialog(
            title = "Colour Palette",
            options = AccentPalette.entries.map { it to it.label },
            selected = currentTheme.palette,
            onSelect = { palette ->
                showPaletteDialog = false
                scope.launch {
                    container.themePreferences.update(palette = palette)
                    repository.updatePersonalisation(PersonalisationUpdateRequest(accentPalette = palette.key))
                }
            },
            onDismiss = { showPaletteDialog = false }
        )
    }

    if (showTextScaleDialog) {
        SelectionDialog(
            title = "Text Size",
            options = TextScaleMode.entries.map { it to it.label },
            selected = currentTheme.textScale,
            onSelect = { scale ->
                showTextScaleDialog = false
                scope.launch {
                    container.themePreferences.update(textScale = scale)
                    repository.updatePersonalisation(PersonalisationUpdateRequest(textScale = scale.key))
                }
            },
            onDismiss = { showTextScaleDialog = false }
        )
    }
}

@Composable
private fun <T> SelectionDialog(
    title: String,
    options: List<Pair<T, String>>,
    selected: T,
    onSelect: (T) -> Unit,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column {
                options.forEach { (value, label) ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onSelect(value) }
                            .padding(vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        RadioButton(selected = value == selected, onClick = { onSelect(value) })
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(label, style = MaterialTheme.typography.bodyLarge)
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("Close") } }
    )
}
