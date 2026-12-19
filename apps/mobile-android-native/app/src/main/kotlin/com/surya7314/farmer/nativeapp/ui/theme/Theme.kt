package com.surya7314.farmer.nativeapp.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider

private val LightColorScheme = lightColorScheme(
  primary = FarmbridgePalette.Accent,
  onPrimary = FarmbridgePalette.Paper,
  primaryContainer = FarmbridgePalette.AccentSoftLight,
  onPrimaryContainer = FarmbridgePalette.Ink,
  secondary = FarmbridgePalette.Muted,
  onSecondary = FarmbridgePalette.Paper,
  secondaryContainer = FarmbridgePalette.AccentCardLight,
  onSecondaryContainer = FarmbridgePalette.Ink,
  background = FarmbridgePalette.Bone,
  onBackground = FarmbridgePalette.Ink,
  surface = FarmbridgePalette.Paper,
  onSurface = FarmbridgePalette.Ink,
  surfaceVariant = FarmbridgePalette.Linen,
  onSurfaceVariant = FarmbridgePalette.Muted,
  outline = FarmbridgePalette.Rule,
  outlineVariant = FarmbridgePalette.Rule,
  error = FarmbridgePalette.Danger,
  onError = FarmbridgePalette.Paper,
  errorContainer = FarmbridgePalette.DangerSoftLight,
  onErrorContainer = FarmbridgePalette.Danger,
)

private val DarkColorScheme = darkColorScheme(
  primary = FarmbridgePalette.ProgressDark,
  onPrimary = FarmbridgePalette.Ink,
  primaryContainer = FarmbridgePalette.AccentSoftDark,
  onPrimaryContainer = FarmbridgePalette.Paper,
  secondary = FarmbridgePalette.OnDark,
  onSecondary = FarmbridgePalette.Ink,
  secondaryContainer = FarmbridgePalette.AccentCardDark,
  onSecondaryContainer = FarmbridgePalette.Paper,
  background = FarmbridgePalette.Dark,
  onBackground = FarmbridgePalette.Paper,
  surface = FarmbridgePalette.Ink,
  onSurface = FarmbridgePalette.Paper,
  surfaceVariant = FarmbridgePalette.DarkSubtle,
  onSurfaceVariant = FarmbridgePalette.OnDark,
  outline = FarmbridgePalette.Muted,
  outlineVariant = FarmbridgePalette.Muted,
  error = FarmbridgePalette.DangerOnDark,
  onError = FarmbridgePalette.Ink,
  errorContainer = FarmbridgePalette.DangerSoftDark,
  onErrorContainer = FarmbridgePalette.DangerOnDark,
)

object FarmbridgeThemeTokens {
  val colors: FarmbridgeColors
    @Composable get() = LocalFarmbridgeColors.current
}

@Composable
fun FarmbridgeTheme(
  darkTheme: Boolean = isSystemInDarkTheme(),
  content: @Composable () -> Unit,
) {
  val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme
  val farmbridgeColors = if (darkTheme) DarkFarmbridgeColors else LightFarmbridgeColors

  CompositionLocalProvider(LocalFarmbridgeColors provides farmbridgeColors) {
    MaterialTheme(
      colorScheme = colorScheme,
      typography = Typography,
      content = content,
    )
  }
}
