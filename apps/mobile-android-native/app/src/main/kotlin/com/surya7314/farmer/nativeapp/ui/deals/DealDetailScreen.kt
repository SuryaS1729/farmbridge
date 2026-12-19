package com.surya7314.farmer.nativeapp.ui.deals

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.surya7314.farmer.nativeapp.data.CreateRescheduleRequestBody
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiClient
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiException
import com.surya7314.farmer.nativeapp.data.FarmerAddress
import com.surya7314.farmer.nativeapp.data.FarmerDataStore
import com.surya7314.farmer.nativeapp.data.FarmerDispatch
import com.surya7314.farmer.nativeapp.data.FarmerOffer
import com.surya7314.farmer.nativeapp.data.MaskedBankAccount
import com.surya7314.farmer.nativeapp.data.SavePickupLocationRequest
import com.surya7314.farmer.nativeapp.domain.DealTimelineStep
import com.surya7314.farmer.nativeapp.domain.TimelineState
import com.surya7314.farmer.nativeapp.domain.bankAccountLine
import com.surya7314.farmer.nativeapp.domain.dealTimelineSteps
import com.surya7314.farmer.nativeapp.domain.dealTotalOf
import com.surya7314.farmer.nativeapp.domain.describeDeal
import com.surya7314.farmer.nativeapp.domain.formatDateForIndia
import com.surya7314.farmer.nativeapp.domain.formatIndianPhone
import com.surya7314.farmer.nativeapp.domain.formatPricePerKg
import com.surya7314.farmer.nativeapp.domain.formatQuantity
import com.surya7314.farmer.nativeapp.domain.formatRupeeAmount
import com.surya7314.farmer.nativeapp.domain.formatTimestampDate
import com.surya7314.farmer.nativeapp.domain.isDeal
import com.surya7314.farmer.nativeapp.domain.isPartlyAccepted
import com.surya7314.farmer.nativeapp.domain.paymentMethodLabel
import com.surya7314.farmer.nativeapp.domain.todayInIndia
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeButton
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeCard
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeInputField
import com.surya7314.farmer.nativeapp.ui.components.FieldErrorText
import com.surya7314.farmer.nativeapp.ui.components.FormErrorBanner
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeIcons
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTheme
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space
import com.surya7314.farmer.nativeapp.ui.theme.farmbridgeSharedBounds
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import kotlinx.coroutines.launch

@Composable
fun DealDetailRoute(
  dealId: String,
  apiClient: FarmbridgeApiClient,
  dataStore: FarmerDataStore,
  onBack: () -> Unit,
  onSessionExpired: () -> Unit,
) {
  val snapshot by dataStore.state.collectAsStateWithLifecycle()
  val scope = rememberCoroutineScope()

  LaunchedEffect(dealId) {
    dataStore.refreshOffers()
    dataStore.refreshProfileDependencies()
  }

  LaunchedEffect(snapshot.unauthorized) {
    if (snapshot.unauthorized) onSessionExpired()
  }

  val deal = remember(snapshot.offers, dealId) {
    snapshot.offers.firstOrNull { isDeal(it) && it.dealId == dealId }
  }

  DealDetailScreen(
    deal = deal,
    addresses = snapshot.addresses,
    bankAccounts = snapshot.bankAccounts,
    isLoading = !snapshot.offersLoaded && snapshot.offersError == null,
    isRefreshing = snapshot.isRefreshing,
    loadError = snapshot.offersError,
    onBack = onBack,
    onRefresh = {
      scope.launch {
        dataStore.refreshHome(manual = true)
        dataStore.refreshProfileDependencies()
      }
    },
    onSavePickupLocation = { request ->
      val saved = apiClient.saveDealPickupLocation(dealId, request)
      dataStore.updateOfferInPlace(dealId) { current ->
        current.copy(
          pickupLocation = saved.pickupLocation,
          pickupLatitude = saved.pickupLatitude,
          pickupLongitude = saved.pickupLongitude,
          pickupMapsUrl = saved.pickupMapsUrl,
        )
      }
      dataStore.refreshOffers()
    },
    onRequestReschedule = { date, reason ->
      val res = apiClient.requestPickupReschedule(
        dealId,
        CreateRescheduleRequestBody(requestedPickupDate = date, reason = reason),
      )
      dataStore.updateOfferInPlace(dealId) { current ->
        current.copy(rescheduleRequest = res.rescheduleRequest)
      }
      dataStore.refreshOffers()
    },
    onWithdrawReschedule = {
      apiClient.withdrawPickupReschedule(dealId)
      dataStore.updateOfferInPlace(dealId) { current ->
        current.copy(rescheduleRequest = null)
      }
      dataStore.refreshOffers()
    },
    onSaveDealBankAccount = { bankDetailId ->
      apiClient.saveDealBankAccount(dealId, bankDetailId)
      dataStore.refreshOffers()
    },
  )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DealDetailScreen(
  deal: FarmerOffer?,
  addresses: List<FarmerAddress>,
  bankAccounts: List<MaskedBankAccount>,
  isLoading: Boolean,
  isRefreshing: Boolean,
  loadError: String?,
  onBack: () -> Unit,
  onRefresh: () -> Unit,
  onSavePickupLocation: suspend (SavePickupLocationRequest) -> Unit,
  onRequestReschedule: suspend (String, String?) -> Unit,
  onWithdrawReschedule: suspend () -> Unit,
  onSaveDealBankAccount: suspend (String) -> Unit,
  modifier: Modifier = Modifier,
) {
  val colors = FarmbridgeThemeTokens.colors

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
          Text("Deal details", style = FarmbridgeTextStyles.Subtitle, color = colors.text)
        }
        IconButton(onClick = onRefresh, enabled = !isRefreshing) {
          Icon(Icons.Filled.Refresh, contentDescription = "Refresh deal", tint = colors.textSecondary)
        }
      }

      when {
        deal != null -> DealDetailBody(
          deal = deal,
          addresses = addresses,
          bankAccounts = bankAccounts,
          onSavePickupLocation = onSavePickupLocation,
          onRequestReschedule = onRequestReschedule,
          onWithdrawReschedule = onWithdrawReschedule,
          onSaveDealBankAccount = onSaveDealBankAccount,
        )

        isLoading -> {
          Box(
            modifier = Modifier
              .fillMaxWidth()
              .height(160.dp),
            contentAlignment = Alignment.Center,
          ) {
            CircularProgressIndicator(color = colors.accent)
          }
        }

        else -> {
          FarmbridgeCard(verticalSpacing = Space.Three) {
            Text(
              text = loadError ?: "We could not find this deal.",
              style = FarmbridgeTextStyles.Body,
              color = colors.textSecondary,
            )
            FarmbridgeButton(label = "Try again", outline = true, loading = isRefreshing, onClick = onRefresh)
          }
        }
      }
    }
  }
}

