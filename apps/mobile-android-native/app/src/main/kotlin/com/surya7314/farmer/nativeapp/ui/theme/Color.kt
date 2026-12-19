package com.surya7314.farmer.nativeapp.ui.theme

import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

/** Core palette matching apps/mobile/src/constants/theme.ts. */
object FarmbridgePalette {
  val Bone = Color(0xFFF2EFE7)
  val Paper = Color(0xFFFBFAF6)
  val Linen = Color(0xFFF7F5EF)
  val Cream = Color(0xFFF1E9DF)
  val Ink = Color(0xFF15150F)
  val Muted = Color(0xFF5E5D50)
  val Rule = Color(0xFFD9D5C7)

  val Accent = Color(0xFF3E6B3A)
  val AccentSoftLight = Color(0xFFDDE7D4)
  val AccentSoftDark = Color(0xFF2E3B2A)
  val AccentCardLight = Color(0xFFC8D9BC)
  val AccentCardDark = Color(0xFF222D1E)

  val ProgressLight = Color(0xFF4E9A3F)
  val ProgressDark = Color(0xFF7DBE5F)

  val Dark = Color(0xFF1C2119)
  val DarkSubtle = Color(0xFF191B14)
  val OnDark = Color(0x9EFBFAF6) // rgba(251, 250, 246, 0.62)

  val Danger = Color(0xFF9A4237)
  val DangerSoftLight = Color(0xFFFFF0ED)
  val DangerOnDark = Color(0xFFE89A88)
  val DangerSoftDark = Color(0xFF3A2420)

  val Warning = Color(0xFFB85D19)
  val WarningSoftLight = Color(0xFFFDF0E2)
  val WarningOnDark = Color(0xFFF0A45D)
  val WarningSoftDark = Color(0xFF3B2918)

  val WaitingDot = Color(0xFFD99A1E)
  val WaitingTextLight = Color(0xFF8A5A00)
  val WaitingTextDark = Color(0xFFF2C14E)
}

@Immutable
data class FarmbridgeColors(
  val text: Color,
  val textSecondary: Color,
  val background: Color,
  val backgroundElement: Color,
  val backgroundSubtle: Color,
  val backgroundSelected: Color,
  val border: Color,
  val accent: Color,
  val accentText: Color,
  val accentSoft: Color,
  val accentCard: Color,
  val progress: Color,
  val danger: Color,
  val dangerSoft: Color,
  val warning: Color,
  val warningSoft: Color,
  val waitingDot: Color,
  val waitingText: Color,
  val isDark: Boolean,
)

val LightFarmbridgeColors = FarmbridgeColors(
  text = FarmbridgePalette.Ink,
  textSecondary = FarmbridgePalette.Muted,
  background = FarmbridgePalette.Bone,
  backgroundElement = FarmbridgePalette.Paper,
  backgroundSubtle = FarmbridgePalette.Linen,
  backgroundSelected = FarmbridgePalette.Rule,
  border = FarmbridgePalette.Rule,
  accent = FarmbridgePalette.Accent,
  accentText = FarmbridgePalette.Paper,
  accentSoft = FarmbridgePalette.AccentSoftLight,
  accentCard = FarmbridgePalette.AccentCardLight,
  progress = FarmbridgePalette.ProgressLight,
  danger = FarmbridgePalette.Danger,
  dangerSoft = FarmbridgePalette.DangerSoftLight,
  warning = FarmbridgePalette.Warning,
  warningSoft = FarmbridgePalette.WarningSoftLight,
  waitingDot = FarmbridgePalette.WaitingDot,
  waitingText = FarmbridgePalette.WaitingTextLight,
  isDark = false,
)

val DarkFarmbridgeColors = FarmbridgeColors(
  text = FarmbridgePalette.Paper,
  textSecondary = FarmbridgePalette.OnDark,
  background = FarmbridgePalette.Dark,
  backgroundElement = FarmbridgePalette.Ink,
  backgroundSubtle = FarmbridgePalette.DarkSubtle,
  backgroundSelected = FarmbridgePalette.Muted,
  border = FarmbridgePalette.Muted,
  accent = FarmbridgePalette.ProgressDark,
  accentText = FarmbridgePalette.Ink,
  accentSoft = FarmbridgePalette.AccentSoftDark,
  accentCard = FarmbridgePalette.AccentCardDark,
  progress = FarmbridgePalette.ProgressDark,
  danger = FarmbridgePalette.DangerOnDark,
  dangerSoft = FarmbridgePalette.DangerSoftDark,
  warning = FarmbridgePalette.WarningOnDark,
  warningSoft = FarmbridgePalette.WarningSoftDark,
  waitingDot = FarmbridgePalette.WaitingDot,
  waitingText = FarmbridgePalette.WaitingTextDark,
  isDark = true,
)

val LocalFarmbridgeColors = staticCompositionLocalOf { LightFarmbridgeColors }

object Space {
  val Hairline = 1.dp
  val Half = 2.dp
  val One = 4.dp
  val Two = 8.dp
  val Three = 12.dp
  val Four = 16.dp
  val Five = 20.dp
  val Page = 24.dp
  val Six = 24.dp
  val Seven = 32.dp
  val Eight = 40.dp
  val Section = 24.dp
}

object Radius {
  val Chip = 3.dp
  val Control = 10.dp
  val Card = 16.dp
}
