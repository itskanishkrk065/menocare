package com.menocare.app.core.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

enum class AccentPalette(val key: String, val label: String) {
    SAGE("sage", "Eucalyptus Sage"),
    BLUSH("blush", "Warm Blush"),
    TEAL("teal", "Clinical Teal"),
    LAVENDER("lavender", "Soft Lavender"),
    TERRACOTTA("terracotta", "Terracotta Clay");

    companion object {
        fun fromKey(key: String?): AccentPalette =
            entries.firstOrNull { it.key == key } ?: SAGE
    }
}

enum class AppearanceMode(val key: String, val label: String) {
    SYSTEM("system", "System"),
    LIGHT("light", "Light"),
    DARK("dark", "Dark");

    companion object {
        fun fromKey(key: String?): AppearanceMode =
            entries.firstOrNull { it.key == key } ?: LIGHT
    }
}

enum class TextScaleMode(val key: String, val factor: Float, val label: String) {
    STANDARD("standard", 1.0f, "Standard"),
    LARGE("large", 1.125f, "Large"),
    XLARGE("xlarge", 1.25f, "Extra Large");

    companion object {
        fun fromKey(key: String?): TextScaleMode =
            entries.firstOrNull { it.key == key } ?: STANDARD
    }
}

data class ThemeUiConfig(
    val appearanceMode: AppearanceMode = AppearanceMode.LIGHT,
    val palette: AccentPalette = AccentPalette.SAGE,
    val textScale: TextScaleMode = TextScaleMode.STANDARD,
    val reducedMotion: Boolean = false
)

val LocalThemeConfig = staticCompositionLocalOf { ThemeUiConfig() }

