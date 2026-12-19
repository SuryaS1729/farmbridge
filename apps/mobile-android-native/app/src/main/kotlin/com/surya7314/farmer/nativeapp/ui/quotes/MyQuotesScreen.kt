package com.surya7314.farmer.nativeapp.ui.quotes

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.surya7314.farmer.nativeapp.data.FarmerDataSnapshot
import com.surya7314.farmer.nativeapp.data.FarmerDataStore
import com.surya7314.farmer.nativeapp.data.FarmerOffer
import com.surya7314.farmer.nativeapp.domain.describeDeal
import com.surya7314.farmer.nativeapp.domain.effectiveOfferStatus
import com.surya7314.farmer.nativeapp.domain.formatDateForIndia
import com.surya7314.farmer.nativeapp.domain.formatPricePerKg
import com.surya7314.farmer.nativeapp.domain.formatQuantity
import com.surya7314.farmer.nativeapp.domain.formatTimestampTime
import com.surya7314.farmer.nativeapp.domain.isDeal
import com.surya7314.farmer.nativeapp.domain.isOpenOffer
import com.surya7314.farmer.nativeapp.domain.timestampDateIso
import com.surya7314.farmer.nativeapp.domain.todayInIndia
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeButton
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeCard
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeIcons
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTheme
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space
import java.time.Instant
import java.time.LocalDate
import kotlinx.coroutines.launch

@Composable
fun MyQuotesRoute(
  dataStore: FarmerDataStore,
  onBack: () -> Unit,
  onOpenDeal: (String) -> Unit,
  onReviseQuote: (String) -> Unit,
  onMakeOffer: () -> Unit,
  onSessionExpired: () -> Unit,
) {
  val snapshot by dataStore.state.collectAsStateWithLifecycle()
  val scope = rememberCoroutineScope()

  LaunchedEffect(Unit) {
    dataStore.refreshOffers()
  }

  LaunchedEffect(snapshot.unauthorized) {
    if (snapshot.unauthorized) onSessionExpired()
  }

  MyQuotesScreen(
    snapshot = snapshot,
    onBack = onBack,
    onRefresh = { scope.launch { dataStore.refreshHome(manual = true) } },
    onOpenDeal = onOpenDeal,
    onReviseQuote = onReviseQuote,
    onMakeOffer = onMakeOffer,
  )
}

