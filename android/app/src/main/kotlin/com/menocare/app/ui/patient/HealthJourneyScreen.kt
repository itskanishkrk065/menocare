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
import com.menocare.app.data.model.*
import kotlinx.coroutines.async
import kotlinx.coroutines.launch

@Composable
fun HealthJourneyScreen() {
    val repository = MenoCareApplication.instance.container.repository
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme

    var selectedTab by remember { mutableIntStateOf(0) }
    val tabs = listOf("Timeline", "Journal", "Milestones", "Saved", "Reflection")

    var isLoading by remember { mutableStateOf(true) }
    var timeline by remember { mutableStateOf<List<TimelineItemDto>>(emptyList()) }
    var journal by remember { mutableStateOf<List<JournalEntryDto>>(emptyList()) }
    var milestones by remember { mutableStateOf<List<MilestoneDto>>(emptyList()) }
    var saved by remember { mutableStateOf<List<SavedInsightDto>>(emptyList()) }
    var reflection by remember { mutableStateOf<WeeklyReflectionDto?>(null) }

    var showJournalDialog by remember { mutableStateOf(false) }

    fun loadAll() {
        isLoading = true
        scope.launch {
            val tDef = async { repository.getJourneyTimeline() }
            val jDef = async { repository.getJournalEntries() }
            val mDef = async { repository.getMilestones() }
            val sDef = async { repository.getSavedInsights() }
            val rDef = async { repository.getWeeklyReflection() }

            tDef.await().onSuccess { timeline = it.items }
            jDef.await().onSuccess { journal = it }
            mDef.await().onSuccess { milestones = it }
            sDef.await().onSuccess { saved = it }
            rDef.await().onSuccess { reflection = it }
            isLoading = false
        }
    }

    LaunchedEffect(Unit) { loadAll() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
    ) {
        SecondaryScrollableTabRow(
            selectedTabIndex = selectedTab,
            containerColor = colors.surface
        ) {
            tabs.forEachIndexed { idx, label ->
                Tab(
                    selected = selectedTab == idx,
                    onClick = { selectedTab = idx },
                    text = { Text(label) }
                )
            }
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            if (isLoading) {
                LoadingStateCard("Loading your health journey...")
            } else {
                when (selectedTab) {
                    0 -> {
                        SectionHeader(title = "My Health Timeline")
                        if (timeline.isEmpty()) {
                            EmptyStateCard("No timeline events", "Check-ins, labs, and milestones appear here.")
                        } else {
                            timeline.forEach { item ->
                                BentoCard {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Text(item.title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                                        SeverityPill(label = item.date.take(10))
                                    }
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Text(item.summary, style = MaterialTheme.typography.bodyMedium)
                                }
                            }
                        }
                    }
                    1 -> {
                        SectionHeader(
                            title = "Personal Journal",
                            actionLabel = "New Entry",
                            onActionClick = { showJournalDialog = true }
                        )
                        if (journal.isEmpty()) {
                            EmptyStateCard(
                                "Start your journal",
                                "Capture reflections, sleep notes, or questions for yourself.",
                                "Write Entry"
                            ) { showJournalDialog = true }
                        } else {
                            journal.forEach { entry ->
                                BentoCard {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(entry.title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                                        IconButton(onClick = {
                                            scope.launch {
                                                repository.deleteJournalEntry(entry.id).onSuccess { loadAll() }
                                            }
                                        }) {
                                            Icon(Icons.Outlined.Delete, contentDescription = "Delete entry")
                                        }
                                    }
                                    Text(entry.body, style = MaterialTheme.typography.bodyMedium)
                                }
                            }
                        }
                    }
                    2 -> {
                        SectionHeader(title = "Milestones")
                        if (milestones.isEmpty()) {
                            EmptyStateCard("Milestones", "Keep tracking daily to unlock clinical milestones.")
                        } else {
                            milestones.forEach { m ->
                                BentoCard(
                                    containerColor = if (m.achieved) colors.primaryContainer.copy(alpha = 0.45f) else colors.surface
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Text(m.title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                                        SeverityPill(label = if (m.achieved) "Achieved" else "In Progress")
                                    }
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Text(m.description, style = MaterialTheme.typography.bodyMedium)
                                }
                            }
                        }
                    }
                    3 -> {
                        SectionHeader(title = "Saved Insights")
                        if (saved.isEmpty()) {
                            EmptyStateCard("No saved insights", "Bookmark clinical insights to revisit them before appointments.")
                        } else {
                            saved.forEach { item ->
                                BentoCard {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Text(item.title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                                        IconButton(onClick = {
                                            scope.launch { repository.deleteSavedInsight(item.id).onSuccess { loadAll() } }
                                        }) {
                                            Icon(Icons.Outlined.Delete, contentDescription = "Remove bookmark")
                                        }
                                    }
                                    Text(item.summary, style = MaterialTheme.typography.bodyMedium)
                                }
                            }
                        }
                    }
                    4 -> {
                        SectionHeader(title = "Weekly Reflection")
                        val ref = reflection
                        if (ref == null || !ref.hasEnoughData) {
                            EmptyStateCard(
                                "Need at least 3 complete days",
                                "Complete 3 daily check-ins this week to unlock your deterministic reflection."
                            )
                        } else {
                            BentoCard(containerColor = colors.primaryContainer.copy(alpha = 0.45f)) {
                                Text(ref.headline, style = MaterialTheme.typography.titleLarge)
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(ref.summary, style = MaterialTheme.typography.bodyMedium)
                                ref.highlights.forEach { h ->
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Text("• $h", style = MaterialTheme.typography.bodyMedium)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showJournalDialog) {
        var title by remember { mutableStateOf("") }
        var body by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showJournalDialog = false },
            title = { Text("New Journal Entry") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = title,
                        onValueChange = { title = it },
                        label = { Text("Title") },
                        shape = RoundedCornerShape(12.dp)
                    )
                    OutlinedTextField(
                        value = body,
                        onValueChange = { body = it },
                        label = { Text("Reflection") },
                        minLines = 3,
                        shape = RoundedCornerShape(12.dp)
                    )
                }
            },
            confirmButton = {
                Button(onClick = {
                    if (title.isBlank() || body.isBlank()) return@Button
                    scope.launch {
                        repository.createJournalEntry(JournalEntryCreateRequest(title.trim(), body.trim()))
                            .onSuccess {
                                showJournalDialog = false
                                loadAll()
                            }
                    }
                }) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = { showJournalDialog = false }) { Text("Cancel") }
            }
        )
    }
}
