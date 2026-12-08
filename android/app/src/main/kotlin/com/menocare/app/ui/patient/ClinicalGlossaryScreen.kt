package com.menocare.app.ui.patient

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.menocare.app.core.ui.BentoCard
import com.menocare.app.core.ui.SectionHeader

private val GLOSSARY_ENTRIES = listOf(
    "STRAW+10 Staging" to "Stages of Reproductive Aging Workshop +10: standard clinical framework classifying late reproductive, early/late perimenopause, and postmenopause.",
    "Menopause Rating Scale (MRS)" to "Validated 11-item clinical scale (0–44) across Somato-vegetative, Psychological, and Urogenital domains.",
    "Vasomotor Symptoms (VMS)" to "Hot flashes and night sweats caused by thermoregulatory changes in the hypothalamus during fluctuating estrogen.",
    "Genitourinary Syndrome (GSM)" to "Vaginal dryness, discomfort, and urinary symptoms linked to lower estrogen levels.",
    "Postmenopausal Bleeding (PMB)" to "Any vaginal bleeding occurring 12+ months after the final menstrual period; requires prompt clinical evaluation."
)

@Composable
fun ClinicalGlossaryScreen() {
    val colors = MaterialTheme.colorScheme
    var query by remember { mutableStateOf("") }

    val filtered = GLOSSARY_ENTRIES.filter { (term, def) ->
        query.isBlank() || term.contains(query, ignoreCase = true) || def.contains(query, ignoreCase = true)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        SectionHeader(
            title = "Clinical Science & Glossary",
            subtitle = "Evidence-based definitions behind MenoCare metrics"
        )

        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            placeholder = { Text("Search clinical terms...") },
            leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(14.dp)
        )

        filtered.forEach { (term, def) ->
            BentoCard {
                Text(term, style = MaterialTheme.typography.titleMedium, color = colors.primary)
                Spacer(modifier = Modifier.height(4.dp))
                Text(def, style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}