@Composable
private fun DealDetailBody(
  deal: FarmerOffer,
  addresses: List<FarmerAddress>,
  bankAccounts: List<MaskedBankAccount>,
  onSavePickupLocation: suspend (SavePickupLocationRequest) -> Unit,
  onRequestReschedule: suspend (String, String?) -> Unit,
  onWithdrawReschedule: suspend () -> Unit,
  onSaveDealBankAccount: suspend (String) -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  val summary = remember(deal) { describeDeal(deal) }
  val total = remember(deal) { dealTotalOf(deal) }
  val isOpen = deal.dealStatus == "open"
  val isCancelled = deal.dealStatus == "cancelled"
  val needsAddress = deal.pickupLocation.isNullOrBlank() && isOpen && deal.collectedOn.isNullOrBlank()
  val paidNum = deal.paidAmount.toDoubleOrNull() ?: 0.0
  val needsBank = isOpen && paidNum <= 0.0 && (deal.bankAccount == null || deal.bankAccount.removed)
  val elevateLogistics = needsAddress || needsBank

  val activeWeightKg = deal.acceptedWeightKg ?: deal.collectedWeightKg ?: deal.dealQuantityKg ?: deal.quantityKg
  val activeWeightQuintals =
    deal.acceptedWeightQuintals ?: deal.collectedWeightQuintals ?: deal.dealQuantityQuintals ?: deal.quantityQuintals
  val pricePerKg = deal.dealOfferedPricePerKg ?: deal.offeredPricePerKg
  val weightBasis = when {
    !deal.acceptedWeightKg.isNullOrBlank() -> "ACCEPTED"
    !deal.collectedWeightKg.isNullOrBlank() -> "COLLECTED"
    else -> "QUOTED"
  }
  val mathLine = "${formatPricePerKg(activeWeightKg)} kg × ₹${formatPricePerKg(pricePerKg)}/kg"

  // 1. Hero summary card (morphed via sharedBounds from Home/Deals OrderStatusCard)
  Surface(
    modifier = Modifier
      .fillMaxWidth()
      .then(
        if (!deal.dealId.isNullOrBlank()) Modifier.farmbridgeSharedBounds("deal_card_${deal.dealId}")
        else Modifier,
      ),
    shape = RoundedCornerShape(Radius.Card),
    color = if (isCancelled) colors.backgroundElement else colors.accentCard,
    border = if (isCancelled) BorderStroke(Space.Hairline, colors.border) else null,
  ) {
    Column(
      modifier = Modifier.padding(Space.Five),
      verticalArrangement = Arrangement.spacedBy(Space.Four),
    ) {
      Surface(
        shape = RoundedCornerShape(999.dp),
        color = when {
          isCancelled -> colors.dangerSoft
          summary.highlighted -> colors.accent
          else -> colors.backgroundElement
        },
      ) {
        Text(
          text = summary.label,
          style = FarmbridgeTextStyles.Label.copy(fontWeight = FontWeight.Bold),
          color = when {
            isCancelled -> colors.danger
            summary.highlighted -> colors.accentText
            else -> colors.text
          },
          modifier = Modifier.padding(horizontal = Space.Three, vertical = 4.dp),
        )
      }

      if (total != null) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
          Text(
            text = total.label.uppercase(),
            style = FarmbridgeTextStyles.Label,
            color = colors.textSecondary,
          )
          Text(
            text = total.value,
            style = FarmbridgeTextStyles.Price,
            color = colors.text,
          )
          Text(
            text = mathLine,
            style = FarmbridgeTextStyles.BodySmall,
            color = colors.textSecondary,
          )
        }
      }

      Column(verticalArrangement = Arrangement.spacedBy(Space.One)) {
        HorizontalDivider(color = colors.border.copy(alpha = 0.7f))
        Box(modifier = Modifier.height(Space.Two))
        Text(summary.headline, style = FarmbridgeTextStyles.SmallBold, color = colors.text)
        if (summary.message.isNotBlank()) {
          Text(summary.message, style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
        }
      }
    }
  }

  val logisticsBlock: @Composable () -> Unit = {
    Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
      Text(
        text = if (elevateLogistics) "ACTION NEEDED" else "PICKUP & PAYOUT",
        style = FarmbridgeTextStyles.Label,
        color = colors.textSecondary,
      )
      FarmbridgeCard(verticalSpacing = Space.Four) {
        if (isOpen && deal.collectedOn.isNullOrBlank() && deal.dispatch != null) {
          DriverSection(driver = deal.dispatch)
          HorizontalDivider(color = colors.border.copy(alpha = 0.7f))
        }

        PickupAddressSection(
          deal = deal,
          addresses = addresses,
          onSavePickupLocation = onSavePickupLocation,
        )

        if (isOpen && deal.collectedOn.isNullOrBlank() && !deal.pickupScheduledOn.isNullOrBlank()) {
          RescheduleSection(
            deal = deal,
            onRequestReschedule = onRequestReschedule,
            onWithdrawReschedule = onWithdrawReschedule,
          )
        }

        if (!isCancelled) {
          HorizontalDivider(color = colors.border.copy(alpha = 0.7f))
          PayoutBankSection(
            deal = deal,
            bankAccounts = bankAccounts,
            onSaveDealBankAccount = onSaveDealBankAccount,
          )
        }
      }
    }
  }

  // 2. Action needed (elevated)
  if (elevateLogistics) logisticsBlock()

  // 3. Inspection & payments breakdown
  DealPaymentsSection(deal = deal)

  // 4. Progress timeline
  if (isOpen) {
    val steps = remember(deal) { dealTimelineSteps(deal) }
    Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
      Text("PROGRESS", style = FarmbridgeTextStyles.Label, color = colors.textSecondary)
      FarmbridgeCard(verticalSpacing = Space.Three) {
        DealTimelineView(steps = steps)
      }
    }
  }

  // 5. Pickup & payout (normal order)
  if (!elevateLogistics) logisticsBlock()

  // 6. Cocoa & terms
  Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
    Text("COCOA & TERMS", style = FarmbridgeTextStyles.Label, color = colors.textSecondary)
    FarmbridgeCard(verticalSpacing = Space.Three) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(Space.Two),
      ) {
        SpecCell("AGREED PRICE", "₹${formatPricePerKg(pricePerKg)}/kg", Modifier.weight(1f))
        SpecCell("$weightBasis WEIGHT", "$activeWeightQuintals qtl", Modifier.weight(1f))
      }
      val moisture = deal.dealMoisturePercent ?: deal.moisturePercent
      val beanCount = deal.dealBeanCountPer100g ?: deal.beanCountPer100g
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(Space.Two),
      ) {
        SpecCell("MOISTURE", "${formatPricePerKg(moisture)}%", Modifier.weight(1f))
        SpecCell("BEAN COUNT", "${formatPricePerKg(beanCount)}/100g", Modifier.weight(1f))
      }

      val rows = buildList {
        if (!deal.dealQuantityQuintals.isNullOrBlank() && !deal.dealQuantityKg.isNullOrBlank()) {
          add("Quoted weight" to "${deal.dealQuantityQuintals} qtl (${formatPricePerKg(deal.dealQuantityKg)} kg)")
        }
        if (!deal.collectedWeightQuintals.isNullOrBlank() && !deal.collectedWeightKg.isNullOrBlank()) {
          add("Collected weight" to "${deal.collectedWeightQuintals} qtl (${formatPricePerKg(deal.collectedWeightKg)} kg)")
        }
        if (!deal.acceptedWeightQuintals.isNullOrBlank() && !deal.acceptedWeightKg.isNullOrBlank()) {
          add("Accepted weight" to "${deal.acceptedWeightQuintals} qtl (${formatPricePerKg(deal.acceptedWeightKg)} kg)")
        }
        val ready = deal.dealReadyOn ?: deal.readyOn
        if (ready.isNotBlank()) add("Ready from" to formatDateForIndia(ready))
        if (!deal.acceptedAt.isNullOrBlank()) add("Accepted on" to formatTimestampDate(deal.acceptedAt))
      }
      Column {
        rows.forEachIndexed { idx, (label, value) ->
          Row(
            modifier = Modifier
              .fillMaxWidth()
              .padding(vertical = Space.Two),
            horizontalArrangement = Arrangement.SpaceBetween,
          ) {
            Text(label, style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
            Text(value, style = FarmbridgeTextStyles.SmallBold, color = colors.text)
          }
          if (idx < rows.lastIndex) {
            HorizontalDivider(color = colors.border.copy(alpha = 0.55f))
          }
        }
      }
    }
  }
}

