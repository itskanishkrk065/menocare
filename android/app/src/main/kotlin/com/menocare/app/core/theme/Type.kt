package com.menocare.app.core.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.menocare.app.R

val NewsreaderFontFamily = FontFamily(
    Font(R.font.newsreader_regular, FontWeight.Normal),
    Font(R.font.newsreader_regular, FontWeight.Medium),
    Font(R.font.newsreader_regular, FontWeight.SemiBold)
)

val FigtreeFontFamily = FontFamily(
    Font(R.font.figtree_regular, FontWeight.Normal),
    Font(R.font.figtree_regular, FontWeight.Medium),
    Font(R.font.figtree_regular, FontWeight.SemiBold),
    Font(R.font.figtree_regular, FontWeight.Bold)
)

fun buildMenoCareTypography(scaleFactor: Float = 1.0f): Typography {
    fun scaled(base: Float) = (base * scaleFactor).sp
    return Typography(
        displaySmall = TextStyle(
            fontFamily = NewsreaderFontFamily,
            fontWeight = FontWeight.Medium,
            fontSize = scaled(30f),
            lineHeight = scaled(36f)
        ),
        headlineLarge = TextStyle(
            fontFamily = NewsreaderFontFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = scaled(26f),
            lineHeight = scaled(32f)
        ),
        headlineMedium = TextStyle(
            fontFamily = NewsreaderFontFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = scaled(22f),
            lineHeight = scaled(28f)
        ),
        titleLarge = TextStyle(
            fontFamily = NewsreaderFontFamily,
            fontWeight = FontWeight.Medium,
            fontSize = scaled(18f),
            lineHeight = scaled(24f)
        ),
        titleMedium = TextStyle(
            fontFamily = FigtreeFontFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = scaled(16f),
            lineHeight = scaled(22f)
        ),
        bodyLarge = TextStyle(
            fontFamily = FigtreeFontFamily,
            fontWeight = FontWeight.Normal,
            fontSize = scaled(15f),
            lineHeight = scaled(22f)
        ),
        bodyMedium = TextStyle(
            fontFamily = FigtreeFontFamily,
            fontWeight = FontWeight.Normal,
            fontSize = scaled(13.5f),
            lineHeight = scaled(19f)
        ),
        labelLarge = TextStyle(
            fontFamily = FigtreeFontFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = scaled(13.5f),
            lineHeight = scaled(18f)
        ),
        labelMedium = TextStyle(
            fontFamily = FigtreeFontFamily,
            fontWeight = FontWeight.Medium,
            fontSize = scaled(12f),
            lineHeight = scaled(16f)
        ),
        labelSmall = TextStyle(
            fontFamily = FigtreeFontFamily,
            fontWeight = FontWeight.Medium,
            fontSize = scaled(11f),
            lineHeight = scaled(14f)
        )
    )
}

val Typography = buildMenoCareTypography(1.0f)
