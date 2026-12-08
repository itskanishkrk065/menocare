package com.menocare.app.ui.auth

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.menocare.app.BuildConfig
import com.menocare.app.MenoCareApplication
import com.menocare.app.R
import com.menocare.app.core.network.ApiClient
import com.menocare.app.core.ui.BentoCard
import com.menocare.app.core.ui.ErrorStateBanner
import kotlinx.coroutines.launch

@Composable
fun LoginScreen(
    onLoginSuccess: (String) -> Unit,
    onNavigateToRegister: () -> Unit = {}
) {
    val repository = MenoCareApplication.instance.container.repository
    val coroutineScope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme

    var selectedRole by remember { mutableStateOf("patient") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }
    var isLoading by remember { mutableStateOf(false) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var serverUrlInput by remember { mutableStateOf(ApiClient.getBaseUrl()) }

    fun performLogin(targetEmail: String, targetPassword: String) {
        if (targetEmail.isBlank() || targetPassword.isBlank()) {
            errorMessage = "Please enter both your email address and password."
            return
        }
        if (BuildConfig.DEBUG && serverUrlInput.isNotBlank() && serverUrlInput != ApiClient.getBaseUrl()) {
            ApiClient.setBaseUrl(serverUrlInput)
        }
        errorMessage = null
        isLoading = true
        coroutineScope.launch {
            repository.login(targetEmail, targetPassword)
                .onSuccess { resp ->
                    isLoading = false
                    onLoginSuccess(resp.role)
                }
                .onFailure { err ->
                    isLoading = false
                    errorMessage = err.message ?: "Unable to sign in. Please verify your credentials."
                }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .verticalScroll(rememberScrollState())
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = 20.dp, vertical = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Spacer(modifier = Modifier.height(12.dp))

        // Brand Icon & Title
        Image(
            painter = painterResource(id = R.drawable.menocare_brand_icon),
            contentDescription = "MenoCare Brand Icon",
            modifier = Modifier
                .size(64.dp)
                .clip(RoundedCornerShape(16.dp))
        )
        Spacer(modifier = Modifier.height(12.dp))
        Text(
            text = "MenoCare",
            style = MaterialTheme.typography.displaySmall,
            color = colors.onBackground
        )
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = "Personalized clinical menopause care",
            style = MaterialTheme.typography.bodyMedium,
            color = colors.onSurfaceVariant
        )

        Spacer(modifier = Modifier.height(24.dp))

        if (errorMessage != null) {
            ErrorStateBanner(message = errorMessage!!)
            Spacer(modifier = Modifier.height(16.dp))
        }

        BentoCard {
            // Role Toggle
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(colors.surfaceVariant, RoundedCornerShape(12.dp))
                    .padding(4.dp)
            ) {
                listOf("patient" to "Patient", "doctor" to "Clinician").forEach { (roleKey, label) ->
                    val selected = selectedRole == roleKey
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (selected) colors.surface else colors.surfaceVariant)
                            .clickable { selectedRole = roleKey }
                            .padding(vertical = 10.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = label,
                            style = MaterialTheme.typography.labelLarge,
                            color = if (selected) colors.primary else colors.onSurfaceVariant
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(18.dp))

            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text("Email address") },
                leadingIcon = { Icon(Icons.Default.Email, contentDescription = null) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            )

            Spacer(modifier = Modifier.height(12.dp))

            OutlinedTextField(
                value = password,
                onValueChange = { password = it },
                label = { Text("Password") },
                leadingIcon = { Icon(Icons.Default.Lock, contentDescription = null) },
                trailingIcon = {
                    IconButton(onClick = { passwordVisible = !passwordVisible }) {
                        Icon(
                            if (passwordVisible) Icons.Default.VisibilityOff else Icons.Default.Visibility,
                            contentDescription = if (passwordVisible) "Hide password" else "Show password"
                        )
                    }
                },
                visualTransformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            )

            Spacer(modifier = Modifier.height(20.dp))

            Button(
                onClick = { performLogin(email, password) },
                enabled = !isLoading,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp),
                shape = RoundedCornerShape(14.dp)
            ) {
                if (isLoading) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(20.dp),
                        color = colors.onPrimary,
                        strokeWidth = 2.dp
                    )
                } else {
                    Text("Sign In", style = MaterialTheme.typography.labelLarge)
                    Spacer(modifier = Modifier.width(8.dp))
                    Icon(Icons.AutoMirrored.Filled.ArrowForward, contentDescription = null, modifier = Modifier.size(18.dp))
                }
            }

            if (selectedRole == "patient") {
                Spacer(modifier = Modifier.height(12.dp))
                OutlinedButton(
                    onClick = onNavigateToRegister,
                    enabled = !isLoading,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Text("Create Patient Account")
                }
            }
        }

        if (BuildConfig.DEBUG) {
            var serverSavedMsg by remember { mutableStateOf<String?>(null) }

            Spacer(modifier = Modifier.height(20.dp))
            BentoCard(containerColor = colors.surfaceVariant) {
                Text(
                    text = "Debug Server Endpoint (USB / Render / Emulator)",
                    style = MaterialTheme.typography.labelLarge,
                    color = colors.onSurfaceVariant
                )
                Spacer(modifier = Modifier.height(6.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    FilterChip(
                        selected = serverUrlInput.contains("menocare-cxwb.onrender.com"),
                        onClick = {
                            val renderUrl = "https://menocare-cxwb.onrender.com/api/v1/"
                            ApiClient.setBaseUrl(renderUrl)
                            serverUrlInput = ApiClient.getBaseUrl()
                            serverSavedMsg = "Using Render Cloud"
                        },
                        label = { Text("Render", fontSize = 11.sp) }
                    )
                    FilterChip(
                        selected = serverUrlInput.contains("127.0.0.1"),
                        onClick = {
                            val usbUrl = "http://127.0.0.1:8000/api/v1/"
                            ApiClient.setBaseUrl(usbUrl)
                            serverUrlInput = ApiClient.getBaseUrl()
                            serverSavedMsg = "Using USB (127.0.0.1:8000)"
                        },
                        label = { Text("USB", fontSize = 11.sp) }
                    )
                    FilterChip(
                        selected = serverUrlInput.contains("10.0.2.2"),
                        onClick = {
                            val emuUrl = "http://10.0.2.2:8000/api/v1/"
                            ApiClient.setBaseUrl(emuUrl)
                            serverUrlInput = ApiClient.getBaseUrl()
                            serverSavedMsg = "Using Emulator"
                        },
                        label = { Text("Emulator", fontSize = 11.sp) }
                    )
                }
                Spacer(modifier = Modifier.height(6.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedTextField(
                        value = serverUrlInput,
                        onValueChange = { serverUrlInput = it },
                        singleLine = true,
                        label = { Text("Render / API URL") },
                        placeholder = { Text("https://your-app.onrender.com") },
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(12.dp)
                    )
                    TextButton(onClick = {
                        if (serverUrlInput.isNotBlank()) {
                            ApiClient.setBaseUrl(serverUrlInput.trim())
                            serverUrlInput = ApiClient.getBaseUrl()
                            serverSavedMsg = "Saved: $serverUrlInput"
                        }
                    }) { Text("Apply") }
                }
                if (serverSavedMsg != null) {
                    Text(
                        serverSavedMsg!!,
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.primary
                    )
                }

                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    text = "Debug Quick Sign-In (Live Backend)",
                    style = MaterialTheme.typography.labelLarge,
                    color = colors.onSurfaceVariant
                )
                Spacer(modifier = Modifier.height(8.dp))
                val demos = if (selectedRole == "patient") {
                    listOf(
                        "Patient 1 (Demo)" to "patient1@menocare.com",
                        "Patient 2 (Demo)" to "patient2@menocare.com"
                    )
                } else {
                    listOf(
                        "Dr. Sharma (Demo)" to "dr.sharma@apollo.com",
                        "Clinician (Demo)" to "doctor@menocare.com"
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    demos.forEach { (label, demoEmail) ->
                        FilledTonalButton(
                            onClick = {
                                email = demoEmail
                                password = "Password123#"
                                performLogin(demoEmail, "Password123#")
                            },
                            enabled = !isLoading,
                            modifier = Modifier.weight(1f),
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 8.dp)
                        ) {
                            Text(label, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }
        }
    }
}
