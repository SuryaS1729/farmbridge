package com.surya7314.farmer.nativeapp.ui.quote

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeButton
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTheme
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun QuoteConfirmedView(
  title: String,
  message: String,
  rows: List<Pair<String, String>>,
  onBackToHome: () -> Unit,
  modifier: Modifier = Modifier,
) {
  val colors = FarmbridgeThemeTokens.colors
  val haptic = LocalHapticFeedback.current
  val isPreview = LocalInspectionMode.current

  val badgeScale = remember { Animatable(if (isPreview) 1f else 0f) }
  val ripple = remember { Animatable(if (isPreview) 1f else 0f) }
  val checkProgress = remember { Animatable(if (isPreview) 1f else 0f) }
  val contentAlpha = remember { Animatable(if (isPreview) 1f else 0f) }

  LaunchedEffect(isPreview) {
    if (isPreview) return@LaunchedEffect
    launch {
      badgeScale.animateTo(
        targetValue = 1f,
        animationSpec = spring(
          dampingRatio = Spring.DampingRatioMediumBouncy,
          stiffness = Spring.StiffnessMediumLow,
        ),
      )
    }
    launch {
      delay(160)
      ripple.animateTo(1f, tween(durationMillis = 850, easing = FastOutSlowInEasing))
    }
    launch {
      delay(240)
      checkProgress.animateTo(1f, tween(durationMillis = 420, easing = FastOutSlowInEasing))
      haptic.performHapticFeedback(HapticFeedbackType.LongPress)
    }
    launch {
      delay(380)
      contentAlpha.animateTo(1f, tween(durationMillis = 360))
    }
  }

  Column(
    modifier = modifier
      .fillMaxWidth()
      .padding(vertical = Space.Eight),
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = Arrangement.spacedBy(Space.Six),
  ) {
    Box(
      modifier = Modifier.size(112.dp),
      contentAlignment = Alignment.Center,
    ) {
      Box(
        modifier = Modifier
          .size(112.dp)
          .scale(1f + ripple.value * 0.85f)
          .alpha(0.35f * (1f - ripple.value))
          .background(colors.progress, CircleShape),
      )
      Box(
        modifier = Modifier
          .size(112.dp)
          .scale(badgeScale.value)
          .background(colors.accent, CircleShape),
        contentAlignment = Alignment.Center,
      ) {
        Canvas(modifier = Modifier.size(64.dp)) {
          val p = checkProgress.value
          if (p <= 0f) return@Canvas
          val start = Offset(size.width * 0.24f, size.height * 0.52f)
          val mid = Offset(size.width * 0.42f, size.height * 0.70f)
          val end = Offset(size.width * 0.76f, size.height * 0.32f)

          val firstSegment = (p / 0.42f).coerceIn(0f, 1f)
          val firstEnd = Offset(
            x = start.x + (mid.x - start.x) * firstSegment,
            y = start.y + (mid.y - start.y) * firstSegment,
          )
          drawLine(
            color = colors.accentText,
            start = start,
            end = firstEnd,
            strokeWidth = 7.dp.toPx(),
            cap = StrokeCap.Round,
          )
          if (p > 0.42f) {
            val secondSegment = ((p - 0.42f) / 0.58f).coerceIn(0f, 1f)
            val secondEnd = Offset(
              x = mid.x + (end.x - mid.x) * secondSegment,
              y = mid.y + (end.y - mid.y) * secondSegment,
            )
            drawLine(
              color = colors.accentText,
              start = mid,
              end = secondEnd,
              strokeWidth = 7.dp.toPx(),
              cap = StrokeCap.Round,
            )
          }
        }
      }
    }

    Column(
      modifier = Modifier
        .fillMaxWidth()
        .alpha(contentAlpha.value),
      horizontalAlignment = Alignment.CenterHorizontally,
      verticalArrangement = Arrangement.spacedBy(Space.Two),
    ) {
      Text(
        text = title,
        style = FarmbridgeTextStyles.Display,
        color = colors.text,
        textAlign = TextAlign.Center,
      )
      Text(
        text = message,
        style = FarmbridgeTextStyles.Body,
        color = colors.textSecondary,
        textAlign = TextAlign.Center,
      )
    }

    if (rows.isNotEmpty()) {
      Surface(
        modifier = Modifier
          .fillMaxWidth()
          .alpha(contentAlpha.value),
        shape = RoundedCornerShape(Radius.Card),
        color = colors.backgroundElement,
        border = BorderStroke(Space.Hairline, colors.border),
      ) {
        Column(
          modifier = Modifier.padding(Space.Four),
          verticalArrangement = Arrangement.spacedBy(Space.Two),
        ) {
          rows.forEach { (label, value) ->
            Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.SpaceBetween,
              verticalAlignment = Alignment.Top,
            ) {
              Text(
                text = label,
                style = FarmbridgeTextStyles.BodySmall,
                color = colors.textSecondary,
              )
              Text(
                text = value,
                style = FarmbridgeTextStyles.SmallBold,
                color = colors.text,
                textAlign = TextAlign.End,
              )
            }
          }
        }
      }
    }

    Column(
      modifier = Modifier
        .fillMaxWidth()
        .alpha(contentAlpha.value),
      verticalArrangement = Arrangement.spacedBy(Space.Three),
    ) {
      FarmbridgeButton(
        label = "Back to Home",
        onClick = onBackToHome,
      )
    }
  }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 700)
@Composable
private fun QuoteConfirmedPreview() {
  FarmbridgeTheme(darkTheme = false) {
    Box(
      modifier = Modifier
        .background(FarmbridgeThemeTokens.colors.background)
        .padding(horizontal = Space.Page),
    ) {
      QuoteConfirmedView(
        title = "Quote raised!",
        message = "The buying team will review it today. You can follow it on Home.",
        rows = listOf(
          "Quantity" to "2.5 quintals",
          "Your price" to "₹250 per kg",
          "Estimated value" to "₹62,500",
          "Ready on" to "18-12-2026",
        ),
        onBackToHome = {},
      )
    }
  }
}
