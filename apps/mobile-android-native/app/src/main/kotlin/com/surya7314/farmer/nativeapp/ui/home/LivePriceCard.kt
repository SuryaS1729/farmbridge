package com.surya7314.farmer.nativeapp.ui.home

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.surya7314.farmer.nativeapp.data.DailyCocoaPrice
import com.surya7314.farmer.nativeapp.domain.PriceUnit
import com.surya7314.farmer.nativeapp.domain.formatIndianNumber
import com.surya7314.farmer.nativeapp.domain.priceDecimalCount
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeButton
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeSegmentedToggle
import com.surya7314.farmer.nativeapp.ui.components.SegmentOption
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space
import kotlinx.coroutines.delay

private const val STALE_AFTER_MS = 3 * 60_000L
private const val UPDATED_BADGE_MS = 10_000L

private enum class LiveBadgeState(val label: String) {
  LIVE("LIVE"),
  UPDATED("UPDATED"),
  WAITING("WAITING"),
  OFFLINE("OFFLINE"),
}

private val PRICE_UNIT_OPTIONS = listOf(
  SegmentOption(PriceUnit.KG, "kg"),
  SegmentOption(PriceUnit.QUINTAL, "quintal"),
)

@Composable
fun LivePriceCard(
  price: DailyCocoaPrice?,
  unit: PriceUnit,
  isInitialLoading: Boolean,
  isRefreshing: Boolean,
  error: String?,
  lastUpdatedAtMs: Long,
  priceChangedAtMs: Long?,
  isActive: Boolean,
  onUnitChange: (PriceUnit) -> Unit,
  onRetry: () -> Unit,
  modifier: Modifier = Modifier,
  actions: @Composable ColumnScope.() -> Unit = {},
) {
  val colors = FarmbridgeThemeTokens.colors
  var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }

  LaunchedEffect(isActive) {
    if (!isActive) return@LaunchedEffect
    while (true) {
      nowMs = System.currentTimeMillis()
      delay(5_000L)
    }
  }

  val glowAlpha = remember { Animatable(0f) }
  LaunchedEffect(priceChangedAtMs) {
    if (priceChangedAtMs != null) {
      glowAlpha.animateTo(0.35f, tween(250))
      glowAlpha.animateTo(0f, tween(1400))
    }
  }

  val stale = lastUpdatedAtMs > 0L && (nowMs - lastUpdatedAtMs) > STALE_AFTER_MS && !isRefreshing
  val isOffline = error != null || stale
  val justUpdated = priceChangedAtMs != null && (nowMs - priceChangedAtMs) < UPDATED_BADGE_MS
  val badgeState = when {
    isOffline -> LiveBadgeState.OFFLINE
    justUpdated -> LiveBadgeState.UPDATED
    price != null || isInitialLoading -> LiveBadgeState.LIVE
    else -> LiveBadgeState.WAITING
  }

  val targetPerKg = price?.basePricePerKg?.toFloatOrNull() ?: 0f
  val animatedPerKg by animateFloatAsState(
    targetValue = targetPerKg,
    animationSpec = tween(durationMillis = 650, easing = FastOutSlowInEasing),
    label = "rolling_price",
  )

  val sourceString = if (unit == PriceUnit.KG) price?.basePricePerKg else price?.basePricePerQuintal
  val decimals = priceDecimalCount(sourceString)
  val shownValue = if (unit == PriceUnit.KG) animatedPerKg.toDouble() else animatedPerKg.toDouble() * 100.0
  val formattedPrice = formatIndianNumber(shownValue, minDecimals = decimals, maxDecimals = decimals)

  Surface(
    modifier = modifier.fillMaxWidth(),
    shape = RoundedCornerShape(Radius.Card),
    color = colors.backgroundElement,
    border = BorderStroke(Space.Hairline, colors.border),
  ) {
    Box {
      if (glowAlpha.value > 0f) {
        Box(
          modifier = Modifier
            .matchParentSize()
            .background(colors.accentSoft.copy(alpha = glowAlpha.value)),
        )
      }

      Column(
        modifier = Modifier
          .fillMaxWidth()
          .padding(Space.Five),
        verticalArrangement = Arrangement.spacedBy(Space.Four),
      ) {
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Text(
            text = "TODAY'S COCOA PRICE",
            style = FarmbridgeTextStyles.Label,
            color = colors.textSecondary,
          )
          LiveBadge(
            state = badgeState,
            active = isActive,
          )
        }

        when {
          isInitialLoading -> {
            CircularProgressIndicator(
              modifier = Modifier
                .padding(vertical = Space.Four)
                .size(24.dp),
              strokeWidth = 2.5.dp,
              color = colors.accent,
            )
          }

          price != null -> {
            Column(verticalArrangement = Arrangement.spacedBy(Space.Three)) {
              Text(
                text = buildAnnotatedString {
                  withStyle(
                    SpanStyle(
                      fontSize = FarmbridgeTextStyles.Price.fontSize,
                      fontWeight = FarmbridgeTextStyles.Price.fontWeight,
                      letterSpacing = FarmbridgeTextStyles.Price.letterSpacing,
                      color = colors.text,
                    ),
                  ) {
                    append("₹$formattedPrice")
                  }
                  withStyle(
                    SpanStyle(
                      fontSize = FarmbridgeTextStyles.Figure.fontSize,
                      fontWeight = FarmbridgeTextStyles.Figure.fontWeight,
                      color = colors.textSecondary,
                    ),
                  ) {
                    append("/${unit.displayLabel}")
                  }
                },
                style = FarmbridgeTextStyles.Price,
              )

              FarmbridgeSegmentedToggle(
                options = PRICE_UNIT_OPTIONS,
                selectedValue = unit,
                onSelect = onUnitChange,
              )
            }
          }

          error != null -> {
            Text(
              text = error,
              style = FarmbridgeTextStyles.Body,
              color = colors.textSecondary,
            )
          }

          else -> {
            Text(
              text = "Not out yet",
              style = FarmbridgeTextStyles.Figure,
              color = colors.textSecondary,
            )
          }
        }

        if (error != null) {
          FarmbridgeButton(
            label = "Try again",
            outline = true,
            loading = isRefreshing,
            onClick = onRetry,
          )
        }

        actions()
      }
    }
  }
}

