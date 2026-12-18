package com.menocare.app.ui.patient

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.menocare.app.MenoCareApplication
import com.menocare.app.core.ui.EmptyStateCard
import com.menocare.app.core.ui.ErrorStateBanner
import com.menocare.app.core.ui.LoadingStateCard
import com.menocare.app.data.model.BackendMessageDto
import kotlinx.coroutines.launch

@Composable
fun PatientChatScreen() {
    val repository = MenoCareApplication.instance.container.repository
    val scope = rememberCoroutineScope()
    val colors = MaterialTheme.colorScheme

    var messages by remember { mutableStateOf<List<BackendMessageDto>>(emptyList()) }
    var draft by remember { mutableStateOf("") }
    var isLoading by remember { mutableStateOf(true) }
    var isSending by remember { mutableStateOf(false) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    fun loadMessages() {
        isLoading = true
        errorMessage = null
        scope.launch {
            repository.getMessages()
                .onSuccess {
                    messages = it
                    isLoading = false
                }
                .onFailure { err ->
                    isLoading = false
                    errorMessage = err.message ?: "Unable to load messages."
                }
        }
    }

    LaunchedEffect(Unit) { loadMessages() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .padding(16.dp)
    ) {
        Text("Care Team Messaging", style = MaterialTheme.typography.headlineMedium)
        Text(
            "Direct asynchronous messages with your linked clinician",
            style = MaterialTheme.typography.bodyMedium,
            color = colors.onSurfaceVariant
        )
        Spacer(modifier = Modifier.height(12.dp))

        if (errorMessage != null) {
            ErrorStateBanner(message = errorMessage!!, onRetry = { loadMessages() })
            Spacer(modifier = Modifier.height(8.dp))
        }

        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            when {
                isLoading -> LoadingStateCard("Loading conversation...")
                messages.isEmpty() -> EmptyStateCard(
                    title = "No messages yet",
                    description = "Send a message to your linked specialist below."
                )
                else -> LazyColumn(
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxSize()
                ) {
                    items(messages, key = { it.id }) { msg ->
                        val isPatient = msg.senderRole == "patient"
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = if (isPatient) Arrangement.End else Arrangement.Start
                        ) {
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = if (isPatient) colors.primary else colors.surface,
                                tonalElevation = 1.dp,
                                modifier = Modifier.widthIn(max = 280.dp)
                            ) {
                                Column(modifier = Modifier.padding(12.dp)) {
                                    Text(
                                        text = msg.messageText,
                                        style = MaterialTheme.typography.bodyLarge,
                                        color = if (isPatient) colors.onPrimary else colors.onSurface
                                    )
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Text(
                                        text = msg.createdAt.take(16).replace("T", " "),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (isPatient) colors.onPrimary.copy(alpha = 0.75f) else colors.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            OutlinedTextField(
                value = draft,
                onValueChange = { draft = it },
                placeholder = { Text("Write a message...") },
                modifier = Modifier.weight(1f),
                shape = RoundedCornerShape(14.dp),
                maxLines = 3
            )
            FilledIconButton(
                onClick = {
                    val text = draft.trim()
                    if (text.isBlank()) return@FilledIconButton
                    isSending = true
                    scope.launch {
                        repository.sendMessage(text)
                            .onSuccess {
                                draft = ""
                                isSending = false
                                loadMessages()
                            }
                            .onFailure { err ->
                                isSending = false
                                errorMessage = err.message ?: "Failed to send message."
                            }
                    }
                },
                enabled = !isSending && draft.isNotBlank()
            ) {
                Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send message")
            }
        }
    }
}
