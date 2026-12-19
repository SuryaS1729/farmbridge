package com.surya7314.farmer.nativeapp.ui.home

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import com.surya7314.farmer.nativeapp.data.DailyCocoaPrice
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiClient
import com.surya7314.farmer.nativeapp.data.FarmerDataSnapshot
import com.surya7314.farmer.nativeapp.data.FarmerDataStore
import com.surya7314.farmer.nativeapp.data.FarmerDispatch
import com.surya7314.farmer.nativeapp.data.FarmerOffer
import com.surya7314.farmer.nativeapp.data.FarmerProfile
import com.surya7314.farmer.nativeapp.domain.PriceUnit
import com.surya7314.farmer.nativeapp.domain.extractGreetingName
import com.surya7314.farmer.nativeapp.domain.findOrderStatuses
import com.surya7314.farmer.nativeapp.domain.isOpenOffer
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeButton
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeCard
import com.surya7314.farmer.nativeapp.ui.components.FarmerAvatar
import com.surya7314.farmer.nativeapp.ui.components.OrderStatusCarousel
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeIcons
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTheme
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun HomeTabRoute(
  apiClient: FarmbridgeApiClient,
  dataStore: FarmerDataStore,
  profile: FarmerProfile?,
  avatarUrl: String?,
  bottomBarPadding: PaddingValues,
  onMakeOffer: (PriceUnit) -> Unit,
  onEditQuote: (String) -> Unit,
  onOpenMyQuotes: () -> Unit,
  onOpenPriceHistory: (PriceUnit) -> Unit,
  onOpenDeal: (String) -> Unit,
  onOpenProfile: () -> Unit,
  onSessionExpired: () -> Unit,
) {
  val snapshot by dataStore.state.collectAsStateWithLifecycle()
  val lifecycleOwner = LocalLifecycleOwner.current
  val scope = rememberCoroutineScope()
  var isResumed by remember { mutableStateOf(true) }
  var selectedUnit by rememberSaveable { mutableStateOf(PriceUnit.KG) }

  LaunchedEffect(snapshot.unauthorized) {
    if (snapshot.unauthorized) onSessionExpired()
  }

  LaunchedEffect(lifecycleOwner) {
    lifecycleOwner.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
      isResumed = true
      try {
        while (true) {
          dataStore.refreshHome(manual = false)
          delay(HomeViewModel.POLL_INTERVAL_MS)
        }
      } finally {
        isResumed = false
      }
    }
  }

  HomeTabScreen(
    apiClient = apiClient,
    firstName = extractGreetingName(profile?.aadhaarName),
    fullName = profile?.aadhaarName,
    avatarUrl = avatarUrl,
    snapshot = snapshot,
    selectedUnit = selectedUnit,
    isActive = isResumed,
    bottomBarPadding = bottomBarPadding,
    onUnitChange = { selectedUnit = it },
    onRefresh = { scope.launch { dataStore.refreshHome(manual = true) } },
    onMakeOffer = { onMakeOffer(selectedUnit) },
    onEditQuote = onEditQuote,
    onOpenMyQuotes = onOpenMyQuotes,
    onOpenPriceHistory = { onOpenPriceHistory(selectedUnit) },
    onOpenDeal = onOpenDeal,
    onOpenProfile = onOpenProfile,
  )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeTabScreen(
  apiClient: FarmbridgeApiClient?,
  firstName: String?,
  fullName: String?,
  avatarUrl: String?,
  snapshot: FarmerDataSnapshot,
  selectedUnit: PriceUnit,
  isActive: Boolean,
  bottomBarPadding: PaddingValues,
  onUnitChange: (PriceUnit) -> Unit,
  onRefresh: () -> Unit,
  onMakeOffer: () -> Unit,
  onEditQuote: (String) -> Unit,
  onOpenMyQuotes: () -> Unit,
  onOpenPriceHistory: () -> Unit,
  onOpenDeal: (String) -> Unit,
  onOpenProfile: () -> Unit,
  modifier: Modifier = Modifier,
) {
  val colors = FarmbridgeThemeTokens.colors
  val openQuote = remember(snapshot.offers) { snapshot.offers.firstOrNull { isOpenOffer(it) } }
  val orders = remember(snapshot.offers) { findOrderStatuses(snapshot.offers) }
  val isInitialPriceLoading = !snapshot.priceLoaded && snapshot.priceError == null
  val priceUnavailable = snapshot.price == null || snapshot.priceError != null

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
        .padding(
          start = Space.Page,
          end = Space.Page,
          top = Space.Four,
          bottom = bottomBarPadding.calculateBottomPadding() + Space.Six,
        ),
      verticalArrangement = Arrangement.spacedBy(Space.Five),
    ) {
      // Top greeting + Profile monogram button
      Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
      ) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
          Text(
            text = "FARMBRIDGE",
            style = FarmbridgeTextStyles.Label.copy(fontWeight = FontWeight.Bold),
            color = colors.accent,
          )
          Text(
            text = if (firstName != null) "Welcome, $firstName" else "Welcome",
            style = FarmbridgeTextStyles.Heading,
            color = colors.text,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
          )
        }

        val initial = (firstName ?: fullName)?.firstOrNull()?.uppercaseChar()?.toString() ?: "F"
        FarmerAvatar(
          avatarUrl = avatarUrl,
          initial = initial,
          apiClient = apiClient,
          size = 42.dp,
          onClick = onOpenProfile,
        )
      }

      // Hero Live Price Card
      LivePriceCard(
        price = snapshot.price,
        unit = selectedUnit,
        isInitialLoading = isInitialPriceLoading,
        isRefreshing = snapshot.isRefreshing,
        error = snapshot.priceError,
        lastUpdatedAtMs = snapshot.priceUpdatedAtMs,
        priceChangedAtMs = snapshot.priceChangedAtMs,
        isActive = isActive,
        onUnitChange = onUnitChange,
        onRetry = onRefresh,
      ) {
        val showOfferCta = openQuote == null && (isInitialPriceLoading || snapshot.price != null)
        if (showOfferCta) {
          FarmbridgeButton(
            label = "Make a cocoa offer  →",
            enabled = !priceUnavailable && snapshot.offersLoaded,
            onClick = onMakeOffer,
          )
        }

        Row(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(Radius.Control))
            .clickable(onClick = onOpenMyQuotes)
            .padding(vertical = Space.Two),
          horizontalArrangement = Arrangement.Center,
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Text(
            text = "View my quotes",
            style = FarmbridgeTextStyles.SmallBold,
            color = colors.accent,
          )
          Icon(
            imageVector = FarmbridgeIcons.ChevronRight,
            contentDescription = null,
            tint = colors.accent,
            modifier = Modifier.size(18.dp),
          )
        }
      }

      // Native Material 3 Price History chip bar
      Surface(
        modifier = Modifier
          .fillMaxWidth()
          .clip(RoundedCornerShape(Radius.Control))
          .clickable(onClick = onOpenPriceHistory),
        shape = RoundedCornerShape(Radius.Control),
        color = colors.backgroundElement,
        border = BorderStroke(Space.Hairline, colors.border),
      ) {
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = Space.Four, vertical = Space.Three),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(Space.Three),
          ) {
            Box(
              modifier = Modifier
                .size(34.dp)
                .clip(CircleShape)
                .background(colors.accentSoft),
              contentAlignment = Alignment.Center,
            ) {
              Icon(
                imageVector = FarmbridgeIcons.TrendingUp,
                contentDescription = null,
                tint = colors.accent,
                modifier = Modifier.size(18.dp),
              )
            }
            Column {
              Text(
                text = "Price history",
                style = FarmbridgeTextStyles.SmallBold,
                color = colors.text,
              )
              Text(
                text = "Week, month & year cocoa trends",
                style = FarmbridgeTextStyles.BodySmall,
                color = colors.textSecondary,
              )
            }
          }
          Icon(
            imageVector = FarmbridgeIcons.ChevronRight,
            contentDescription = null,
            tint = colors.textSecondary,
            modifier = Modifier.size(18.dp),
          )
        }
      }

      // Active order / quote carousel
      if (orders.isNotEmpty()) {
        OrderStatusCarousel(
          orders = orders,
          actionDisabled = priceUnavailable || isInitialPriceLoading,
          onOpenDeal = onOpenDeal,
          onEditQuote = onEditQuote,
          onNewQuote = onMakeOffer,
        )
      } else if (snapshot.offersError != null && !snapshot.offersLoaded) {
        FarmbridgeCard(verticalSpacing = Space.Three) {
          Text(
            text = snapshot.offersError,
            style = FarmbridgeTextStyles.Body,
            color = colors.textSecondary,
          )
          FarmbridgeButton(
            label = "Try again",
            outline = true,
            loading = snapshot.isRefreshing,
            onClick = onRefresh,
          )
        }
      }
    }
  }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 844)
