package com.menocare.app.ui.patient

import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.UploadFile
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.ui.*
import com.menocare.app.data.model.BackendLabReportDto
import com.menocare.app.data.model.VerifyLabAnalyteInput
import com.menocare.app.data.model.VerifyLabReportRequest
import kotlinx.coroutines.launch

@Composable
fun PatientLabsScreen() {
    val repository = MenoCareApplication.instance.container.repository
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme

    var reports by remember { mutableStateOf<List<BackendLabReportDto>>(emptyList()) }
    var isLoading by remember { mutableStateOf(true) }
    var isUploading by remember { mutableStateOf(false) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var selectedFileNameDialog by remember { mutableStateOf<String?>(null) }

    fun loadReports() {
        isLoading = true
        errorMessage = null
        scope.launch {
            repository.getLabReports()
                .onSuccess {
                    reports = it
                    isLoading = false
                }
                .onFailure { err ->
                    isLoading = false
                    errorMessage = err.message ?: "Unable to load lab reports."
                }
        }
    }

    LaunchedEffect(Unit) { loadReports() }

    val filePicker = rememberLauncherForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        isUploading = true
        errorMessage = null
        scope.launch {
            val mime = context.contentResolver.getType(uri) ?: "application/pdf"
            var fileName = "lab_report.pdf"
            context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (cursor.moveToFirst() && nameIdx >= 0) {
                    fileName = cursor.getString(nameIdx) ?: fileName
                }
            }
            val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            if (bytes == null) {
                isUploading = false
                errorMessage = "Unable to read selected file."
                return@launch
            }
            repository.uploadLabReport(bytes, fileName, mime)
                .onSuccess {
                    isUploading = false
                    loadReports()
                }
                .onFailure { err ->
                    isUploading = false
                    errorMessage = err.message ?: "Failed to upload lab report."
                }
        }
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
            title = "Labs & Biomarkers",
            subtitle = "Upload PDF or image lab reports for OCR extraction"
        )

        Button(
            onClick = { filePicker.launch("*/*") },
            enabled = !isUploading,
            modifier = Modifier.fillMaxWidth().height(48.dp),
            shape = RoundedCornerShape(14.dp)
        ) {
            Icon(Icons.Default.UploadFile, contentDescription = null)
            Spacer(modifier = Modifier.width(8.dp))
            Text(if (isUploading) "Extracting Analytes..." else "Upload Lab PDF / Image")
        }

        if (isLoading) {
            LoadingStateCard("Loading lab reports...")
        } else if (errorMessage != null) {
            ErrorStateBanner(message = errorMessage!!, onRetry = { loadReports() })
        }

        if (reports.isEmpty() && !isLoading) {
            EmptyStateCard(
                title = "No lab reports uploaded",
                description = "Upload FSH, Estradiol, TSH, or Ferritin reports to verify biomarkers."
            )
        } else {
            reports.forEach { report ->
                BentoCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                report.fileName.ifBlank { "Lab Report" },
                                style = MaterialTheme.typography.titleMedium,
                                maxLines = 1,
                                overflow = TextOverflow.MiddleEllipsis
                            )
                            if (report.fileName.length > 24) {
                                TextButton(
                                    onClick = { selectedFileNameDialog = report.fileName },
                                    contentPadding = PaddingValues(0.dp)
                                ) {
                                    Text("View full filename", style = MaterialTheme.typography.labelSmall)
                                }
                            }
                            Text(
                                report.reportDate ?: "Pending date",
                                style = MaterialTheme.typography.bodyMedium,
                                color = colors.onSurfaceVariant
                            )
                        }
                        SeverityPill(
                            label = if (report.status == "verified") "Verified" else "Needs Review",
                            containerColor = if (report.status == "verified") colors.primaryContainer else colors.errorContainer,
                            contentColor = if (report.status == "verified") colors.onPrimaryContainer else colors.onErrorContainer
                        )
                    }

                    if (report.analytes.isNotEmpty()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        report.analytes.forEach { analyte ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 4.dp),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(analyte.analyteName, style = MaterialTheme.typography.bodyMedium)
                                Text(
                                    "${analyte.numericValue} ${analyte.unit}",
                                    style = MaterialTheme.typography.labelLarge,
                                    color = if (analyte.flag == "high" || analyte.flag == "low") colors.error else colors.primary
                                )
                            }
                        }
                    }

                    if (report.status != "verified" && report.analytes.isNotEmpty()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        FilledTonalButton(
                            onClick = {
                                scope.launch {
                                    repository.verifyLabReport(
                                        report.id,
                                        VerifyLabReportRequest(
                                            reportDate = report.reportDate,
                                            analytes = report.analytes.map {
                                                VerifyLabAnalyteInput(
                                                    analyteName = it.analyteName,
                                                    numericValue = it.numericValue,
                                                    unit = it.unit,
                                                    referenceRangeLow = it.referenceRangeLow,
                                                    referenceRangeHigh = it.referenceRangeHigh
                                                )
                                            }
                                        )
                                    ).onSuccess { loadReports() }
                                }
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Confirm & Verify Values")
                        }
                    }
                }
            }
        }
    }

    selectedFileNameDialog?.let { fullName ->
        AlertDialog(
            onDismissRequest = { selectedFileNameDialog = null },
            title = { Text("Lab Report File") },
            text = { Text(fullName, style = MaterialTheme.typography.bodyMedium) },
            confirmButton = {
                TextButton(onClick = { selectedFileNameDialog = null }) { Text("Close") }
            }
        )
    }
}