@Composable
private fun DriverSection(driver: FarmerDispatch) {
  val colors = FarmbridgeThemeTokens.colors
  val context = LocalContext.current

  Column(verticalArrangement = Arrangement.spacedBy(Space.Three)) {
    Text("PICKUP DRIVER", style = FarmbridgeTextStyles.Label, color = colors.textSecondary)
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Row(
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(Space.Two),
        ) {
          Icon(
            imageVector = FarmbridgeIcons.LocalShipping,
            contentDescription = null,
            tint = colors.accent,
            modifier = Modifier.size(18.dp),
          )
          Text(driver.driverName, style = FarmbridgeTextStyles.SmallBold, color = colors.text)
          if (!driver.vehicleNumber.isNullOrBlank()) {
            Surface(
              shape = RoundedCornerShape(999.dp),
              color = colors.backgroundSubtle,
              border = BorderStroke(Space.Hairline, colors.border),
            ) {
              Text(
                text = driver.vehicleNumber,
                style = FarmbridgeTextStyles.Label,
                color = colors.textSecondary,
                modifier = Modifier.padding(horizontal = Space.Two, vertical = 2.dp),
              )
            }
          }
        }
        Text(
          text = formatIndianPhone(driver.driverPhoneNumber),
          style = FarmbridgeTextStyles.BodySmall,
          color = colors.textSecondary,
        )
      }

      Surface(
        shape = RoundedCornerShape(Radius.Control),
        color = colors.accentSoft,
        border = BorderStroke(1.dp, colors.accent),
        modifier = Modifier.clickable {
          val intent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:${driver.driverPhoneNumber}"))
          runCatching { context.startActivity(intent) }
        },
      ) {
        Row(
          modifier = Modifier.padding(horizontal = Space.Three, vertical = Space.Two),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
          Icon(Icons.Filled.Call, contentDescription = "Call driver", tint = colors.accent, modifier = Modifier.size(16.dp))
          Text("Call", style = FarmbridgeTextStyles.SmallBold, color = colors.accent)
        }
      }
    }

    if (driver.handoffVerified) {
      Surface(
        shape = RoundedCornerShape(Radius.Control),
        color = colors.accentCard,
        modifier = Modifier.fillMaxWidth(),
      ) {
        Column(
          modifier = Modifier.padding(Space.Three),
          verticalArrangement = Arrangement.spacedBy(Space.One),
        ) {
          Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Icon(Icons.Filled.Check, contentDescription = null, tint = colors.accent, modifier = Modifier.size(16.dp))
            Text(
              "Pickup code verified with ${driver.driverName}",
              style = FarmbridgeTextStyles.SmallBold,
              color = colors.accent,
            )
          }
          Text(
            "Waiting for the buying team to confirm your collected weight.",
            style = FarmbridgeTextStyles.BodySmall,
            color = colors.textSecondary,
          )
        }
      }
    } else if (!driver.handoffOtp.isNullOrBlank()) {
      Surface(
        shape = RoundedCornerShape(Radius.Control),
        color = colors.backgroundSubtle,
        border = BorderStroke(Space.Hairline, colors.border),
        modifier = Modifier.fillMaxWidth(),
      ) {
        Column(
          modifier = Modifier.padding(Space.Three),
          verticalArrangement = Arrangement.spacedBy(Space.One),
        ) {
          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
          ) {
            Text("PICKUP CODE", style = FarmbridgeTextStyles.Label, color = colors.textSecondary)
            Text(
              text = driver.handoffOtp.toCharArray().joinToString(" "),
              style = FarmbridgeTextStyles.Heading.copy(fontFamily = FontFamily.Monospace, letterSpacing = 2.sp),
              color = colors.text,
            )
          }
          Text(
            "Share this code with ${driver.driverName} after weighing your cocoa.",
            style = FarmbridgeTextStyles.BodySmall,
            color = colors.textSecondary,
          )
        }
      }
    }
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PickupAddressSection(
  deal: FarmerOffer,
  addresses: List<FarmerAddress>,
  onSavePickupLocation: suspend (SavePickupLocationRequest) -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  val editable = deal.dealStatus == "open" && deal.collectedOn.isNullOrBlank()
  var sheetOpen by remember { mutableStateOf(false) }

  Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Text("PICKUP ADDRESS", style = FarmbridgeTextStyles.Label, color = colors.textSecondary)
      if (editable) {
        Text(
          text = if (deal.pickupLocation.isNullOrBlank()) "Choose" else "Change",
          style = FarmbridgeTextStyles.SmallBold,
          color = colors.accent,
          modifier = Modifier.clickable { sheetOpen = true },
        )
      }
    }

    if (!deal.pickupLocation.isNullOrBlank()) {
      Row(
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(Space.Two),
      ) {
        Icon(Icons.Filled.Place, contentDescription = null, tint = colors.accent, modifier = Modifier.size(18.dp))
        Text(deal.pickupLocation, style = FarmbridgeTextStyles.Body, color = colors.text)
      }
    } else {
      Text(
        "No pickup address added yet. Choose a saved address or type directions for the driver.",
        style = FarmbridgeTextStyles.BodySmall,
        color = colors.warning,
      )
      if (editable) {
        FarmbridgeButton(
          label = "Choose pickup address",
          onClick = { sheetOpen = true },
        )
      }
    }
  }

  if (sheetOpen) {
    val scope = rememberCoroutineScope()
    var selectedId by remember { mutableStateOf(addresses.firstOrNull { it.address == deal.pickupLocation }?.id ?: addresses.firstOrNull()?.id) }
    var useCustom by remember { mutableStateOf(addresses.isEmpty()) }
    var customAddress by remember { mutableStateOf(deal.pickupLocation.orEmpty()) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    ModalBottomSheet(
      onDismissRequest = { if (!saving) sheetOpen = false },
      sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
      containerColor = colors.background,
    ) {
      Column(
        modifier = Modifier
          .fillMaxWidth()
          .verticalScroll(rememberScrollState())
          .navigationBarsPadding()
          .imePadding()
          .padding(horizontal = Space.Page, vertical = Space.Three),
        verticalArrangement = Arrangement.spacedBy(Space.Four),
      ) {
        Text("Pickup address", style = FarmbridgeTextStyles.Heading, color = colors.text)

        Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
          addresses.forEach { addr ->
            val selected = !useCustom && selectedId == addr.id
            DealSheetOption(
              title = addr.label,
              subtitle = addr.address,
              selected = selected,
              onClick = {
                useCustom = false
                selectedId = addr.id
                error = null
              },
            )
          }
          DealSheetOption(
            title = "Type another pickup address",
            subtitle = "Village, landmark, and directions",
            selected = useCustom,
            onClick = {
              useCustom = true
              error = null
            },
          )
        }

        if (useCustom) {
          FarmbridgeInputField(
            label = "PICKUP ADDRESS",
            value = customAddress,
            onValueChange = {
              customAddress = it.take(500)
              error = null
            },
            placeholder = "Village, landmark, and directions the driver can follow",
            singleLine = false,
            minLines = 3,
          )
        }

        FormErrorBanner(message = error)

        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.spacedBy(Space.Three),
        ) {
          FarmbridgeButton(
            label = "Cancel",
            outline = true,
            enabled = !saving,
            onClick = { sheetOpen = false },
            modifier = Modifier.weight(1f),
          )
          FarmbridgeButton(
            label = "Save address",
            loading = saving,
            onClick = {
              val req = if (useCustom) {
                val trimmed = customAddress.trim()
                if (trimmed.length < 5) {
                  error = "Enter the address with a landmark, at least 5 characters."
                  return@FarmbridgeButton
                }
                SavePickupLocationRequest(pickupLocation = trimmed)
              } else {
                val picked = addresses.firstOrNull { it.id == selectedId }
                if (picked == null) {
                  error = "Choose a pickup address."
                  return@FarmbridgeButton
                }
                SavePickupLocationRequest(
                  pickupLocation = picked.address,
                  pickupLatitude = picked.latitude,
                  pickupLongitude = picked.longitude,
                  pickupMapsUrl = picked.mapsUrl,
                )
              }
              scope.launch {
                saving = true
                error = null
                try {
                  onSavePickupLocation(req)
                  sheetOpen = false
                } catch (e: FarmbridgeApiException) {
                  error = e.message
                } finally {
                  saving = false
                }
              }
            },
            modifier = Modifier.weight(1f),
          )
        }
      }
    }
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun RescheduleSection(
  deal: FarmerOffer,
  onRequestReschedule: suspend (String, String?) -> Unit,
  onWithdrawReschedule: suspend () -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  val scope = rememberCoroutineScope()
  val req = deal.rescheduleRequest
  var sheetOpen by remember { mutableStateOf(false) }
  var withdrawing by remember { mutableStateOf(false) }
  var withdrawError by remember { mutableStateOf<String?>(null) }

  Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
    if (req?.status == "pending") {
      Surface(
        shape = RoundedCornerShape(Radius.Control),
        color = colors.backgroundSubtle,
        border = BorderStroke(Space.Hairline, colors.border),
        modifier = Modifier.fillMaxWidth(),
      ) {
        Column(
          modifier = Modifier.padding(Space.Three),
          verticalArrangement = Arrangement.spacedBy(Space.One),
        ) {
          Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.Two)) {
            Icon(FarmbridgeIcons.Calendar, contentDescription = null, tint = colors.accent, modifier = Modifier.size(16.dp))
            Text(
              "Reschedule requested for ${formatDateForIndia(req.requestedPickupDate)}",
              style = FarmbridgeTextStyles.SmallBold,
              color = colors.text,
            )
          }
          Text("Waiting for the buying team to confirm.", style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
          if (!req.reason.isNullOrBlank()) {
            Text("Your reason: ${req.reason}", style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
          }
          FieldErrorText(message = withdrawError)
          Text(
            text = if (withdrawing) "Withdrawing…" else "Withdraw request",
            style = FarmbridgeTextStyles.SmallBold,
            color = colors.danger,
            modifier = Modifier
              .clickable(enabled = !withdrawing) {
                scope.launch {
                  withdrawing = true
                  withdrawError = null
                  try {
                    onWithdrawReschedule()
                  } catch (e: FarmbridgeApiException) {
                    withdrawError = e.message
                  } finally {
                    withdrawing = false
                  }
                }
              }
              .padding(top = Space.One),
          )
        }
      }
    } else {
      if (req?.status == "declined" && req.currentPickupDate == deal.pickupScheduledOn) {
        Surface(
          shape = RoundedCornerShape(Radius.Control),
          color = colors.backgroundSubtle,
          border = BorderStroke(Space.Hairline, colors.border),
          modifier = Modifier.fillMaxWidth(),
        ) {
          Column(modifier = Modifier.padding(Space.Three), verticalArrangement = Arrangement.spacedBy(Space.One)) {
            Text(
              "Request for ${formatDateForIndia(req.requestedPickupDate)} was declined",
              style = FarmbridgeTextStyles.SmallBold,
              color = colors.text,
            )
            Text(
              req.adminNote ?: "Pickup stays on ${formatDateForIndia(deal.pickupScheduledOn)}.",
              style = FarmbridgeTextStyles.BodySmall,
              color = colors.textSecondary,
            )
          }
        }
      } else if (req?.status == "approved" && req.approvedPickupDate == deal.pickupScheduledOn) {
        Surface(
          shape = RoundedCornerShape(Radius.Control),
          color = colors.accentCard,
          modifier = Modifier.fillMaxWidth(),
        ) {
          Column(modifier = Modifier.padding(Space.Three), verticalArrangement = Arrangement.spacedBy(Space.One)) {
            Text(
              "Rescheduled to ${formatDateForIndia(req.approvedPickupDate!!)}",
              style = FarmbridgeTextStyles.SmallBold,
              color = colors.accent,
            )
            if (!req.adminNote.isNullOrBlank()) {
              Text(req.adminNote, style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
            }
          }
        }
      }

      Surface(
        shape = RoundedCornerShape(Radius.Control),
        color = colors.backgroundSubtle,
        border = BorderStroke(Space.Hairline, colors.border),
        modifier = Modifier
          .fillMaxWidth()
          .clickable { sheetOpen = true },
      ) {
        Row(
          modifier = Modifier.padding(horizontal = Space.Three, vertical = Space.Three),
          horizontalArrangement = Arrangement.Center,
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Icon(FarmbridgeIcons.Calendar, contentDescription = null, tint = colors.accent, modifier = Modifier.size(16.dp))
          Box(modifier = Modifier.width(Space.Two))
          Text("Request a different pickup date", style = FarmbridgeTextStyles.SmallBold, color = colors.accent)
        }
      }
    }
  }

  if (sheetOpen) {
    var requestedDate by remember { mutableStateOf("") }
    var reason by remember { mutableStateOf("") }
    var pickerOpen by remember { mutableStateOf(false) }
    var submitting by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val todayIso = remember { todayInIndia() }

    ModalBottomSheet(
      onDismissRequest = { if (!submitting) sheetOpen = false },
      sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
      containerColor = colors.background,
    ) {
      Column(
        modifier = Modifier
          .fillMaxWidth()
          .verticalScroll(rememberScrollState())
          .navigationBarsPadding()
          .imePadding()
          .padding(horizontal = Space.Page, vertical = Space.Three),
        verticalArrangement = Arrangement.spacedBy(Space.Four),
      ) {
        Column(verticalArrangement = Arrangement.spacedBy(Space.One)) {
          Text("Request new pickup date", style = FarmbridgeTextStyles.Heading, color = colors.text)
      val date = deal.pickupScheduledOn.orEmpty()
      Text(
        text = if (date.isNotBlank()) "Currently scheduled for ${formatDateForIndia(date)}." else "",
        style = FarmbridgeTextStyles.BodySmall,
        color = colors.textSecondary,
      )
        }

        Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
          Text("PREFERRED PICKUP DATE", style = FarmbridgeTextStyles.Label, color = colors.textSecondary)
          Surface(
            shape = RoundedCornerShape(Radius.Control),
            color = colors.backgroundElement,
            border = BorderStroke(1.dp, colors.border),
            modifier = Modifier
              .fillMaxWidth()
              .clickable { pickerOpen = true },
          ) {
            Row(
              modifier = Modifier.padding(horizontal = Space.Three, vertical = Space.Four),
              horizontalArrangement = Arrangement.SpaceBetween,
              verticalAlignment = Alignment.CenterVertically,
            ) {
              Text(
                text = if (requestedDate.isNotBlank()) formatDateForIndia(requestedDate) else "Choose a new date",
                style = FarmbridgeTextStyles.Body,
                color = if (requestedDate.isNotBlank()) colors.text else colors.textSecondary,
              )
              Icon(FarmbridgeIcons.Calendar, contentDescription = null, tint = colors.accent, modifier = Modifier.size(18.dp))
            }
          }
        }

        FarmbridgeInputField(
          label = "REASON (OPTIONAL)",
          value = reason,
          onValueChange = { reason = it.take(500) },
          placeholder = "e.g. Heavy rain today, cocoa needs one more day to dry",
          singleLine = false,
          minLines = 3,
        )

        FormErrorBanner(message = error)

        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.spacedBy(Space.Three),
        ) {
          FarmbridgeButton(
            label = "Cancel",
            outline = true,
            enabled = !submitting,
            onClick = { sheetOpen = false },
            modifier = Modifier.weight(1f),
          )
          FarmbridgeButton(
            label = "Send request",
            loading = submitting,
            onClick = {
              if (requestedDate.isBlank()) {
                error = "Choose the new pickup date you want."
                return@FarmbridgeButton
              }
              if (requestedDate < todayIso) {
                error = "Choose today or a later date."
                return@FarmbridgeButton
              }
              if (requestedDate == deal.pickupScheduledOn) {
                error = "That is already your scheduled pickup date. Pick a different date."
                return@FarmbridgeButton
              }
              scope.launch {
                submitting = true
                error = null
                try {
                  onRequestReschedule(requestedDate, reason.trim().ifEmpty { null })
                  sheetOpen = false
                } catch (e: FarmbridgeApiException) {
                  error = e.message
                } finally {
                  submitting = false
                }
              }
            },
            modifier = Modifier.weight(1f),
          )
        }
      }
    }

    if (pickerOpen) {
      val minEpochMs = remember(todayIso) {
        LocalDate.parse(todayIso).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
      }
      val pickerState = rememberDatePickerState(
        initialSelectedDateMillis = minEpochMs,
        selectableDates = object : SelectableDates {
          override fun isSelectableDate(utcTimeMillis: Long): Boolean = utcTimeMillis >= minEpochMs
        },
      )
      DatePickerDialog(
        onDismissRequest = { pickerOpen = false },
        confirmButton = {
          TextButton(
            onClick = {
              pickerState.selectedDateMillis?.let { ms ->
                requestedDate = Instant.ofEpochMilli(ms).atZone(ZoneOffset.UTC).toLocalDate().toString()
                error = null
              }
              pickerOpen = false
            },
          ) {
            Text("Choose", color = colors.accent, style = FarmbridgeTextStyles.SmallBold)
          }
        },
        dismissButton = {
          TextButton(onClick = { pickerOpen = false }) {
            Text("Cancel", color = colors.textSecondary, style = FarmbridgeTextStyles.SmallBold)
          }
        },
      ) {
        DatePicker(state = pickerState)
      }
    }
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PayoutBankSection(
  deal: FarmerOffer,
  bankAccounts: List<MaskedBankAccount>,
  onSaveDealBankAccount: suspend (String) -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  val paidNum = deal.paidAmount.toDoubleOrNull() ?: 0.0
  val editable = deal.dealStatus == "open" && paidNum <= 0.0 && bankAccounts.isNotEmpty()
  var sheetOpen by remember { mutableStateOf(false) }

  Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Text("PAID INTO", style = FarmbridgeTextStyles.Label, color = colors.textSecondary)
      if (editable) {
        Text(
          text = "Change",
          style = FarmbridgeTextStyles.SmallBold,
          color = colors.accent,
          modifier = Modifier.clickable { sheetOpen = true },
        )
      }
    }

    val acct = deal.bankAccount
    if (acct != null) {
      Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(
          text = bankAccountLine(acct.label, acct.accountNumberLast4),
          style = FarmbridgeTextStyles.SmallBold,
          color = colors.text,
        )
        if (!acct.upiId.isNullOrBlank()) {
          Text("UPI ${acct.upiId}", style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
        }
        if (acct.removed) {
          Text(
            "You removed this account from saved payment methods. Choose another before payment is sent.",
            style = FarmbridgeTextStyles.BodySmall,
            color = colors.warning,
          )
        }
      }
    } else {
      Text(
        "No payout account linked yet.",
        style = FarmbridgeTextStyles.BodySmall,
        color = colors.textSecondary,
      )
    }
  }

  if (sheetOpen) {
    val scope = rememberCoroutineScope()
    var selectedId by remember { mutableStateOf(deal.bankAccount?.id ?: bankAccounts.firstOrNull()?.id) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    ModalBottomSheet(
      onDismissRequest = { if (!saving) sheetOpen = false },
      sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
      containerColor = colors.background,
    ) {
      Column(
        modifier = Modifier
          .fillMaxWidth()
          .verticalScroll(rememberScrollState())
          .navigationBarsPadding()
          .padding(horizontal = Space.Page, vertical = Space.Three),
        verticalArrangement = Arrangement.spacedBy(Space.Four),
      ) {
        Text("Switch payout account", style = FarmbridgeTextStyles.Heading, color = colors.text)
        Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
          bankAccounts.forEach { account ->
            DealSheetOption(
              title = bankAccountLine(account.label, account.accountNumberLast4),
              subtitle = listOfNotNull(account.accountHolderName, account.bankName, account.ifsc).joinToString(" · "),
              selected = selectedId == account.id,
              onClick = {
                selectedId = account.id
                error = null
              },
            )
          }
        }
        FormErrorBanner(message = error)
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.spacedBy(Space.Three),
        ) {
          FarmbridgeButton(
            label = "Cancel",
            outline = true,
            enabled = !saving,
            onClick = { sheetOpen = false },
            modifier = Modifier.weight(1f),
          )
          FarmbridgeButton(
            label = "Use account",
            loading = saving,
            onClick = {
              val id = selectedId ?: return@FarmbridgeButton
              scope.launch {
                saving = true
                error = null
                try {
                  onSaveDealBankAccount(id)
                  sheetOpen = false
                } catch (e: FarmbridgeApiException) {
                  error = e.message
                } finally {
                  saving = false
                }
              }
            },
            modifier = Modifier.weight(1f),
          )
        }
      }
    }
  }
}

