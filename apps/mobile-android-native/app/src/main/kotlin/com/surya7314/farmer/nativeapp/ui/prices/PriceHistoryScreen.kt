package com.surya7314.farmer.nativeapp.ui.prices

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiClient
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiException
import com.surya7314.farmer.nativeapp.data.PriceHistoryPoint
import com.surya7314.farmer.nativeapp.domain.PriceUnit
import com.surya7314.farmer.nativeapp.domain.formatDateForIndia
import com.surya7314.farmer.nativeapp.domain.formatIndianNumber
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeButton
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeCard
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeSegmentedToggle
import com.surya7314.farmer.nativeapp.ui.components.SegmentOption
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeMotion
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTheme
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space
import java.time.LocalDate
import kotlin.math.abs
import kotlinx.coroutines.launch

enum class PriceRange(val apiValue: String, val label: String, val phrase: String) {
  WEEK("week", "Week", "this week"),
  MONTH("month", "Month", "this month"),
  YEAR("year", "Year", "this year"),
}

private val RANGE_OPTIONS = listOf(
  SegmentOption(PriceRange.WEEK, "Week"),
  SegmentOption(PriceRange.MONTH, "Month"),
  SegmentOption(PriceRange.YEAR, "Year"),
)

@Composable
fun PriceHistoryRoute(
  apiClient: FarmbridgeApiClient,
  initialUnit: PriceUnit,
  onBack: () -> Unit,
  onSessionExpired: () -> Unit,
) {
  var unit by remember { mutableStateOf(initialUnit) }
  var range by remember { mutableStateOf(PriceRange.MONTH) }
  var pointsByRange by remember { mutableStateOf<Map<PriceRange, List<PriceHistoryPoint>>>(emptyMap()) }
  var loading by remember { mutableStateOf(true) }
  var refreshing by remember { mutableStateOf(false) }
  var error by remember { mutableStateOf<String?>(null) }
  val scope = rememberCoroutineScope()

  suspend fun fetchRange(target: PriceRange, isRefresh: Boolean) {
    if (isRefresh) refreshing = true else if (target !in pointsByRange) loading = true
    error = null
    try {
      val response = apiClient.getPriceHistory(target.apiValue)
      pointsByRange = pointsByRange + (target to response.points)
    } catch (e: FarmbridgeApiException) {
      if (e.isUnauthorized) {
        apiClient.clearLocalSession()
        onSessionExpired()
      } else {
        error = e.message
      }
    } finally {
      loading = false
      refreshing = false
    }
  }

  LaunchedEffect(range) {
    fetchRange(range, isRefresh = false)
  }

  PriceHistoryScreen(
    unit = unit,
    range = range,
    points = pointsByRange[range].orEmpty(),
    isLoading = loading && range !in pointsByRange,
    isRefreshing = refreshing,
    error = error,
    onBack = onBack,
    onToggleUnit = { unit = if (unit == PriceUnit.KG) PriceUnit.QUINTAL else PriceUnit.KG },
    onSelectRange = { range = it },
    onRefresh = { scope.launch { fetchRange(range, isRefresh = true) } },
  )
}

private data class ChartPoint(
  val epochDay: Long,
  val price: Double,
  val isoDate: String,
)