private data class QuoteDateGroup(
  val dateIso: String,
  val heading: String,
  val items: List<FarmerOffer>,
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MyQuotesScreen(
  snapshot: FarmerDataSnapshot,
  onBack: () -> Unit,
  onRefresh: () -> Unit,
  onOpenDeal: (String) -> Unit,
  onReviseQuote: (String) -> Unit,
  onMakeOffer: () -> Unit,
  modifier: Modifier = Modifier,
) {
  val colors = FarmbridgeThemeTokens.colors
  var expandedId by remember { mutableStateOf<String?>(null) }

  val groups = remember(snapshot.offers) {
    val sorted = snapshot.offers.sortedByDescending {
      runCatching { Instant.parse(it.submittedAt).toEpochMilli() }.getOrDefault(0L)
    }
    val todayIso = todayInIndia()
    val yesterdayIso = runCatching { LocalDate.parse(todayIso).minusDays(1).toString() }.getOrDefault("")
    val out = mutableListOf<QuoteDateGroup>()
    for (quote in sorted) {
      val dateIso = if (quote.submittedAt.isNotBlank()) timestampDateIso(quote.submittedAt) else quote.readyOn
      val last = out.lastOrNull()
      if (last != null && last.dateIso == dateIso) {
        out[out.lastIndex] = last.copy(items = last.items + quote)
      } else {
        val formatted = formatDateForIndia(dateIso)
        val heading = when (dateIso) {
          todayIso -> "TODAY · $formatted"
          yesterdayIso -> "YESTERDAY · $formatted"
          else -> formatted
        }
        out.add(QuoteDateGroup(dateIso, heading, listOf(quote)))
      }
    }
    out
  }

  val isInitialLoading = !snapshot.offersLoaded && snapshot.offersError == null

  PullToRefreshBox(
    isRefreshing = snapshot.isRefreshing,
    onRefresh = onRefresh,
    modifier = modifier
      .fillMaxSize()
      .background(colors.background),
  ) {
    Column(
      modifier = Modifier
        .fillMaxSize()
        .verticalScroll(rememberScrollState())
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
        Row(
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(Space.Two),
        ) {
          IconButton(onClick = onBack, modifier = Modifier.size(36.dp)) {
            Icon(
              imageVector = Icons.AutoMirrored.Filled.ArrowBack,
              contentDescription = "Go back",
              tint = colors.text,
            )
          }
          Text(
            text = "My quotes",
            style = FarmbridgeTextStyles.Subtitle,
            color = colors.text,
          )
        }
        IconButton(onClick = onRefresh, enabled = !snapshot.isRefreshing) {
          Icon(
            imageVector = Icons.Filled.Refresh,
            contentDescription = "Refresh quotes",
            tint = colors.textSecondary,
          )
        }
      }

      when {
        isInitialLoading -> {
          Column(
            modifier = Modifier
              .fillMaxWidth()
              .padding(vertical = Space.Eight),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(Space.Three),
          ) {
            CircularProgressIndicator(color = colors.accent)
            Text("Loading your quotes…", style = FarmbridgeTextStyles.Body, color = colors.textSecondary)
          }
        }

        snapshot.offersError != null && !snapshot.offersLoaded -> {
          FarmbridgeCard(verticalSpacing = Space.Three) {
            Text("Could not load quotes", style = FarmbridgeTextStyles.Subtitle, color = colors.text)
            Text(snapshot.offersError, style = FarmbridgeTextStyles.Body, color = colors.textSecondary)
            FarmbridgeButton(label = "Try again", loading = snapshot.isRefreshing, onClick = onRefresh)
          }
        }

        snapshot.offers.isEmpty() -> {
          FarmbridgeCard(verticalSpacing = Space.Three) {
            Text("No quotes yet", style = FarmbridgeTextStyles.Subtitle, color = colors.text)
            Text(
              "When you submit a cocoa quote, you can follow its status here.",
              style = FarmbridgeTextStyles.Body,
              color = colors.textSecondary,
            )
            FarmbridgeButton(label = "Make a cocoa offer", onClick = onMakeOffer)
          }
        }

        else -> {
          Column(verticalArrangement = Arrangement.spacedBy(Space.Four)) {
            groups.forEach { group ->
              Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
                Text(
                  text = group.heading,
                  style = FarmbridgeTextStyles.Label,
                  color = colors.textSecondary,
                  modifier = Modifier.padding(horizontal = Space.One),
                )
                Surface(
                  modifier = Modifier.fillMaxWidth(),
                  shape = RoundedCornerShape(Radius.Card),
                  color = colors.backgroundElement,
                  border = BorderStroke(Space.Hairline, colors.border),
                ) {
                  Column(
                    modifier = Modifier.animateContentSize(
                      animationSpec = spring(stiffness = Spring.StiffnessMediumLow),
                    ),
                  ) {
                    group.items.forEachIndexed { index, quote ->
                      QuoteChronologicalRow(
                        quote = quote,
                        expanded = expandedId == quote.id,
                        onToggle = { expandedId = if (expandedId == quote.id) null else quote.id },
                        onOpenDeal = onOpenDeal,
                        onReviseQuote = onReviseQuote,
                      )
                      if (index < group.items.lastIndex) {
                        HorizontalDivider(color = colors.border.copy(alpha = 0.7f))
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}

@Composable
private fun QuoteChronologicalRow(
  quote: FarmerOffer,
  expanded: Boolean,
  onToggle: () -> Unit,
  onOpenDeal: (String) -> Unit,
  onReviseQuote: (String) -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  val status = effectiveOfferStatus(quote)
  val open = isOpenOffer(quote)
  val deal = if (isDeal(quote)) quote else null
  val dealSummary = remember(deal) { deal?.let { describeDeal(it) } }
  val isOngoing = status == "accepted" && deal?.dealStatus == "open"
  val muted = status == "expired" || status == "withdrawn"

  val (statusBg, statusFg, statusText) = when (status) {
    "accepted" -> Triple(colors.accentSoft, colors.accent, "ACCEPTED")
    "rejected" -> Triple(colors.dangerSoft, colors.danger, "REJECTED")
    "invalid_needs_revision" -> Triple(colors.dangerSoft, colors.danger, "REVISE PRICE")
    "pending" -> Triple(colors.warningSoft, colors.warning, "PENDING")
    "withdrawn" -> Triple(colors.backgroundSubtle, colors.textSecondary, "WITHDRAWN")
    else -> Triple(colors.backgroundSubtle, colors.textSecondary, "EXPIRED")
  }

  val chevronRotation by animateFloatAsState(
    targetValue = if (expanded) 90f else 0f,
    animationSpec = spring(stiffness = Spring.StiffnessMedium),
    label = "chevron_${quote.id}",
  )

  Column(modifier = Modifier.fillMaxWidth()) {
    Column(
      modifier = Modifier
        .fillMaxWidth()
        .clickable(onClick = onToggle)
        .padding(horizontal = Space.Four, vertical = Space.Three),
      verticalArrangement = Arrangement.spacedBy(Space.One),
    ) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Text(
          text = "${quote.quantityQuintals} qtl · ₹${formatPricePerKg(quote.offeredPricePerKg)}/kg",
          style = FarmbridgeTextStyles.SmallBold,
          color = if (muted) colors.textSecondary else colors.text,
          maxLines = 1,
          overflow = TextOverflow.Ellipsis,
          modifier = Modifier.weight(1f),
        )

        Row(
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(Space.One),
        ) {
          StatusChip(text = statusText, bg = statusBg, fg = statusFg, border = if (muted) colors.border else Color.Transparent)
          if (isOngoing) {
            StatusChip(text = "ONGOING", bg = colors.warningSoft, fg = colors.warning)
          }
          Icon(
            imageVector = FarmbridgeIcons.ChevronRight,
            contentDescription = null,
            tint = colors.textSecondary,
            modifier = Modifier
              .size(16.dp)
              .rotate(chevronRotation),
          )
        }
      }

      val timeLabel = remember(quote.submittedAt) { formatTimestampTime(quote.submittedAt) }
      if (timeLabel.isNotBlank()) {
        Text(
          text = timeLabel,
          style = FarmbridgeTextStyles.BodySmall.copy(fontSize = 11.sp),
          color = colors.textSecondary,
        )
      }

      if (!expanded && (open || deal != null)) {
        Row(
          horizontalArrangement = Arrangement.spacedBy(Space.Four),
          modifier = Modifier.padding(top = 2.dp),
        ) {
          if (open) {
            Text(
              text = if (status == "invalid_needs_revision") "Revise my price →" else "Change quote →",
              style = FarmbridgeTextStyles.SmallBold,
              color = if (status == "invalid_needs_revision") colors.danger else colors.accent,
              modifier = Modifier.clickable { onReviseQuote(quote.id) },
            )
          }
          if (deal?.dealId != null) {
            Text(
              text = "View deal →",
              style = FarmbridgeTextStyles.SmallBold,
              color = colors.accent,
              modifier = Modifier.clickable { onOpenDeal(deal.dealId) },
            )
          }
        }
      }
    }

    AnimatedVisibility(
      visible = expanded,
      enter = expandVertically(spring(stiffness = Spring.StiffnessMediumLow)) + fadeIn(),
      exit = shrinkVertically(spring(stiffness = Spring.StiffnessMediumLow)) + fadeOut(),
    ) {
      Column(
        modifier = Modifier
          .fillMaxWidth()
          .background(colors.backgroundSubtle)
          .padding(horizontal = Space.Four, vertical = Space.Three),
        verticalArrangement = Arrangement.spacedBy(Space.Three),
      ) {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
          QuoteDetailLine("Offer price", "₹${formatPricePerKg(quote.offeredPricePerKg)} / kg")
          QuoteDetailLine("Quantity", formatQuantity(quote.quantityQuintals, quote.quantityKg))
          QuoteDetailLine("Moisture", "${formatPricePerKg(quote.moisturePercent)}%")
          QuoteDetailLine("Bean count", "${formatPricePerKg(quote.beanCountPer100g)} per 100 g")
          QuoteDetailLine("Ready for pickup", formatDateForIndia(quote.readyOn))
          if (!quote.offerPickupLocation.isNullOrBlank()) {
            QuoteDetailLine("Pickup address", quote.offerPickupLocation)
          }
        }

        when (status) {
          "pending" -> Text(
            text = "The buying team is reviewing your quote. You can change it until they decide. It expires at the end of today.",
            style = FarmbridgeTextStyles.BodySmall,
            color = colors.textSecondary,
          )

          "invalid_needs_revision" -> Text(
            text = "Today's price went up above your offer. Raise your offer price so the buying team can accept it. It expires at the end of today.",
            style = FarmbridgeTextStyles.BodySmall,
            color = colors.danger,
          )

          "expired" -> Text(
            text = "This quote expired at the end of the day without a decision.",
            style = FarmbridgeTextStyles.BodySmall,
            color = colors.textSecondary,
          )

          "rejected" -> if (!quote.rejectionReason.isNullOrBlank()) {
            Surface(
              shape = RoundedCornerShape(Radius.Control),
              color = colors.dangerSoft,
              border = BorderStroke(Space.Hairline, colors.danger.copy(alpha = 0.4f)),
              modifier = Modifier.fillMaxWidth(),
            ) {
              Column(
                modifier = Modifier.padding(Space.Three),
                verticalArrangement = Arrangement.spacedBy(Space.One),
              ) {
                Text("REASON FROM THE BUYING TEAM", style = FarmbridgeTextStyles.Label, color = colors.danger)
                Text(quote.rejectionReason, style = FarmbridgeTextStyles.BodySmall, color = colors.text)
              }
            }
          }
        }

        if (deal?.dealId != null && dealSummary != null) {
          Surface(
            shape = RoundedCornerShape(Radius.Control),
            color = colors.backgroundElement,
            border = BorderStroke(Space.Hairline, colors.border),
            modifier = Modifier
              .fillMaxWidth()
              .clickable { onOpenDeal(deal.dealId) },
          ) {
            Row(
              modifier = Modifier.padding(Space.Three),
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.SpaceBetween,
            ) {
              Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
              ) {
                Text(
                  text = "DEAL · ${dealSummary.label}",
                  style = FarmbridgeTextStyles.Label.copy(fontWeight = FontWeight.Bold),
                  color = if (deal.dealStatus == "cancelled") colors.danger else colors.accent,
                )
                Text(dealSummary.headline, style = FarmbridgeTextStyles.SmallBold, color = colors.text)
                if (dealSummary.message.isNotBlank()) {
                  Text(dealSummary.message, style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
                }
              }
              Icon(
                imageVector = FarmbridgeIcons.ChevronRight,
                contentDescription = "View deal",
                tint = colors.accent,
                modifier = Modifier.size(18.dp),
              )
            }
          }
        }

        if (open) {
          FarmbridgeButton(
            label = if (status == "invalid_needs_revision") "Revise my price  →" else "Change my quote",
            outline = status != "invalid_needs_revision",
            onClick = { onReviseQuote(quote.id) },
          )
        }
      }
    }
  }
}

@Composable
private fun StatusChip(
  text: String,
  bg: Color,
  fg: Color,
  border: Color = Color.Transparent,
) {
  Surface(
    shape = RoundedCornerShape(999.dp),
    color = bg,
    border = if (border != Color.Transparent) BorderStroke(Space.Hairline, border) else null,
  ) {
    Text(
      text = text,
      style = FarmbridgeTextStyles.Label.copy(fontSize = 10.sp, fontWeight = FontWeight.SemiBold),
      color = fg,
      modifier = Modifier.padding(horizontal = Space.Two, vertical = 2.dp),
    )
  }
}

@Composable
private fun QuoteDetailLine(label: String, value: String) {
  val colors = FarmbridgeThemeTokens.colors
  Row(
    modifier = Modifier.fillMaxWidth(),
    horizontalArrangement = Arrangement.SpaceBetween,
    verticalAlignment = Alignment.Top,
  ) {
    Text(text = label, style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
    Text(
      text = value,
      style = FarmbridgeTextStyles.SmallBold,
      color = colors.text,
      textAlign = TextAlign.End,
      modifier = Modifier.padding(start = Space.Three),
    )
  }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 844)
@Composable
private fun MyQuotesPreview() {
  FarmbridgeTheme(darkTheme = false) {
    MyQuotesScreen(
      snapshot = FarmerDataSnapshot(
        offersLoaded = true,
        offers = listOf(
          FarmerOffer(
            id = "q1",
            offeredPricePerKg = "250",
            quantityKg = "250",
            quantityQuintals = "2.5",
            moisturePercent = "7.5",
            beanCountPer100g = "110",
            readyOn = "2026-12-18",
            status = "pending",
            submittedAt = "2026-12-18T05:12:00Z",
            expiresAt = "2026-12-18T18:29:59Z",
          ),
          FarmerOffer(
            id = "q2",
            offeredPricePerKg = "242",
            quantityKg = "400",
            quantityQuintals = "4",
            moisturePercent = "7.2",
            beanCountPer100g = "102",
            readyOn = "2026-12-17",
            status = "rejected",
            rejectionReason = "Moisture above 8% limit for this lot.",
            submittedAt = "2026-12-17T08:30:00Z",
            expiresAt = "2026-12-17T18:29:59Z",
          ),
        ),
      ),
      onBack = {},
      onRefresh = {},
      onOpenDeal = {},
      onReviseQuote = {},
      onMakeOffer = {},
    )
  }
}