@Composable
private fun DealPaymentsSection(deal: FarmerOffer) {
  if (deal.payableAmount.isNullOrBlank()) return
  val colors = FarmbridgeThemeTokens.colors
  val partial = isPartlyAccepted(deal)
  val showBalance = deal.paymentStatus == "part_paid"
  val hasDetails = showBalance || partial || deal.payments.isNotEmpty()
  if (!hasDetails) return

  FarmbridgeCard(verticalSpacing = Space.Three) {
    Text(
      text = if (deal.payments.isNotEmpty()) "PAYMENTS" else "INSPECTION",
      style = FarmbridgeTextStyles.Label,
      color = colors.textSecondary,
    )

    if (partial && !deal.acceptedWeightQuintals.isNullOrBlank() && !deal.acceptedWeightKg.isNullOrBlank() &&
      !deal.collectedWeightQuintals.isNullOrBlank() && !deal.collectedWeightKg.isNullOrBlank()
    ) {
      Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text("Accepted", style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
        Text(
          "${formatQuantity(deal.acceptedWeightQuintals, deal.acceptedWeightKg)} of ${formatQuantity(deal.collectedWeightQuintals, deal.collectedWeightKg)}",
          style = FarmbridgeTextStyles.SmallBold,
          color = colors.text,
          textAlign = TextAlign.End,
        )
      }
    }

    if (showBalance) {
      Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text("Paid so far", style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
        Text(formatRupeeAmount(deal.paidAmount), style = FarmbridgeTextStyles.SmallBold, color = colors.accent)
      }
      if (!deal.outstandingAmount.isNullOrBlank() && (deal.outstandingAmount.toDoubleOrNull() ?: 0.0) > 0.0) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
          Text("Remaining", style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
          Text(formatRupeeAmount(deal.outstandingAmount), style = FarmbridgeTextStyles.SmallBold, color = colors.text)
        }
      }
    }

    if (partial && !deal.inspectionNotes.isNullOrBlank()) {
      Surface(
        shape = RoundedCornerShape(Radius.Control),
        color = colors.backgroundSubtle,
        border = BorderStroke(Space.Hairline, colors.border),
        modifier = Modifier.fillMaxWidth(),
      ) {
        Column(modifier = Modifier.padding(Space.Three), verticalArrangement = Arrangement.spacedBy(Space.One)) {
          Text("INSPECTION NOTE", style = FarmbridgeTextStyles.Label, color = colors.textSecondary)
          Text(deal.inspectionNotes, style = FarmbridgeTextStyles.BodySmall, color = colors.text)
        }
      }
    }

    if (deal.payments.isNotEmpty()) {
      Column {
        deal.payments.forEachIndexed { idx, payment ->
          Row(
            modifier = Modifier
              .fillMaxWidth()
              .padding(vertical = Space.Two),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
          ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
              Text(formatDateForIndia(payment.paidOn), style = FarmbridgeTextStyles.SmallBold, color = colors.text)
              val methodAndRef = buildString {
                append(paymentMethodLabel(payment.method))
                if (!payment.reference.isNullOrBlank()) append(" · Ref ${payment.reference}")
              }
              Text(methodAndRef, style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
            }
            Text(formatRupeeAmount(payment.amount), style = FarmbridgeTextStyles.Figure, color = colors.text)
          }
          if (idx < deal.payments.lastIndex) {
            HorizontalDivider(color = colors.border.copy(alpha = 0.6f))
          }
        }
      }
    }
  }
}