private fun lightSchemeFor(palette: AccentPalette): ColorScheme = when (palette) {
    AccentPalette.SAGE -> lightColorScheme(
        primary = Color(0xFF53634D),
        onPrimary = Color(0xFFFFFFFF),
        primaryContainer = Color(0xFFD6E8CC),
        onPrimaryContainer = Color(0xFF273623),
        secondary = Color(0xFF446460),
        onSecondary = Color(0xFFFFFFFF),
        secondaryContainer = Color(0xFFC7EAE4),
        onSecondaryContainer = Color(0xFF2D4C48),
        tertiary = Color(0xFF675876),
        onTertiary = Color(0xFFFFFFFF),
        tertiaryContainer = Color(0xFFEFDBFF),
        onTertiaryContainer = Color(0xFF392C48),
        background = Color(0xFFFFF8F4),
        onBackground = Color(0xFF1F1B16),
        surface = Color(0xFFFFFFFF),
        onSurface = Color(0xFF1F1B16),
        surfaceVariant = Color(0xFFEBE1D9),
        onSurfaceVariant = Color(0xFF444841),
        surfaceContainerLowest = Color(0xFFFFFFFF),
        surfaceContainerLow = Color(0xFFFCF2EA),
        surfaceContainer = Color(0xFFF6ECE4),
        surfaceContainerHigh = Color(0xFFF1E6DE),
        surfaceContainerHighest = Color(0xFFEBE1D9),
        outline = Color(0xFF747870),
        outlineVariant = Color(0xFFC4C8BE),
        error = Color(0xFFBA1A1A),
        errorContainer = Color(0xFFFFDAD6),
        onError = Color(0xFFFFFFFF),
        onErrorContainer = Color(0xFF93000A)
    )
    AccentPalette.BLUSH -> lightColorScheme(
        primary = Color(0xFF713747),
        onPrimary = Cream,
        primaryContainer = Color(0xFFF8DDD6),
        onPrimaryContainer = Color(0xFF713747),
        secondary = Teal,
        onSecondary = Cream,
        secondaryContainer = TealSoft,
        onSecondaryContainer = TealDark,
        background = Color(0xFFFFF7F5),
        onBackground = Charcoal,
        surface = Color(0xFFFFFBF9),
        onSurface = Charcoal,
        surfaceVariant = Color(0xFFF5E9E6),
        onSurfaceVariant = CharcoalMuted,
        outline = Color(0xFFE8D5D0),
        error = ErrorRed,
        errorContainer = ErrorContainer,
        onError = Cream,
        onErrorContainer = ErrorRed
    )
    AccentPalette.TEAL -> lightColorScheme(
        primary = Color(0xFF326C70),
        onPrimary = Cream,
        primaryContainer = Color(0xFFDAE9F1),
        onPrimaryContainer = Color(0xFF214B4E),
        secondary = SageDark,
        onSecondary = Cream,
        secondaryContainer = SageSoft,
        onSecondaryContainer = SageDark,
        background = Color(0xFFF5F8F5),
        onBackground = Charcoal,
        surface = Color(0xFFFAFCFA),
        onSurface = Charcoal,
        surfaceVariant = Color(0xFFE8F0ED),
        onSurfaceVariant = CharcoalMuted,
        outline = Color(0xFFD4E0DC),
        error = ErrorRed,
        errorContainer = ErrorContainer,
        onError = Cream,
        onErrorContainer = ErrorRed
    )
    AccentPalette.LAVENDER -> lightColorScheme(
        primary = Color(0xFF66517D),
        onPrimary = Cream,
        primaryContainer = Color(0xFFE6DFF2),
        onPrimaryContainer = Color(0xFF4C3A60),
        secondary = Teal,
        onSecondary = Cream,
        secondaryContainer = TealSoft,
        onSecondaryContainer = TealDark,
        background = Color(0xFFFAF7FC),
        onBackground = Charcoal,
        surface = Color(0xFFFDFBFF),
        onSurface = Charcoal,
        surfaceVariant = Color(0xFFEEE8F5),
        onSurfaceVariant = CharcoalMuted,
        outline = Color(0xFFE0D7EB),
        error = ErrorRed,
        errorContainer = ErrorContainer,
        onError = Cream,
        onErrorContainer = ErrorRed
    )
    AccentPalette.TERRACOTTA -> lightColorScheme(
        primary = Color(0xFFA6533F),
        onPrimary = Cream,
        primaryContainer = Color(0xFFFCEFE2),
        onPrimaryContainer = Color(0xFF7D3B2B),
        secondary = SageDark,
        onSecondary = Cream,
        secondaryContainer = SageSoft,
        onSecondaryContainer = SageDark,
        background = Color(0xFFFBF5ED),
        onBackground = Charcoal,
        surface = Color(0xFFFFFAF4),
        onSurface = Charcoal,
        surfaceVariant = Color(0xFFF2E6D8),
        onSurfaceVariant = CharcoalMuted,
        outline = Color(0xFFE5D4C2),
        error = ErrorRed,
        errorContainer = ErrorContainer,
        onError = Cream,
        onErrorContainer = ErrorRed
    )
}

