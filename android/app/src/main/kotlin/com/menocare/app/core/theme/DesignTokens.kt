package com.menocare.app.core.theme

import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

object MenoCareSpacing {
    val xxs: Dp = 4.dp
    val xs: Dp = 8.dp
    val sm: Dp = 12.dp
    val md: Dp = 16.dp
    val lg: Dp = 20.dp
    val xl: Dp = 24.dp
    val xxl: Dp = 32.dp
}

object MenoCareRadii {
    val sm: Dp = 12.dp
    val md: Dp = 14.dp
    val lg: Dp = 20.dp
    val xl: Dp = 24.dp
    val pill: Dp = 999.dp
}

object MenoCareSizes {
    val buttonHeight: Dp = 48.dp
    val minTouchTarget: Dp = 48.dp
    val iconSm: Dp = 18.dp
    val iconMd: Dp = 22.dp
    val iconLg: Dp = 28.dp
    val cardBorder: Dp = 1.dp
}

@Immutable
data class MenoCareSemanticColors(
    val elevatedSurface: Color,
    val subtleSurface: Color,
    val divider: Color,
    val disabledText: Color,
    val success: Color,
    val onSuccess: Color,
    val successContainer: Color,
    val warning: Color,
    val onWarning: Color,
    val warningContainer: Color,
    val info: Color,
    val onInfo: Color,
    val infoContainer: Color,
    val chartPrimary: Color,
    val chartSecondary: Color,
    val chartTertiary: Color,
    val chartQuaternary: Color
)

val LightSemanticColors = MenoCareSemanticColors(
    elevatedSurface = Color(0xFFFFFFFF),
    subtleSurface = Color(0xFFFCF2EA),
    divider = Color(0xFFC4C8BE),
    disabledText = Color(0xFF747870),
    success = Color(0xFF2E6F40),
    onSuccess = Color(0xFFFFFFFF),
    successContainer = Color(0xFFD6E8CC),
    warning = Color(0xFF9A6700),
    onWarning = Color(0xFFFFFFFF),
    warningContainer = Color(0xFFF9ECC9),
    info = Color(0xFF446460),
    onInfo = Color(0xFFFFFFFF),
    infoContainer = Color(0xFFC7EAE4),
    chartPrimary = Color(0xFF53634D),
    chartSecondary = Color(0xFF675876),
    chartTertiary = Color(0xFFD98C7A),
    chartQuaternary = Color(0xFF446460)
)

val DarkSemanticColors = MenoCareSemanticColors(
    elevatedSurface = Color(0xFF231D20),
    subtleSurface = Color(0xFF2A2326),
    divider = Color(0xFF3A3034),
    disabledText = Color(0xFF7D7478),
    success = Color(0xFF76C893),
    onSuccess = Color(0xFF0E2918),
    successContainer = Color(0xFF1E3A2A),
    warning = Color(0xFFE9C46A),
    onWarning = Color(0xFF2E2206),
    warningContainer = Color(0xFF3D3117),
    info = Color(0xFF89C2D9),
    onInfo = Color(0xFF0B2530),
    infoContainer = Color(0xFF1B333D),
    chartPrimary = Color(0xFF56C2AD),
    chartSecondary = Color(0xFFB49ED1),
    chartTertiary = Color(0xFFD9889B),
    chartQuaternary = Color(0xFF6FB8BD)
)

val LocalSemanticColors = staticCompositionLocalOf { LightSemanticColors }