@Composable
private fun HomeTabWithOrderPreview() {
  FarmbridgeTheme(darkTheme = false) {
    HomeTabScreen(
      apiClient = null,
      firstName = "Venkata",
      fullName = "K. Venkata Rao",
      avatarUrl = null,
      snapshot = FarmerDataSnapshot(
        price = DailyCocoaPrice("2026-12-18", "245.5000", "24550.00"),
        priceLoaded = true,
        priceUpdatedAtMs = System.currentTimeMillis(),
        offersLoaded = true,
        offers = listOf(
          FarmerOffer(
            id = "q1",
            offeredPricePerKg = "250",
            quantityKg = "500",
            quantityQuintals = "5",
            moisturePercent = "7.5",
            beanCountPer100g = "105",
            readyOn = "2026-12-18",
            status = "accepted",
            submittedAt = "2026-12-17T06:00:00Z",
            expiresAt = "2026-12-17T18:29:59Z",
            dealId = "d1",
            dealStatus = "open",
            dealOfferedPricePerKg = "250",
            dealQuantityKg = "500",
            dealQuantityQuintals = "5",
            pickupLocation = "Near Ramalayam, Pedapadu",
            pickupScheduledOn = "2026-12-18",
            dispatch = FarmerDispatch(
              driverName = "Ramesh Babu",
              driverPhoneNumber = "+919876543210",
              vehicleNumber = "AP37 AB 1234",
              handoffOtp = "4829",
              handoffVerified = false,
            ),
          ),
        ),
      ),
      selectedUnit = PriceUnit.KG,
      isActive = true,
      bottomBarPadding = PaddingValues(bottom = 80.dp),
      onUnitChange = {},
      onRefresh = {},
      onMakeOffer = {},
      onEditQuote = {},
      onOpenMyQuotes = {},
      onOpenPriceHistory = {},
      onOpenDeal = {},
      onOpenProfile = {},
    )
  }
}