private fun formatChartPrice(value: Double, unit: PriceUnit): String {
  return if (unit == PriceUnit.KG) {
    "₹${formatIndianNumber(value, minDecimals = 2, maxDecimals = 2)}"
  } else {
    "₹${formatIndianNumber(value, minDecimals = 0, maxDecimals = 0)}"
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PriceHistoryScreen(
  unit: PriceUnit,
  range: PriceRange,
  points: List<PriceHistoryPoint>,
  isLoading: Boolean,
  isRefreshing: Boolean,
  error: String?,
  onBack: () -> Unit,
  onToggleUnit: () -> Unit,
  onSelectRange: (PriceRange) -> Unit,
  onRefresh: () -> Unit,
  modifier: Modifier = Modifier,
) {
  val colors = FarmbridgeThemeTokens.colors
  val haptic = LocalHapticFeedback.current
  val multiplier = if (unit == PriceUnit.QUINTAL) 100.0 else 1.0

  val chartPoints = remember(points, multiplier) {
    points.mapNotNull { pt ->
      val p = pt.basePricePerKg.toDoubleOrNull() ?: return@mapNotNull null
      val day = runCatching { LocalDate.parse(pt.businessDate).toEpochDay() }.getOrNull() ?: return@mapNotNull null
      ChartPoint(epochDay = day, price = p * multiplier, isoDate = pt.businessDate)
    }
  }

  var scrubbedIndex by remember(range, chartPoints.size) { mutableStateOf<Int?>(null) }
  val shownPoint = scrubbedIndex?.let { chartPoints.getOrNull(it) } ?: chartPoints.lastOrNull()
  val high = remember(chartPoints) { chartPoints.maxOfOrNull { it.price } }
  val low = remember(chartPoints) { chartPoints.minOfOrNull { it.price } }
  val deltaAmount = remember(chartPoints) {
    if (chartPoints.size < 2 || chartPoints.first().price <= 0.0) null
    else chartPoints.last().price - chartPoints.first().price
  }
  val deltaPercent = remember(chartPoints, deltaAmount) {
    if (deltaAmount == null) null else (deltaAmount / chartPoints.first().price) * 100.0
  }
  val flatThreshold = if (unit == PriceUnit.KG) 0.005 else 0.5
  val isFlat = deltaAmount == null || abs(deltaAmount) < flatThreshold
  val deltaColor = when {
    isFlat -> colors.textSecondary
    deltaAmount > 0.0 -> colors.accent
    else -> colors.danger
  }

  PullToRefreshBox(
    isRefreshing = isRefreshing,
    onRefresh = onRefresh,
    modifier = modifier
      .fillMaxSize()
      .background(colors.background),
  ) {
    Column(
      modifier = Modifier
        .fillMaxSize()
        .verticalScroll(rememberScrollState(), enabled = scrubbedIndex == null)
        .statusBarsPadding()
        .navigationBarsPadding()
        .padding(horizontal = Space.Page, vertical = Space.Four),
      verticalArrangement = Arrangement.spacedBy(Space.Five),
    ) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        IconButton(onClick = onBack, modifier = Modifier.size(36.dp)) {
          Icon(
            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
            contentDescription = "Go back",
            tint = colors.text,
          )
        }
        Surface(
          shape = RoundedCornerShape(999.dp),
          color = colors.accentSoft,
          modifier = Modifier.clickable(onClick = onToggleUnit),
        ) {
          Text(
            text = "PER ${unit.displayLabel.uppercase()} ⇄",
            style = FarmbridgeTextStyles.Label.copy(fontWeight = FontWeight.Bold),
            color = colors.accent,
            modifier = Modifier.padding(horizontal = Space.Three, vertical = 6.dp),
          )
        }
      }

      Text(
        text = "Cocoa price history",
        style = FarmbridgeTextStyles.Display,
        color = colors.text,
      )

      FarmbridgeSegmentedToggle(
        options = RANGE_OPTIONS,
        selectedValue = range,
        onSelect = onSelectRange,
      )

      FarmbridgeCard(contentPadding = Space.Four, verticalSpacing = Space.Four) {
        when {
          isLoading -> {
            Box(
              modifier = Modifier
                .fillMaxWidth()
                .height(220.dp),
              contentAlignment = Alignment.Center,
            ) {
              CircularProgressIndicator(color = colors.accent)
            }
          }

          error != null && chartPoints.isEmpty() -> {
            Column(verticalArrangement = Arrangement.spacedBy(Space.Three)) {
              Text(error, style = FarmbridgeTextStyles.Body, color = colors.textSecondary)
              FarmbridgeButton(label = "Try again", outline = true, loading = isRefreshing, onClick = onRefresh)
            }
          }

          chartPoints.size == 1 -> {
            val only = chartPoints.first()
            Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
              Text(formatDateForIndia(only.isoDate), style = FarmbridgeTextStyles.Label, color = colors.textSecondary)
              PriceValueLine(formatChartPrice(only.price, unit), unit)
              Text(
                "Only one price has been published ${range.phrase} so far. A chart appears once two days are published.",
                style = FarmbridgeTextStyles.BodySmall,
                color = colors.textSecondary,
              )
            }
          }

          chartPoints.size < 2 -> {
            Box(
              modifier = Modifier
                .fillMaxWidth()
                .height(220.dp),
              contentAlignment = Alignment.Center,
            ) {
              Text(
                text = "Not enough prices yet to show a chart for ${range.phrase}.",
                style = FarmbridgeTextStyles.Body,
                color = colors.textSecondary,
                textAlign = TextAlign.Center,
              )
            }
          }

          else -> {
            Column(verticalArrangement = Arrangement.spacedBy(Space.One)) {
              Text(
                text = if (scrubbedIndex != null && shownPoint != null) {
                  formatDateForIndia(shownPoint.isoDate)
                } else {
                  "LATEST PRICE"
                },
                style = FarmbridgeTextStyles.Label,
                color = colors.textSecondary,
              )
              if (shownPoint != null) {
                PriceValueLine(formatChartPrice(shownPoint.price, unit), unit)
              }
              if (scrubbedIndex != null) {
                Text(
                  text = "Slide to compare other days",
                  style = FarmbridgeTextStyles.BodySmall,
                  color = colors.textSecondary,
                )
              } else if (deltaAmount != null && deltaPercent != null) {
                val deltaText = if (isFlat) {
                  "No change ${range.phrase}"
                } else {
                  val arrow = if (deltaAmount > 0.0) "▲" else "▼"
                  val pct = String.format(java.util.Locale.ENGLISH, "%.1f", abs(deltaPercent))
                  "$arrow ${formatChartPrice(abs(deltaAmount), unit)} ($pct%) ${range.phrase}"
                }
                Text(text = deltaText, style = FarmbridgeTextStyles.SmallBold, color = deltaColor)
              }
            }

            NativePriceAreaChart(
              points = chartPoints,
              scrubbedIndex = scrubbedIndex,
              onScrubIndexChange = { next ->
                if (next != null && next != scrubbedIndex) {
                  haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                }
                scrubbedIndex = next
              },
              modifier = Modifier
                .fillMaxWidth()
                .height(220.dp),
            )

            Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.SpaceBetween,
            ) {
              Text(
                text = formatDateForIndia(chartPoints.first().isoDate),
                style = FarmbridgeTextStyles.BodySmall,
                color = colors.textSecondary,
              )
              Text(
                text = formatDateForIndia(chartPoints.last().isoDate),
                style = FarmbridgeTextStyles.BodySmall,
                color = colors.textSecondary,
              )
            }
          }
        }
      }

      if (chartPoints.size >= 2 && high != null && low != null) {
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.spacedBy(Space.Three),
        ) {
          StatTile("HIGHEST", formatChartPrice(high, unit), Modifier.weight(1f))
          StatTile("LOWEST", formatChartPrice(low, unit), Modifier.weight(1f))
        }
      }

      Text(
        text = "Touch and slide across the chart to inspect the price on any day. Days with no published price are skipped.",
        style = FarmbridgeTextStyles.BodySmall,
        color = colors.textSecondary,
      )
    }
  }
}