private fun darkSchemeFor(palette: AccentPalette): ColorScheme = when (palette) {
    AccentPalette.SAGE -> darkColorScheme(
        primary = Color(0xFF56C2AD),
        onPrimary = Color(0xFF0A241F),
        primaryContainer = Color(0xFF1E3B34),
        onPrimaryContainer = Color(0xFFCDEEE5),
        secondary = Color(0xFF8AB5AD),
        onSecondary = Color(0xFF102421),
        background = Color(0xFF0E1513),
        onBackground = Color(0xFFF2EDE4),
        surface = Color(0xFF16201D),
        onSurface = Color(0xFFF2EDE4),
        surfaceVariant = Color(0xFF1F2C28),
        onSurfaceVariant = Color(0xFFB8B2A6),
        outline = Color(0xFF2E3D38),
        error = Color(0xFFE57373),
        errorContainer = Color(0xFF3B1E1A),
        onError = Color(0xFF2B0D0B),
        onErrorContainer = Color(0xFFFFDAD6)
    )
    AccentPalette.BLUSH -> darkColorScheme(
        primary = Color(0xFFD9889B),
        onPrimary = Color(0xFF3B121D),
        primaryContainer = Color(0xFF4F212E),
        onPrimaryContainer = Color(0xFFFFD9E2),
        background = Color(0xFF1D1518),
        onBackground = Color(0xFFF5ECEF),
        surface = Color(0xFF261C20),
        onSurface = Color(0xFFF5ECEF),
        surfaceVariant = Color(0xFF32252A),
        onSurfaceVariant = Color(0xFFC7B6BC),
        outline = Color(0xFF47363D),
        error = Color(0xFFE57373),
        errorContainer = Color(0xFF3B1E1A)
    )
    AccentPalette.TEAL -> darkColorScheme(
        primary = Color(0xFF6FB8BD),
        onPrimary = Color(0xFF0E2628),
        primaryContainer = Color(0xFF1C3B3E),
        onPrimaryContainer = Color(0xFFCBECEE),
        background = Color(0xFF141C1D),
        onBackground = Color(0xFFEBF2F2),
        surface = Color(0xFF1B2527),
        onSurface = Color(0xFFEBF2F2),
        surfaceVariant = Color(0xFF253235),
        onSurfaceVariant = Color(0xFFB0C0C2),
        outline = Color(0xFF344447),
        error = Color(0xFFE57373),
        errorContainer = Color(0xFF3B1E1A)
    )
    AccentPalette.LAVENDER -> darkColorScheme(
        primary = Color(0xFFB49ED1),
        onPrimary = Color(0xFF251A36),
        primaryContainer = Color(0xFF382A4D),
        onPrimaryContainer = Color(0xFFEADDFF),
        background = Color(0xFF18151E),
        onBackground = Color(0xFFF1ECF7),
        surface = Color(0xFF211D29),
        onSurface = Color(0xFFF1ECF7),
        surfaceVariant = Color(0xFF2C2736),
        onSurfaceVariant = Color(0xFFBEB5CC),
        outline = Color(0xFF3E374C),
        error = Color(0xFFE57373),
        errorContainer = Color(0xFF3B1E1A)
    )
    AccentPalette.TERRACOTTA -> darkColorScheme(
        primary = Color(0xFFE08F79),
        onPrimary = Color(0xFF3A1810),
        primaryContainer = Color(0xFF52271C),
        onPrimaryContainer = Color(0xFFFFDBD1),
        background = Color(0xFF1C1614),
        onBackground = Color(0xFFF5EDE8),
        surface = Color(0xFF251D1B),
        onSurface = Color(0xFFF5EDE8),
        surfaceVariant = Color(0xFF322724),
        onSurfaceVariant = Color(0xFFC8B8B2),
        outline = Color(0xFF473834),
        error = Color(0xFFE57373),
        errorContainer = Color(0xFF3B1E1A)
    )
}

val MenoCareShapes = Shapes(
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(20.dp),
    extraLarge = RoundedCornerShape(24.dp)
)

@Composable
fun MenoCareTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    themeConfig: ThemeUiConfig = ThemeUiConfig(),
    content: @Composable () -> Unit
) {
    val isDark = when (themeConfig.appearanceMode) {
        AppearanceMode.SYSTEM -> darkTheme
        AppearanceMode.DARK -> true
        AppearanceMode.LIGHT -> false
    }
    val colorScheme = if (isDark) darkSchemeFor(themeConfig.palette) else lightSchemeFor(themeConfig.palette)
    val baseSemantic = if (isDark) DarkSemanticColors else LightSemanticColors
    val semanticColors = baseSemantic.copy(
        elevatedSurface = colorScheme.surface,
        subtleSurface = colorScheme.surfaceVariant,
        divider = colorScheme.outline,
        chartPrimary = colorScheme.primary
    )
    val typography = buildMenoCareTypography(themeConfig.textScale.factor)

    CompositionLocalProvider(
        LocalThemeConfig provides themeConfig,
        LocalSemanticColors provides semanticColors
    ) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = typography,
            shapes = MenoCareShapes,
            content = content
        )
    }
}