@Composable
private fun LiveBadge(
  state: LiveBadgeState,
  active: Boolean,
) {
  val colors = FarmbridgeThemeTokens.colors
  val shouldPulse = active && state != LiveBadgeState.OFFLINE
  val dotColor: Color
  val textColor: Color
  when (state) {
    LiveBadgeState.LIVE, LiveBadgeState.UPDATED -> {
      dotColor = colors.progress
      textColor = if (colors.isDark) colors.progress else colors.accent
    }
    LiveBadgeState.WAITING -> {
      dotColor = colors.waitingDot
      textColor = colors.waitingText
    }
    LiveBadgeState.OFFLINE -> {
      dotColor = colors.textSecondary
      textColor = colors.textSecondary
    }
  }

  val pulseProgress: Float = if (shouldPulse) {
    val transition = rememberInfiniteTransition(label = "live_pulse")
    val animated by transition.animateFloat(
      initialValue = 0f,
      targetValue = 1f,
      animationSpec = infiniteRepeatable(
        animation = tween(durationMillis = 1400, easing = LinearOutSlowInEasing),
        repeatMode = RepeatMode.Restart,
      ),
      label = "pulse_ring",
    )
    animated
  } else {
    0f
  }

  Row(
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(6.dp),
  ) {
    Box(
      modifier = Modifier.size(10.dp),
      contentAlignment = Alignment.Center,
    ) {
      if (shouldPulse) {
        Box(
          modifier = Modifier
            .size(8.dp)
            .scale(1f + pulseProgress * 1.5f)
            .alpha(0.55f * (1f - pulseProgress))
            .background(dotColor, CircleShape),
        )
      }
      Box(
        modifier = Modifier
          .size(8.dp)
          .background(dotColor, CircleShape),
      )
    }
    Text(
      text = state.label,
      style = FarmbridgeTextStyles.Label.copy(fontWeight = FontWeight.Bold),
      color = textColor,
    )
  }
}
