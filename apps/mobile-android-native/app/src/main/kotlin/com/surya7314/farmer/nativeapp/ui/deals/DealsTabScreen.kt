package com.surya7314.farmer.nativeapp.ui.deals

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LargeTopAppBar
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import com.surya7314.farmer.nativeapp.data.FarmerDataSnapshot
import com.surya7314.farmer.nativeapp.data.FarmerDataStore
import com.surya7314.farmer.nativeapp.data.FarmerOffer
import com.surya7314.farmer.nativeapp.data.FarmerPayment
import com.surya7314.farmer.nativeapp.domain.compareOrderStatuses
import com.surya7314.farmer.nativeapp.domain.dealOrderStatus
import com.surya7314.farmer.nativeapp.domain.formatDateForIndia
import com.surya7314.farmer.nativeapp.domain.formatPricePerKg
import com.surya7314.farmer.nativeapp.domain.formatRupeeAmount
import com.surya7314.farmer.nativeapp.domain.formatTimestampDate
import com.surya7314.farmer.nativeapp.domain.isDeal
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeButton
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeCard
import com.surya7314.farmer.nativeapp.ui.components.OrderStatusCard
import com.surya7314.farmer.nativeapp.ui.home.HomeViewModel
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeIcons
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTheme
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun DealsTabRoute(
  dataStore: FarmerDataStore,
  bottomBarPadding: PaddingValues,
  onOpenDeal: (String) -> Unit,
  onOpenMyQuotes: () -> Unit,
  onMakeOffer: () -> Unit,
  onEditQuote: (String) -> Unit,
  onSessionExpired: () -> Unit,
) {
  val snapshot by dataStore.state.collectAsStateWithLifecycle()
  val lifecycleOwner = LocalLifecycleOwner.current
  val scope = rememberCoroutineScope()

  LaunchedEffect(snapshot.unauthorized) {
    if (snapshot.unauthorized) onSessionExpired()
  }

  LaunchedEffect(lifecycleOwner) {
    lifecycleOwner.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
      while (true) {
        dataStore.refreshOffers()
        delay(HomeViewModel.POLL_INTERVAL_MS)
      }
    }
  }

  DealsTabScreen(
    snapshot = snapshot,
    bottomBarPadding = bottomBarPadding,
    onRefresh = { scope.launch { dataStore.refreshHome(manual = true) } },
    onOpenDeal = onOpenDeal,
    onOpenMyQuotes = onOpenMyQuotes,
    onMakeOffer = onMakeOffer,
    onEditQuote = onEditQuote,
  )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DealsTabScreen(
  snapshot: FarmerDataSnapshot,
  bottomBarPadding: PaddingValues,
  onRefresh: () -> Unit,
  onOpenDeal: (String) -> Unit,
  onOpenMyQuotes: () -> Unit,
  onMakeOffer: () -> Unit,
  onEditQuote: (String) -> Unit,
  modifier: Modifier = Modifier,
) {
  val colors = FarmbridgeThemeTokens.colors
  val scrollBehavior = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()

  val deals = remember(snapshot.offers) { snapshot.offers.filter(::isDeal) }
  val liveStatuses = remember(deals) {
    deals.filter { it.dealStatus == "open" }
      .map { dealOrderStatus(it) }
      .sortedWith(::compareOrderStatuses)
  }
  val historyDeals = remember(deals) { deals.filter { it.dealStatus != "open" } }
  val isInitialLoading = !snapshot.offersLoaded && snapshot.offersError == null

  Scaffold(
    modifier = modifier
      .fillMaxSize()
      .nestedScroll(scrollBehavior.nestedScrollConnection),
    containerColor = colors.background,
    topBar = {
      LargeTopAppBar(
        title = {
          Text(
            text = "My deals",
            style = if (scrollBehavior.state.collapsedFraction > 0.5f) {
              FarmbridgeTextStyles.Subtitle
            } else {
              FarmbridgeTextStyles.Display
            },
            color = colors.text,
          )
        },
        scrollBehavior = scrollBehavior,
        colors = TopAppBarDefaults.topAppBarColors(
          containerColor = colors.background,
          scrolledContainerColor = colors.backgroundElement,
        ),
      )
    },
  ) { topBarPadding ->
    PullToRefreshBox(
      isRefreshing = snapshot.isRefreshing,
      onRefresh = onRefresh,
      modifier = Modifier
        .fillMaxSize()
        .padding(top = topBarPadding.calculateTopPadding())
        .background(colors.background),
    ) {
      Column(
        modifier = Modifier
          .fillMaxSize()
          .verticalScroll(rememberScrollState())
          .padding(
            start = Space.Page,
            end = Space.Page,
            top = Space.One,
            bottom = bottomBarPadding.calculateBottomPadding() + Space.Six,
          ),
        verticalArrangement = Arrangement.spacedBy(Space.Section),
      ) {
        Text(
          text = "Quotes the buying team accepted. Tap one to see where it is.",
          style = FarmbridgeTextStyles.Body,
          color = colors.textSecondary,
        )

        when {
          isInitialLoading -> {
            CircularProgressIndicator(
              modifier = Modifier.size(28.dp),
              strokeWidth = 2.5.dp,
              color = colors.accent,
            )
          }

          snapshot.offersError != null && !snapshot.offersLoaded -> {
            FarmbridgeCard(verticalSpacing = Space.Three) {
              Text(
                text = snapshot.offersError,
                style = FarmbridgeTextStyles.Body,
                color = colors.textSecondary,
              )
              FarmbridgeButton(
                label = "Try again",
                loading = snapshot.isRefreshing,
                onClick = onRefresh,
              )
            }
          }

          deals.isEmpty() -> {
            FarmbridgeCard(verticalSpacing = Space.Three) {
              Text(
                text = "No deals yet",
                style = FarmbridgeTextStyles.Figure,
                color = colors.text,
              )
              Text(
                text = "When the buying team accepts your quote, you can follow the pickup and payment here.",
                style = FarmbridgeTextStyles.Body,
                color = colors.textSecondary,
              )
              FarmbridgeButton(
                label = "View my quotes",
                outline = true,
                onClick = onOpenMyQuotes,
              )
            }
          }

          else -> {
            if (liveStatuses.isNotEmpty()) {
              Column(verticalArrangement = Arrangement.spacedBy(Space.Three)) {
                Text(
                  text = if (liveStatuses.size == 1) "LIVE DEAL" else "LIVE DEALS (${liveStatuses.size})",
                  style = FarmbridgeTextStyles.Label,
                  color = colors.textSecondary,
                )
                liveStatuses.forEach { status ->
                  OrderStatusCard(
                    status = status,
                    onOpenDeal = onOpenDeal,
                    onEditQuote = onEditQuote,
                    onNewQuote = onMakeOffer,
                  )
                }
              }
            }

            if (historyDeals.isNotEmpty()) {
              Column(verticalArrangement = Arrangement.spacedBy(Space.Three)) {
                Text(
                  text = "DEAL HISTORY",
                  style = FarmbridgeTextStyles.Label,
                  color = colors.textSecondary,
                )
                Surface(
                  modifier = Modifier.fillMaxWidth(),
                  shape = RoundedCornerShape(Radius.Card),
                  color = colors.backgroundElement,
                  border = BorderStroke(Space.Hairline, colors.border),
                ) {
                  Column {
                    historyDeals.forEachIndexed { index, deal ->
                      DealHistoryRow(
                        deal = deal,
                        onClick = { deal.dealId?.let(onOpenDeal) },
                      )
                      if (index < historyDeals.lastIndex) {
                        HorizontalDivider(
                          color = colors.border.copy(alpha = 0.7f),
                          modifier = Modifier.padding(horizontal = Space.Four),
                        )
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
private fun DealHistoryRow(
  deal: FarmerOffer,
  onClick: () -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  val cancelled = deal.dealStatus == "cancelled"
  val lastPayment = deal.payments.firstOrNull()
  val dateLabel = when {
    cancelled -> null
    lastPayment != null -> formatDateForIndia(lastPayment.paidOn)
    !deal.collectedOn.isNullOrBlank() -> formatDateForIndia(deal.collectedOn)
    !deal.acceptedAt.isNullOrBlank() -> formatTimestampDate(deal.acceptedAt)
    else -> null
  }
  val kg = deal.acceptedWeightKg ?: deal.collectedWeightKg ?: deal.dealQuantityKg ?: deal.quantityKg
  val pricePerKg = deal.dealOfferedPricePerKg ?: deal.offeredPricePerKg
  val line = "${formatPricePerKg(kg)} kg × ₹${formatPricePerKg(pricePerKg)}/kg"
  val statusText = when {
    cancelled -> "Deal cancelled"
    deal.paymentStatus == "paid" -> "Paid in full"
    else -> "Completed"
  }

  Row(
    modifier = Modifier
      .fillMaxWidth()
      .clickable(onClick = onClick)
      .padding(horizontal = Space.Five, vertical = Space.Four),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(Space.Three),
  ) {
    Column(
      modifier = Modifier.weight(1f),
      verticalArrangement = Arrangement.spacedBy(Space.One),
    ) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Text(
          text = line,
          style = FarmbridgeTextStyles.SmallBold,
          color = colors.text,
        )
        Text(
          text = if (cancelled) "Cancelled" else formatRupeeAmount(deal.paidAmount),
          style = FarmbridgeTextStyles.SmallBold,
          color = if (cancelled) colors.danger else colors.accent,
        )
      }
      Text(
        text = if (dateLabel != null) "$statusText · $dateLabel" else statusText,
        style = FarmbridgeTextStyles.BodySmall,
        color = colors.textSecondary,
      )
    }
    Icon(
      imageVector = FarmbridgeIcons.ChevronRight,
      contentDescription = null,
      tint = colors.textSecondary,
      modifier = Modifier.size(18.dp),
    )
  }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 844)
@Composable
private fun DealsTabPreview() {
  FarmbridgeTheme(darkTheme = false) {
    DealsTabScreen(
      snapshot = FarmerDataSnapshot(
        offersLoaded = true,
        offers = listOf(
          FarmerOffer(
            id = "q1",
            offeredPricePerKg = "250",
            quantityKg = "500",
            quantityQuintals = "5",
            moisturePercent = "7.5",
            beanCountPer100g = "108",
            readyOn = "2026-12-18",
            status = "accepted",
            expiresAt = "2026-12-18T18:29:59Z",
            dealId = "d1",
            dealStatus = "open",
            dealOfferedPricePerKg = "250",
            dealQuantityKg = "500",
            dealQuantityQuintals = "5",
            pickupLocation = "Near Ramalayam, Pedapadu",
            pickupScheduledOn = "2026-12-19",
          ),
          FarmerOffer(
            id = "q2",
            offeredPricePerKg = "242",
            quantityKg = "300",
            quantityQuintals = "3",
            moisturePercent = "7.2",
            beanCountPer100g = "104",
            readyOn = "2026-12-10",
            status = "accepted",
            expiresAt = "2026-12-10T18:29:59Z",
            dealId = "d2",
            dealStatus = "completed",
            dealOfferedPricePerKg = "242",
            dealQuantityKg = "300",
            dealQuantityQuintals = "3",
            collectedOn = "2026-12-11",
            acceptedWeightKg = "300",
            payableAmount = "72600.00",
            paidAmount = "72600.00",
            paymentStatus = "paid",
            payments = listOf(FarmerPayment("p1", "72600.00", "2026-12-12", "bank_transfer", "UTR981234")),
          ),
        ),
      ),
      bottomBarPadding = PaddingValues(bottom = 80.dp),
      onRefresh = {},
      onOpenDeal = {},
      onOpenMyQuotes = {},
      onMakeOffer = {},
      onEditQuote = {},
    )
  }
}
