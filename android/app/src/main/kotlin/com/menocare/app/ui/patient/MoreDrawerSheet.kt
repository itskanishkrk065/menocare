package com.menocare.app.ui.patient

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.automirrored.outlined.MenuBook
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import com.menocare.app.core.theme.MenoCareSpacing
import com.menocare.app.core.ui.SettingsCategoryHeader
import com.menocare.app.ui.navigation.Screen

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MoreDrawerSheet(
    onDismiss: () -> Unit,
    onNavigate: (String) -> Unit,
    onOpenMrs: () -> Unit,
    onOpenBreathing: () -> Unit,
    onSignOut: () -> Unit
) {
    val colors = MaterialTheme.colorScheme
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = colors.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = MenoCareSpacing.md)
                .padding(bottom = MenoCareSpacing.lg)
        ) {
            Text(
                "More Tools & Care",
                style = MaterialTheme.typography.headlineMedium,
                modifier = Modifier.padding(bottom = MenoCareSpacing.xs)
            )

            SettingsCategoryHeader("Health & Tracking")
            DrawerItem(Icons.Outlined.Insights, "Clinical Insights & Screening") {
                onDismiss(); onNavigate(Screen.PatientInsights.route)
            }
            DrawerItem(Icons.Outlined.AutoStories, "My Health Journey") {
                onDismiss(); onNavigate(Screen.HealthJourney.route)
            }
            DrawerItem(Icons.Outlined.CalendarMonth, "Cycle & Symptom Calendar") {
                onDismiss(); onNavigate(Screen.PatientCalendar.route)
            }
            DrawerItem(Icons.Outlined.AccessibilityNew, "Symptoms & Daily Factors") {
                onDismiss(); onNavigate(Screen.SymptomsAndFactors.route)
            }

            HorizontalDivider(modifier = Modifier.padding(vertical = 6.dp), color = colors.outline.copy(alpha = 0.4f))
            SettingsCategoryHeader("Care Team & Labs")
            DrawerItem(Icons.Outlined.Forum, "Care Companion & Visit Prep") {
                onDismiss(); onNavigate(Screen.CareCompanion.route)
            }
            DrawerItem(Icons.Outlined.VideoCall, "Telehealth Appointments") {
                onDismiss(); onNavigate(Screen.PatientTelehealth.route)
            }
            DrawerItem(Icons.Outlined.ChatBubbleOutline, "Care Team Messaging") {
                onDismiss(); onNavigate(Screen.PatientChat.route)
            }
            DrawerItem(Icons.Outlined.Science, "Lab Reports & OCR") {
                onDismiss(); onNavigate(Screen.PatientLabs.route)
            }

            HorizontalDivider(modifier = Modifier.padding(vertical = 6.dp), color = colors.outline.copy(alpha = 0.4f))
            SettingsCategoryHeader("Reports & Assessments")
            DrawerItem(Icons.Outlined.Description, "Clinical Reports & PDF") {
                onDismiss(); onNavigate(Screen.ClinicalReports.route)
            }
            DrawerItem(Icons.Outlined.Assessment, "Baseline MRS Assessment") {
                onDismiss(); onOpenMrs()
            }
            DrawerItem(Icons.Outlined.Air, "4-7-8 Breathing Relief") {
                onDismiss(); onOpenBreathing()
            }
            DrawerItem(Icons.AutoMirrored.Outlined.MenuBook, "Clinical Science Glossary") {
                onDismiss(); onNavigate(Screen.ClinicalGlossary.route)
            }

            HorizontalDivider(modifier = Modifier.padding(vertical = 6.dp), color = colors.outline.copy(alpha = 0.4f))
            SettingsCategoryHeader("Personal Settings")
            DrawerItem(Icons.Outlined.Settings, "My MenoCare & Settings") {
                onDismiss(); onNavigate(Screen.MyMenoCareSettings.route)
            }
            ListItem(
                headlineContent = { Text("Sign Out", color = colors.error) },
                leadingContent = {
                    Icon(Icons.AutoMirrored.Filled.ExitToApp, contentDescription = null, tint = colors.error)
                },
                modifier = Modifier.clickable {
                    onDismiss()
                    onSignOut()
                }
            )
        }
    }
}

@Composable
private fun DrawerItem(
    icon: ImageVector,
    label: String,
    onClick: () -> Unit
) {
    ListItem(
        headlineContent = { Text(label, style = MaterialTheme.typography.bodyLarge) },
        leadingContent = { Icon(icon, contentDescription = null) },
        modifier = Modifier.clickable(onClick = onClick)
    )
}
