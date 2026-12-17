package com.menocare.app.ui.auth

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.ui.BentoCard
import com.menocare.app.core.ui.ErrorStateBanner
import com.menocare.app.data.model.RegisterPatientRequest
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

private val STRAW_STAGES = listOf(
    "reproductive_late" to "Late Reproductive",
    "early_perimenopause" to "Early Perimenopause",
    "late_perimenopause" to "Late Perimenopause",
    "early_postmenopause" to "Early Postmenopause",
    "late_postmenopause" to "Late Postmenopause",
    "induced_or_surgical" to "Surgical / Induced"
)

private val PRIOR_CONDITIONS = listOf(
    "History of breast cancer",
    "History of blood clots (DVT / PE)",
    "Unexplained vaginal bleeding",
    "Migraine with aura",
    "Active liver disease",
    "Hypertension",
    "Hypothyroidism / Thyroid disorder",
    "PCOS / PCOD"
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RegisterWizardScreen(
    onBackToLogin: () -> Unit,
    onRegistrationSuccess: () -> Unit
) {
    val repository = MenoCareApplication.instance.container.repository
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme

    var step by remember { mutableIntStateOf(1) }
    var fullName by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var birthYear by remember { mutableStateOf("1978") }
    var practiceCode by remember { mutableStateOf("") }
    var strawStage by remember { mutableStateOf("early_perimenopause") }
    var amenorrheaDays by remember { mutableFloatStateOf(45f) }
    val selectedConditions = remember { mutableStateListOf<String>() }
    var currentMedsText by remember { mutableStateOf("") }
    var isSubmitting by remember { mutableStateOf(false) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    Scaffold(
        containerColor = colors.background,
        topBar = {
            TopAppBar(
                title = { Text("Create Patient Account ($step/4)") },
                navigationIcon = {
                    IconButton(onClick = {
                        if (step > 1) step-- else onBackToLogin()
                    }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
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
            LinearProgressIndicator(
                progress = { step / 4f },
                modifier = Modifier.fillMaxWidth()
            )

            if (errorMessage != null) {
                ErrorStateBanner(message = errorMessage!!)
            }

            BentoCard {
                when (step) {
                    1 -> {
                        Text("Account Details", style = MaterialTheme.typography.titleLarge)
                        Spacer(modifier = Modifier.height(12.dp))
                        OutlinedTextField(
                            value = fullName,
                            onValueChange = { fullName = it },
                            label = { Text("Full Name") },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp)
                        )
                        Spacer(modifier = Modifier.height(10.dp))
                        OutlinedTextField(
                            value = email,
                            onValueChange = { email = it },
                            label = { Text("Email Address") },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp)
                        )
                        Spacer(modifier = Modifier.height(10.dp))
                        OutlinedTextField(
                            value = password,
                            onValueChange = { password = it },
                            label = { Text("Password (min 8 characters)") },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp)
                        )
                    }
                    2 -> {
                        Text("Profile & Care Team Link", style = MaterialTheme.typography.titleLarge)
                        Spacer(modifier = Modifier.height(12.dp))
                        OutlinedTextField(
                            value = birthYear,
                            onValueChange = { birthYear = it.filter { ch -> ch.isDigit() }.take(4) },
                            label = { Text("Birth Year (e.g. 1978)") },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp)
                        )
                        Spacer(modifier = Modifier.height(10.dp))
                        OutlinedTextField(
                            value = practiceCode,
                            onValueChange = { practiceCode = it },
                            label = { Text("Doctor Practice Code (Optional)") },
                            placeholder = { Text("e.g. DR-SHARMA-91A") },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp)
                        )
                    }
                    3 -> {
                        Text("Menopause Stage & Cycle", style = MaterialTheme.typography.titleLarge)
                        Spacer(modifier = Modifier.height(12.dp))
                        STRAW_STAGES.forEach { (key, label) ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { strawStage = key }
                                    .padding(vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                RadioButton(selected = strawStage == key, onClick = { strawStage = key })
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(label, style = MaterialTheme.typography.bodyLarge)
                            }
                        }
                        Spacer(modifier = Modifier.height(12.dp))
                        Text(
                            "Days since last period: ${amenorrheaDays.roundToInt()} days",
                            style = MaterialTheme.typography.titleMedium
                        )
                        Slider(
                            value = amenorrheaDays,
                            onValueChange = { amenorrheaDays = it },
                            valueRange = 0f..400f
                        )
                    }
                    4 -> {
                        Text("Medical Context", style = MaterialTheme.typography.titleLarge)
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            "Select any prior conditions for clinical safety screening:",
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.onSurfaceVariant
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        PRIOR_CONDITIONS.forEach { cond ->
                            val checked = selectedConditions.contains(cond)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        if (checked) selectedConditions.remove(cond) else selectedConditions.add(cond)
                                    }
                                    .padding(vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Checkbox(
                                    checked = checked,
                                    onCheckedChange = {
                                        if (it) selectedConditions.add(cond) else selectedConditions.remove(cond)
                                    }
                                )
                                Text(cond, style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                        Spacer(modifier = Modifier.height(10.dp))
                        OutlinedTextField(
                            value = currentMedsText,
                            onValueChange = { currentMedsText = it },
                            label = { Text("Current medications (comma-separated, optional)") },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp)
                        )
                    }
                }
            }

            Button(
                onClick = {
                    errorMessage = null
                    when (step) {
                        1 -> {
                            if (fullName.isBlank() || email.isBlank() || password.length < 8) {
                                errorMessage = "Enter your name, valid email, and a password of at least 8 characters."
                            } else step = 2
                        }
                        2 -> {
                            val yr = birthYear.toIntOrNull()
                            if (yr == null || yr < 1920 || yr > 2010) {
                                errorMessage = "Enter a valid birth year between 1920 and 2010."
                            } else step = 3
                        }
                        3 -> step = 4
                        4 -> {
                            isSubmitting = true
                            val meds = currentMedsText.split(",").map { it.trim() }.filter { it.isNotBlank() }
                            val req = RegisterPatientRequest(
                                email = email.trim(),
                                password = password,
                                fullName = fullName.trim(),
                                birthYear = birthYear.toIntOrNull() ?: 1978,
                                strawStage = strawStage,
                                amenorrheaDays = amenorrheaDays.roundToInt(),
                                priorConditions = selectedConditions.toList(),
                                currentMedications = meds,
                                doctorPracticeCode = practiceCode.trim().takeIf { it.isNotBlank() }
                            )
                            scope.launch {
                                repository.registerPatient(req)
                                    .onSuccess {
                                        isSubmitting = false
                                        onRegistrationSuccess()
                                    }
                                    .onFailure { err ->
                                        isSubmitting = false
                                        errorMessage = err.message ?: "Registration failed. Please check your details."
                                    }
                            }
                        }
                    }
                },
                enabled = !isSubmitting,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp),
                shape = RoundedCornerShape(14.dp)
            ) {
                if (isSubmitting) {
                    CircularProgressIndicator(modifier = Modifier.size(20.dp), color = colors.onPrimary)
                } else {
                    Text(if (step < 4) "Continue" else "Complete Registration")
                }
            }
        }
    }
}
