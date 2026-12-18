package com.menocare.app.ui.patient

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.ui.*
import com.menocare.app.data.model.ClinicalReportResponseDto
import kotlinx.coroutines.launch

@Composable
fun ClinicalReportsScreen() {
    val repository = MenoCareApplication.instance.container.repository
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme

    var selectedDays by remember { mutableIntStateOf(30) }
    var isGenerating by remember { mutableStateOf(false) }
    var isDownloading by remember { mutableStateOf(false) }
    var report by remember { mutableStateOf<ClinicalReportResponseDto?>(null) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        SectionHeader(
            title = "Clinical Reports & PDF",
            subtitle = "Generate clinician-ready dossiers and export PDFs securely"
        )

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(7, 30, 60, 90).forEach { d ->
                FilterChip(
                    selected = selectedDays == d,
                    onClick = { selectedDays = d },
                    label = { Text("${d}d") }
                )
            }
        }

        if (errorMessage != null) {
            ErrorStateBanner(message = errorMessage!!)
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Button(
                onClick = {
                    isGenerating = true
                    errorMessage = null
                    scope.launch {
                        repository.generateClinicalReport(selectedDays)
                            .onSuccess {
                                report = it
                                isGenerating = false
                            }
                            .onFailure { err ->
                                isGenerating = false
                                errorMessage = err.message ?: "Unable to generate clinical summary."
                            }
                    }
                },
                enabled = !isGenerating,
                modifier = Modifier.weight(1f).height(48.dp),
                shape = RoundedCornerShape(14.dp)
            ) {
                Text(if (isGenerating) "Generating..." else "Generate Summary")
            }

            OutlinedButton(
                onClick = {
                    isDownloading = true
                    errorMessage = null
                    scope.launch {
                        repository.downloadClinicalReportPdf(context, selectedDays)
                            .onSuccess { file ->
                                isDownloading = false
                                val uri = FileProvider.getUriForFile(
                                    context,
                                    "${context.packageName}.fileprovider",
                                    file
                                )
                                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                    type = "application/pdf"
                                    putExtra(Intent.EXTRA_STREAM, uri)
                                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                }
                                context.startActivity(Intent.createChooser(shareIntent, "Share Clinical PDF"))
                            }
                            .onFailure { err ->
                                isDownloading = false
                                errorMessage = err.message ?: "Unable to download PDF report."
                            }
                    }
                },
                enabled = !isDownloading,
                modifier = Modifier.weight(1f).height(48.dp),
                shape = RoundedCornerShape(14.dp)
            ) {
                Icon(Icons.Default.PictureAsPdf, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text(if (isDownloading) "Exporting..." else "Export PDF")
            }
        }

        report?.let { rep ->
            BentoCard {
                Text("Report Window: ${rep.startDate} to ${rep.endDate}", style = MaterialTheme.typography.titleMedium)
                Spacer(modifier = Modifier.height(8.dp))
                rep.aiSummary.forEach { (key, value) ->
                    Text(
                        key.replace("_", " ").replaceFirstChar { it.uppercase() },
                        style = MaterialTheme.typography.labelLarge,
                        color = colors.primary
                    )
                    Text(value.toString().trim('"'), style = MaterialTheme.typography.bodyMedium)
                    Spacer(modifier = Modifier.height(6.dp))
                }
            }
        } ?: EmptyStateCard(
            title = "Ready to generate",
            description = "Tap Generate Summary to preview your $selectedDays-day clinical dossier, or Export PDF directly."
        )
    }
}
