package com.novabill.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val NovaBlue = Color(0xFF2563EB)
val NovaBlueDark = Color(0xFF1D4ED8)
val NovaSky = Color(0xFF60A5FA)
val NovaNavy = Color(0xFF0B1B34)
val NovaSurface = Color(0xFFF8FAFC)
val NovaBorder = Color(0xFFE2E8F0)

private val LightColors = lightColorScheme(
    primary = NovaBlue,
    onPrimary = Color.White,
    secondary = NovaNavy,
    onSecondary = Color.White,
    tertiary = NovaSky,
    background = Color.White,
    onBackground = NovaNavy,
    surface = Color.White,
    onSurface = NovaNavy,
    surfaceVariant = NovaSurface,
    outline = NovaBorder,
)

private val DarkColors = darkColorScheme(
    primary = NovaBlue,
    onPrimary = Color.White,
    secondary = NovaSky,
    onSecondary = NovaNavy,
    background = Color(0xFF071120),
    onBackground = Color(0xFFF1F5F9),
    surface = Color(0xFF0F1E36),
    onSurface = Color(0xFFF1F5F9),
    surfaceVariant = Color(0xFF0B1628),
    outline = Color(0xFF334155),
)

@Composable
fun NovaAuraTheme(
    darkTheme: Boolean = false,
    content: @Composable () -> Unit,
) {
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColors else LightColors,
        content = content,
    )
}