@Composable
private fun PriceValueLine(formattedPrice: String, unit: PriceUnit) {
  val colors = FarmbridgeThemeTokens.colors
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
        append(formattedPrice)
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
}

@Composable
private fun NativePriceAreaChart(
  points: List<ChartPoint>,
  scrubbedIndex: Int?,
  onScrubIndexChange: (Int?) -> Unit,
  modifier: Modifier = Modifier,
) {
  val colors = FarmbridgeThemeTokens.colors
  val isPreview = LocalInspectionMode.current
  val reveal = remember(points) { Animatable(if (isPreview) 1f else 0f) }

  LaunchedEffect(points, isPreview) {
    if (isPreview) return@LaunchedEffect
    reveal.snapTo(0f)
    reveal.animateTo(1f, tween(durationMillis = 520, easing = FarmbridgeMotion.EmphasizedDecelerate))
  }

  val minDay = points.first().epochDay
  val maxDay = points.last().epochDay
  val daySpan = (maxDay - minDay).coerceAtLeast(1L).toFloat()

  val rawMinPrice = points.minOf { it.price }
  val rawMaxPrice = points.maxOf { it.price }
  val priceSpan = (rawMaxPrice - rawMinPrice).let { if (it < 0.01) 1.0 else it }

  fun xFor(index: Int, width: Float, padX: Float): Float {
    val usableW = (width - padX * 2f).coerceAtLeast(1f)
    val frac = if (maxDay == minDay) {
      index.toFloat() / (points.size - 1).coerceAtLeast(1).toFloat()
    } else {
      (points[index].epochDay - minDay).toFloat() / daySpan
    }
    return padX + frac * usableW
  }

  fun yFor(price: Double, height: Float, padY: Float): Float {
    val usableH = (height - padY * 2f).coerceAtLeast(1f)
    val norm = ((price - rawMinPrice) / priceSpan).toFloat().coerceIn(0f, 1f)
    return height - padY - norm * usableH
  }

  fun nearestIndex(touchX: Float, width: Float, padX: Float): Int {
    var bestIdx = 0
    var bestDist = Float.MAX_VALUE
    for (i in points.indices) {
      val d = abs(xFor(i, width, padX) - touchX)
      if (d < bestDist) {
        bestDist = d
        bestIdx = i
      }
    }
    return bestIdx
  }

  Canvas(
    modifier = modifier
      .pointerInput(points) {
        detectHorizontalDragGestures(
          onDragStart = { offset ->
            onScrubIndexChange(nearestIndex(offset.x, size.width.toFloat(), 10.dp.toPx()))
          },
          onHorizontalDrag = { change, _ ->
            change.consume()
            onScrubIndexChange(nearestIndex(change.position.x, size.width.toFloat(), 10.dp.toPx()))
          },
          onDragEnd = { onScrubIndexChange(null) },
          onDragCancel = { onScrubIndexChange(null) },
        )
      }
      .pointerInput(points) {
        detectTapGestures(
          onPress = { offset ->
            onScrubIndexChange(nearestIndex(offset.x, size.width.toFloat(), 10.dp.toPx()))
            tryAwaitRelease()
            onScrubIndexChange(null)
          },
        )
      },
  ) {
    val padX = 10.dp.toPx()
    val padY = 18.dp.toPx()
    val coords = points.indices.map { i ->
      Offset(xFor(i, size.width, padX), yFor(points[i].price, size.height, padY))
    }

    // Subtle horizontal reference gridlines
    val gridColor = colors.border.copy(alpha = 0.45f)
    for (step in 0..2) {
      val y = padY + (size.height - padY * 2f) * (step / 2f)
      drawLine(
        color = gridColor,
        start = Offset(padX, y),
        end = Offset(size.width - padX, y),
        strokeWidth = 1.dp.toPx(),
      )
    }

    // Smooth cubic path
    val linePath = Path().apply {
      moveTo(coords.first().x, coords.first().y)
      for (i in 0 until coords.lastIndex) {
        val p0 = coords[i]
        val p1 = coords[i + 1]
        val cx = (p0.x + p1.x) / 2f
        cubicTo(cx, p0.y, cx, p1.y, p1.x, p1.y)
      }
    }

    val fillPath = Path().apply {
      addPath(linePath)
      lineTo(coords.last().x, size.height - 4.dp.toPx())
      lineTo(coords.first().x, size.height - 4.dp.toPx())
      close()
    }

    clipRect(right = size.width * reveal.value) {
      drawPath(
        path = fillPath,
        brush = Brush.verticalGradient(
          colors = listOf(colors.accent.copy(alpha = 0.28f), Color.Transparent),
          startY = padY,
          endY = size.height,
        ),
      )
      drawPath(
        path = linePath,
        color = colors.accent,
        style = Stroke(
          width = 2.6.dp.toPx(),
          cap = StrokeCap.Round,
          join = StrokeJoin.Round,
        ),
      )
    }

    // End dot when idle, or active scrub guide + halo dot when scrubbing
    if (scrubbedIndex != null && scrubbedIndex in coords.indices) {
      val pt = coords[scrubbedIndex]
      drawLine(
        color = colors.textSecondary.copy(alpha = 0.55f),
        start = Offset(pt.x, padY / 2f),
        end = Offset(pt.x, size.height - 4.dp.toPx()),
        strokeWidth = 1.2.dp.toPx(),
      )
      drawCircle(color = colors.accent.copy(alpha = 0.22f), radius = 12.dp.toPx(), center = pt)
      drawCircle(color = colors.accent, radius = 6.dp.toPx(), center = pt)
      drawCircle(color = colors.backgroundElement, radius = 2.6.dp.toPx(), center = pt)
    } else if (reveal.value > 0.95f) {
      val last = coords.last()
      drawCircle(color = colors.accent, radius = 4.5.dp.toPx(), center = last)
      drawCircle(color = colors.backgroundElement, radius = 2.dp.toPx(), center = last)
    }
  }
}

