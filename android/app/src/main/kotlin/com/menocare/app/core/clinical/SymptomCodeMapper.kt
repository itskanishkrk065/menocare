package com.menocare.app.core.clinical

/**
 * Maps internal backend symptom, domain, and STRAW stage codes to calm,
 * patient-friendly display names and concise context descriptions.
 *
 * Internal identifiers (e.g. CORE_VM_HF, ROT_MSK_BCK, ADAPT_SL_LAT) must never
 * be displayed directly in patient-facing UI.
 */
object SymptomCodeMapper {

    data class SymptomDisplay(
        val label: String,
        val domainLabel: String,
        val shortExplanation: String
    )

    private val exactCodeMap: Map<String, SymptomDisplay> = mapOf(
        // Core daily questions (7)
        "CORE_VM_HF" to SymptomDisplay(
            label = "Hot Flashes",
            domainLabel = "Temperature & Comfort",
            shortExplanation = "Sudden waves of heat or flushing during the day."
        ),
        "CORE_VM_NS" to SymptomDisplay(
            label = "Night Sweats",
            domainLabel = "Temperature & Comfort",
            shortExplanation = "Overheating or sweating that interrupts rest at night."
        ),
        "CORE_SL_DIS" to SymptomDisplay(
            label = "Sleep Disruption",
            domainLabel = "Sleep & Rest",
            shortExplanation = "Restless, fragmented, or lighter-than-usual sleep."
        ),
        "CORE_PS_MOOD" to SymptomDisplay(
            label = "Mood Shifts",
            domainLabel = "Mood & Emotional Well-Being",
            shortExplanation = "Low mood, tearfulness, or noticeable emotional swings."
        ),
        "CORE_PS_ANX" to SymptomDisplay(
            label = "Anxiety & Tension",
            domainLabel = "Mood & Emotional Well-Being",
            shortExplanation = "Inner restlessness, worry, or feeling on edge."
        ),
        "CORE_PH_FAT" to SymptomDisplay(
            label = "Physical Fatigue",
            domainLabel = "Energy & Body",
            shortExplanation = "Low daytime energy or physical tiredness."
        ),
        "CORE_BL_STAT" to SymptomDisplay(
            label = "Bleeding & Cycle",
            domainLabel = "Cycle",
            shortExplanation = "Daily menstrual flow or spotting status."
        ),

        // Rotating symptom bank (18)
        "ROT_COG_FOG" to SymptomDisplay(
            label = "Brain Fog",
            domainLabel = "Focus & Memory",
            shortExplanation = "Difficulty concentrating or mental tiredness."
        ),
        "ROT_MSK_JNT" to SymptomDisplay(
            label = "Joint Stiffness",
            domainLabel = "Joints & Muscles",
            shortExplanation = "Joint aches, morning stiffness, or muscular soreness."
        ),
        "ROT_URO_DRY" to SymptomDisplay(
            label = "Vaginal Dryness",
            domainLabel = "Pelvic & Intimate Comfort",
            shortExplanation = "Dryness, irritation, or discomfort."
        ),
        "ROT_CAR_PAL" to SymptomDisplay(
            label = "Heart Palpitations",
            domainLabel = "Heart & Circulation",
            shortExplanation = "Brief fluttering, racing, or noticeable heartbeat."
        ),
        "ROT_SKN_DRY" to SymptomDisplay(
            label = "Skin Dryness",
            domainLabel = "Skin & Hair",
            shortExplanation = "Unusual skin dryness, itching, or tingling."
        ),
        "ROT_GAS_BLT" to SymptomDisplay(
            label = "Bloating & Digestion",
            domainLabel = "Digestion",
            shortExplanation = "Abdominal fullness, fluid retention, or digestive discomfort."
        ),
        "ROT_COG_MEM" to SymptomDisplay(
            label = "Memory Slips",
            domainLabel = "Focus & Memory",
            shortExplanation = "Misplacing words or brief short-term forgetfulness."
        ),
        "ROT_URO_URG" to SymptomDisplay(
            label = "Bladder Urgency",
            domainLabel = "Pelvic & Intimate Comfort",
            shortExplanation = "More frequent or urgent bathroom trips."
        ),
        "ROT_SEX_LIB" to SymptomDisplay(
            label = "Intimacy & Desire",
            domainLabel = "Pelvic & Intimate Comfort",
            shortExplanation = "Changes in desire or physical comfort."
        ),
        "ROT_NEU_HA" to SymptomDisplay(
            label = "Headaches",
            domainLabel = "Head & Focus",
            shortExplanation = "Tension headaches or hormonal head pressure."
        ),
        "ROT_PS_IRR" to SymptomDisplay(
            label = "Irritability",
            domainLabel = "Mood & Emotional Well-Being",
            shortExplanation = "Feeling easily overwhelmed or short-tempered."
        ),
        "ROT_SL_EMA" to SymptomDisplay(
            label = "Early Waking",
            domainLabel = "Sleep & Rest",
            shortExplanation = "Waking earlier than planned and struggling to fall back asleep."
        ),
        "ROT_MSK_BCK" to SymptomDisplay(
            label = "Back & Pelvic Ache",
            domainLabel = "Joints & Muscles",
            shortExplanation = "Lower back ache, pelvic heaviness, or muscle tightness."
        ),
        "ROT_THY_CHL" to SymptomDisplay(
            label = "Cold Sensitivity",
            domainLabel = "Temperature & Comfort",
            shortExplanation = "Feeling unusually chilly or sensitive to cold."
        ),
        "ROT_MET_APP" to SymptomDisplay(
            label = "Appetite Shifts",
            domainLabel = "Energy & Body",
            shortExplanation = "Noticeable changes in appetite or cravings."
        ),
        "ROT_VAS_DIZ" to SymptomDisplay(
            label = "Lightheadedness",
            domainLabel = "Heart & Circulation",
            shortExplanation = "Brief dizziness or feeling slightly unsteady."
        ),
        "ROT_URO_PAIN" to SymptomDisplay(
            label = "Pelvic Discomfort",
            domainLabel = "Pelvic & Intimate Comfort",
            shortExplanation = "Localized discomfort during urination or intimacy."
        ),
        "ROT_PS_CONF" to SymptomDisplay(
            label = "Emotional Overwhelm",
            domainLabel = "Mood & Emotional Well-Being",
            shortExplanation = "Feeling stretched thin, self-doubt, or burnout."
        ),

        // Adaptive follow-up rules
        "ADAPT_VM_TRIG" to SymptomDisplay(
            label = "Hot Flash Triggers",
            domainLabel = "Temperature & Comfort",
            shortExplanation = "Possible triggers noted around severe hot flashes."
        ),
        "ADAPT_SL_LAT" to SymptomDisplay(
            label = "Time to Fall Asleep",
            domainLabel = "Sleep & Rest",
            shortExplanation = "How long it took to fall asleep."
        ),
        "ADAPT_BL_FLOW" to SymptomDisplay(
            label = "Heavy Flow Check",
            domainLabel = "Cycle",
            shortExplanation = "Follow-up details on heavy bleeding or clots."
        ),
        "ADAPT_CAR_CHEST" to SymptomDisplay(
            label = "Palpitation Context",
            domainLabel = "Heart & Circulation",
            shortExplanation = "Whether palpitations occurred with chest or breathing symptoms."
        ),
        "ADAPT_URO_TREAT" to SymptomDisplay(
            label = "Vaginal Care Used",
            domainLabel = "Pelvic & Intimate Comfort",
            shortExplanation = "Current moisturizer or local therapy use."
        ),

        // Short / legacy analytics codes (without CORE_/ROT_ prefix)
        "VM_HF" to SymptomDisplay("Hot Flashes", "Temperature & Comfort", "Sudden waves of heat or flushing."),
        "VM_NS" to SymptomDisplay("Night Sweats", "Temperature & Comfort", "Overheating or sweating at night."),
        "SL_DIS" to SymptomDisplay("Sleep Disruption", "Sleep & Rest", "Interrupted or restless sleep."),
        "PS_MOOD" to SymptomDisplay("Mood Shifts", "Mood & Emotional Well-Being", "Mood swings or low mood."),
        "PS_ANX" to SymptomDisplay("Anxiety & Tension", "Mood & Emotional Well-Being", "Feelings of worry or tension."),
        "PH_FAT" to SymptomDisplay("Physical Fatigue", "Energy & Body", "Low daytime energy."),
        "BL_STAT" to SymptomDisplay("Bleeding & Cycle", "Cycle", "Cycle flow or spotting."),
        "COG_FOG" to SymptomDisplay("Brain Fog", "Focus & Memory", "Difficulty focusing or mental fatigue."),
        "MSK_JNT" to SymptomDisplay("Joint Stiffness", "Joints & Muscles", "Joint aches or stiffness.")
    )

