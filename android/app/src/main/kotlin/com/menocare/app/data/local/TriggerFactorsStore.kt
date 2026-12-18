package com.menocare.app.data.local

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

private val Context.factorsDataStore: DataStore<Preferences> by preferencesDataStore(name = "menocare_daily_factors")

@Serializable
data class DailyFactorEntry(
    val date: String,
    val supportiveHabits: List<String> = emptyList(),
    val triggers: List<String> = emptyList()
)

class TriggerFactorsStore(private val context: Context) {
    private val json = Json { ignoreUnknownKeys = true }

    private fun keyForUser(userId: String) = stringPreferencesKey("factors_$userId")

    fun observeEntries(userId: String): Flow<Map<String, DailyFactorEntry>> =
        context.factorsDataStore.data.map { prefs ->
            val raw = prefs[keyForUser(userId)] ?: return@map emptyMap()
            runCatching { json.decodeFromString<Map<String, DailyFactorEntry>>(raw) }.getOrDefault(emptyMap())
        }

    suspend fun toggleFactor(userId: String, date: String, factor: String, isHabit: Boolean) {
        context.factorsDataStore.edit { prefs ->
            val key = keyForUser(userId)
            val current = prefs[key]?.let {
                runCatching { json.decodeFromString<Map<String, DailyFactorEntry>>(it) }.getOrDefault(emptyMap())
            }?.toMutableMap() ?: mutableMapOf()

            val existing = current[date] ?: DailyFactorEntry(date = date)
            val updated = if (isHabit) {
                val list = existing.supportiveHabits.toMutableList()
                if (!list.remove(factor)) list.add(factor)
                existing.copy(supportiveHabits = list)
            } else {
                val list = existing.triggers.toMutableList()
                if (!list.remove(factor)) list.add(factor)
                existing.copy(triggers = list)
            }
            current[date] = updated
            prefs[key] = json.encodeToString(current)
        }
    }

    suspend fun clearUser(userId: String) {
        context.factorsDataStore.edit { it.remove(keyForUser(userId)) }
    }
}