@Composable
private fun StatTile(label: String, value: String, modifier: Modifier = Modifier) {
  val colors = FarmbridgeThemeTokens.colors
  Surface(
    modifier = modifier,
    shape = RoundedCornerShape(Radius.Card),
    color = colors.backgroundElement,
    border = BorderStroke(Space.Hairline, colors.border),
  ) {
    Column(
      modifier = Modifier.padding(Space.Four),
      verticalArrangement = Arrangement.spacedBy(Space.One),
    ) {
      Text(label, style = FarmbridgeTextStyles.Label, color = colors.textSecondary)
      Text(value, style = FarmbridgeTextStyles.Figure, color = colors.text)
    }
  }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 844)
@Composable
private fun PriceHistoryPreview() {
  FarmbridgeTheme(darkTheme = false) {
    PriceHistoryScreen(
      unit = PriceUnit.KG,
      range = PriceRange.MONTH,
      points = listOf(
        PriceHistoryPoint("2026-11-20", "232.00"),
        PriceHistoryPoint("2026-11-24", "235.50"),
        PriceHistoryPoint("2026-11-29", "234.00"),
        PriceHistoryPoint("2026-12-03", "239.00"),
        PriceHistoryPoint("2026-12-08", "241.50"),
        PriceHistoryPoint("2026-12-13", "243.00"),
        PriceHistoryPoint("2026-12-18", "245.50"),
      ),
      isLoading = false,
      isRefreshing = false,
      error = null,
      onBack = {},
      onToggleUnit = {},
      onSelectRange = {},
      onRefresh = {},
    )
  }
}