    fun displayFor(code: String, fallbackName: String? = null): SymptomDisplay {
        val normalized = code.trim().uppercase()
        exactCodeMap[normalized]?.let { return it }

        val withoutPrefix = normalized
            .removePrefix("CORE_")
            .removePrefix("ROT_")
            .removePrefix("ADAPT_")
        exactCodeMap[withoutPrefix]?.let { return it }

        val cleanFallback = fallbackName
            ?.takeIf { it.isNotBlank() && !it.contains('_') }
            ?.trim()
        val label = cleanFallback ?: humanizeUnknownCode(withoutPrefix)
        return SymptomDisplay(
            label = label,
            domainLabel = "Daily Symptom",
            shortExplanation = "Recorded during your daily check-in."
        )
    }

    fun labelFor(code: String, fallbackName: String? = null): String =
        displayFor(code, fallbackName).label

    fun domainLabel(rawDomain: String): String = when (rawDomain.trim().lowercase()) {
        "vasomotor", "vm" -> "Hot Flashes & Sweats"
        "sleep", "sl" -> "Sleep & Rest"
        "psychological", "mood", "ps" -> "Mood & Calm"
        "neurocognitive", "cognitive", "cog" -> "Focus & Memory"
        "musculoskeletal", "msk", "somatic", "ph" -> "Body & Energy"
        "urogenital", "uro", "sexual_health" -> "Pelvic & Intimate"
        "cardiac", "car" -> "Heart & Circulation"
        "menstrual", "bleeding", "bl" -> "Cycle"
        "all" -> "All Symptoms"
        else -> rawDomain.replace('_', ' ').trim().replaceFirstChar { it.uppercase() }
    }

    fun stageLabel(rawStage: String): String = when (rawStage.trim().lowercase()) {
        "reproductive", "late_reproductive" -> "Regular Cycles"
        "early_perimenopause", "early_transition" -> "Early Transition"
        "late_perimenopause", "late_transition" -> "Late Transition"
        "postmenopause", "early_postmenopause", "late_postmenopause" -> "Post-Menopause"
        "surgical_menopause" -> "Post-Surgical"
        else -> rawStage.replace('_', ' ').trim()
            .split(' ')
            .filter { it.isNotBlank() }
            .joinToString(" ") { word -> word.replaceFirstChar { it.uppercase() } }
            .ifBlank { "Menopause Care" }
    }

    fun severityLabel(score: Int): String = when {
        score <= 0 -> "None"
        score == 1 -> "Mild"
        score == 2 -> "Moderate"
        score == 3 -> "Noticeable"
        else -> "Strong"
    }

    private fun humanizeUnknownCode(code: String): String =
        code.lowercase()
            .split('_')
            .filter { it.isNotBlank() }
            .joinToString(" ") { part -> part.replaceFirstChar { it.uppercase() } }
            .ifBlank { "Symptom" }
}