@Composable
private fun DealTimelineView(steps: List<DealTimelineStep>) {
  val colors = FarmbridgeThemeTokens.colors
  Column {
    steps.forEachIndexed { index, step ->
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(Space.Three),
        verticalAlignment = Alignment.Top,
      ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
          val dotBg = when (step.state) {
            TimelineState.DONE -> colors.accent
            TimelineState.CURRENT -> colors.accentSoft
            TimelineState.UPCOMING -> colors.backgroundSubtle
          }
          val dotBorder = when (step.state) {
            TimelineState.DONE -> colors.accent
            TimelineState.CURRENT -> colors.accent
            TimelineState.UPCOMING -> colors.border
          }
          Box(
            modifier = Modifier
              .size(22.dp)
              .clip(CircleShape)
              .background(dotBg)
              .border(1.5.dp, dotBorder, CircleShape),
            contentAlignment = Alignment.Center,
          ) {
            when (step.state) {
              TimelineState.DONE -> Icon(
                Icons.Filled.Check,
                contentDescription = null,
                tint = colors.accentText,
                modifier = Modifier.size(13.dp),
              )
              TimelineState.CURRENT -> Box(
                modifier = Modifier
                  .size(8.dp)
                  .background(colors.accent, CircleShape),
              )
              TimelineState.UPCOMING -> Unit
            }
          }
          if (index < steps.lastIndex) {
            Box(
              modifier = Modifier
                .width(2.dp)
                .height(30.dp)
                .background(if (step.state == TimelineState.DONE) colors.accent else colors.border),
            )
          }
        }

        Column(
          modifier = Modifier
            .weight(1f)
            .padding(bottom = if (index < steps.lastIndex) Space.Three else 0.dp),
          verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
          Text(
            text = step.title,
            style = FarmbridgeTextStyles.SmallBold,
            color = if (step.state == TimelineState.UPCOMING) colors.textSecondary else colors.text,
          )
          if (!step.detail.isNullOrBlank()) {
            Text(
              text = step.detail,
              style = FarmbridgeTextStyles.BodySmall,
              color = colors.textSecondary,
            )
          }
        }
      }
    }
  }
}

