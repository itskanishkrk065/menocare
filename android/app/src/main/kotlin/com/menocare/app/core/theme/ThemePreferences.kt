package com.menocare.app.core.theme

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.themeDataStore: DataStore<Preferences> by preferencesDataStore(name = "menocare_theme_prefs")

class ThemePreferences(private val context: Context) {
    private val keyAppearance = stringPreferencesKey("appearance_mode")
    private val keyPalette = stringPreferencesKey("accent_palette")
    private val keyTextScale = stringPreferencesKey("text_scale")
    private val keyReducedMotion = booleanPreferencesKey("reduced_motion")

    val themeConfig: Flow<ThemeUiConfig> = context.themeDataStore.data.map { prefs ->
        ThemeUiConfig(
            appearanceMode = AppearanceMode.fromKey(prefs[keyAppearance]),
            palette = AccentPalette.fromKey(prefs[keyPalette]),
            textScale = TextScaleMode.fromKey(prefs[keyTextScale]),
            reducedMotion = prefs[keyReducedMotion] ?: false
        )
    }

    suspend fun update(
        appearanceMode: AppearanceMode? = null,
        palette: AccentPalette? = null,
        textScale: TextScaleMode? = null,
        reducedMotion: Boolean? = null
    ) {
        context.themeDataStore.edit { prefs ->
            appearanceMode?.let { prefs[keyAppearance] = it.key }
            palette?.let { prefs[keyPalette] = it.key }
            textScale?.let { prefs[keyTextScale] = it.key }
            reducedMotion?.let { prefs[keyReducedMotion] = it }
        }
    }

    suspend fun reset() {
        context.themeDataStore.edit { it.clear() }
    }
}