@Composable
private fun SpecCell(label: String, value: String, modifier: Modifier = Modifier) {
  val colors = FarmbridgeThemeTokens.colors
  Surface(
    modifier = modifier,
    shape = RoundedCornerShape(Radius.Control),
    color = colors.backgroundSubtle,
    border = BorderStroke(Space.Hairline, colors.border),
  ) {
    Column(
      modifier = Modifier.padding(horizontal = Space.Three, vertical = Space.Three),
      verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
      Text(label, style = FarmbridgeTextStyles.Label.copy(fontSize = 10.sp), color = colors.textSecondary)
      Text(value, style = FarmbridgeTextStyles.SmallBold, color = colors.text)
    }
  }
}

@Composable
private fun DealSheetOption(
  title: String,
  subtitle: String,
  selected: Boolean,
  onClick: () -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  Row(
    modifier = Modifier
      .fillMaxWidth()
      .clip(RoundedCornerShape(Radius.Control))
      .background(if (selected) colors.accentSoft.copy(alpha = 0.45f) else colors.backgroundElement)
      .border(
        width = if (selected) 1.5.dp else 1.dp,
        color = if (selected) colors.accent else colors.border,
        shape = RoundedCornerShape(Radius.Control),
      )
      .clickable(onClick = onClick)
      .padding(Space.Three),
    verticalAlignment = Alignment.Top,
    horizontalArrangement = Arrangement.spacedBy(Space.Two),
  ) {
    RadioButton(
      selected = selected,
      onClick = onClick,
      colors = RadioButtonDefaults.colors(selectedColor = colors.accent, unselectedColor = colors.textSecondary),
      modifier = Modifier.size(24.dp),
    )
    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
      Text(title, style = FarmbridgeTextStyles.SmallBold, color = colors.text)
      Text(subtitle, style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
    }
  }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 900)
@Composable
private fun DealDetailPreview() {
  FarmbridgeTheme(darkTheme = false) {
    DealDetailScreen(
      deal = FarmerOffer(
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
        acceptedAt = "2026-12-17T08:00:00Z",
        dealOfferedPricePerKg = "250",
        dealQuantityKg = "500",
        dealQuantityQuintals = "5",
        dealMoisturePercent = "7.5",
        dealBeanCountPer100g = "105",
        dealReadyOn = "2026-12-18",
        pickupLocation = "Near Ramalayam, Pedapadu, Eluru",
        pickupScheduledOn = "2026-12-18",
        dispatch = FarmerDispatch(
          driverName = "Ramesh Babu",
          driverPhoneNumber = "+919876543210",
          vehicleNumber = "AP37 AB 1234",
          handoffOtp = "4829",
          handoffVerified = false,
        ),
      ),
      addresses = emptyList(),
      bankAccounts = emptyList(),
      isLoading = false,
      isRefreshing = false,
      loadError = null,
      onBack = {},
      onRefresh = {},
      onSavePickupLocation = {},
      onRequestReschedule = { _, _ -> },
      onWithdrawReschedule = {},
      onSaveDealBankAccount = {},
    )
  }
}
