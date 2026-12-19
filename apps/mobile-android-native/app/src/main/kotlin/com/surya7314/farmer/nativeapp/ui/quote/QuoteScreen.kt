package com.surya7314.farmer.nativeapp.ui.quote

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Home
import androidx.compose.material3.AlertDialog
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
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.surya7314.farmer.nativeapp.data.DailyCocoaPrice
import com.surya7314.farmer.nativeapp.data.FarmerAddress
import com.surya7314.farmer.nativeapp.data.IfscBranch
import com.surya7314.farmer.nativeapp.data.MaskedBankAccount
import com.surya7314.farmer.nativeapp.domain.AddressDraft
import com.surya7314.farmer.nativeapp.domain.BankAccountDraft
import com.surya7314.farmer.nativeapp.domain.IFSC_REGEX
import com.surya7314.farmer.nativeapp.domain.PriceUnit
import com.surya7314.farmer.nativeapp.domain.QuoteDraft
import com.surya7314.farmer.nativeapp.domain.QuoteErrorKey
import com.surya7314.farmer.nativeapp.domain.formatDateForIndia
import com.surya7314.farmer.nativeapp.domain.formatIndianNumber
import com.surya7314.farmer.nativeapp.domain.formatRupees
import com.surya7314.farmer.nativeapp.domain.offerPriceFromBase
import com.surya7314.farmer.nativeapp.domain.validateAddressDraft
import com.surya7314.farmer.nativeapp.domain.validateBankAccountDraft
import com.surya7314.farmer.nativeapp.ui.components.AddressFormFields
import com.surya7314.farmer.nativeapp.ui.components.ChoiceChipRow
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeButton
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeCard
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeInputField
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeSegmentedToggle
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeStepProgress
import com.surya7314.farmer.nativeapp.ui.components.FieldErrorText
import com.surya7314.farmer.nativeapp.ui.components.FormErrorBanner
import com.surya7314.farmer.nativeapp.ui.components.SegmentOption
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTheme
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

private val QUANTITY_UNIT_OPTIONS = listOf(
  SegmentOption(PriceUnit.KG, "kg"),
  SegmentOption(PriceUnit.QUINTAL, "quintal"),
)

@Composable
fun QuoteRoute(
  viewModel: QuoteViewModel,
  onExit: () -> Unit,
  onSessionExpired: () -> Unit,
) {
  val uiState by viewModel.uiState.collectAsStateWithLifecycle()

  LaunchedEffect(uiState.isUnauthorized) {
    if (uiState.isUnauthorized) {
      onSessionExpired()
    }
  }

  var confirmingDiscard by remember { mutableStateOf(false) }
  val guardDiscard = uiState.dirty && !uiState.submitted && uiState.openQuote == null

  fun requestExit() {
    if (guardDiscard) confirmingDiscard = true else onExit()
  }

  BackHandler(enabled = guardDiscard) {
    confirmingDiscard = true
  }

  QuoteScreen(
    uiState = uiState,
    onBack = ::requestExit,
    onRetryLoad = viewModel::loadInitialData,
    onQuantityChanged = viewModel::onQuantityChanged,
    onUnitChanged = viewModel::onUnitChanged,
    onPriceChanged = viewModel::onPriceChanged,
    onMoistureChanged = viewModel::onMoistureChanged,
    onBeanCountChanged = viewModel::onBeanCountChanged,
    onReadyOnSelected = viewModel::onReadyOnSelected,
    onSelectSavedAddress = viewModel::onSelectSavedAddress,
    onCommitNewAddress = viewModel::onCommitNewAddress,
    onInlineNewAddressChanged = viewModel::onInlineNewAddressChanged,
    onSelectSavedBank = viewModel::onSelectSavedBank,
    onCommitNewBank = viewModel::onCommitNewBank,
    onInlineNewBankChanged = viewModel::onInlineNewBankChanged,
    onLookupIfsc = viewModel::lookupIfscForSheet,
    onGoToStep = viewModel::goToStep,
    onContinue = viewModel::continueFromStep,
    onSubmit = viewModel::submitQuote,
    onBackToHome = onExit,
  )

  if (confirmingDiscard) {
    val colors = FarmbridgeThemeTokens.colors
    AlertDialog(
      onDismissRequest = { confirmingDiscard = false },
      containerColor = colors.backgroundElement,
      titleContentColor = colors.text,
      textContentColor = colors.textSecondary,
      title = { Text("Discard this offer?", style = FarmbridgeTextStyles.Subtitle) },
      text = { Text("The details you entered will be lost.", style = FarmbridgeTextStyles.Body) },
      confirmButton = {
        TextButton(
          onClick = {
            confirmingDiscard = false
            onExit()
          },
        ) {
          Text("Discard", color = colors.danger, style = FarmbridgeTextStyles.SmallBold)
        }
      },
      dismissButton = {
        TextButton(onClick = { confirmingDiscard = false }) {
          Text("Keep editing", color = colors.accent, style = FarmbridgeTextStyles.SmallBold)
        }
      },
    )
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun QuoteScreen(
  uiState: QuoteUiState,
  onBack: () -> Unit,
  onRetryLoad: () -> Unit,
  onQuantityChanged: (String) -> Unit,
  onUnitChanged: (PriceUnit) -> Unit,
  onPriceChanged: (String) -> Unit,
  onMoistureChanged: (String) -> Unit,
  onBeanCountChanged: (String) -> Unit,
  onReadyOnSelected: (String) -> Unit,
  onSelectSavedAddress: (String) -> Unit,
  onCommitNewAddress: (AddressDraft) -> Unit,
  onInlineNewAddressChanged: (AddressDraft, QuoteErrorKey) -> Unit,
  onSelectSavedBank: (String) -> Unit,
  onCommitNewBank: (BankAccountDraft, IfscBranch?) -> Unit,
  onInlineNewBankChanged: (BankAccountDraft, QuoteErrorKey) -> Unit,
  onLookupIfsc: suspend (String) -> Result<IfscBranch?>,
  onGoToStep: (Int, Boolean) -> Unit,
  onContinue: () -> Unit,
  onSubmit: () -> Unit,
  onBackToHome: () -> Unit,
  modifier: Modifier = Modifier,
) {
  val colors = FarmbridgeThemeTokens.colors
  val scrollState = rememberScrollState()
  var datePickerOpen by remember { mutableStateOf(false) }
  var addressSheetOpen by remember { mutableStateOf(false) }
  var bankSheetOpen by remember { mutableStateOf(false) }

  LaunchedEffect(uiState.step) {
    scrollState.scrollTo(0)
  }

  val isRevising = uiState.revisingOfferId != null
  val inForm = !uiState.submitted && !uiState.isLoading && !uiState.revisingClosed && uiState.openQuote == null && uiState.price != null
  val title = when {
    uiState.submitted -> if (isRevising) "Quote updated." else "Quote submitted."
    !inForm -> if (isRevising) "Change your quote." else "Make an offer."
    uiState.step == QuoteUiState.STEP_REVIEW -> if (isRevising) "Check your changes." else "Check your quote."
    else -> QuoteUiState.STEP_TITLES.getOrElse(uiState.step) { "Make an offer." }
  }

  Column(
    modifier = modifier
      .fillMaxSize()
      .background(colors.background)
      .statusBarsPadding()
      .navigationBarsPadding()
      .imePadding()
      .verticalScroll(scrollState)
      .padding(horizontal = Space.Page, vertical = Space.Four),
    verticalArrangement = Arrangement.spacedBy(Space.Four),
  ) {
    if (!uiState.submitted) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(Space.Three),
      ) {
        IconButton(onClick = onBack, modifier = Modifier.size(36.dp)) {
          Icon(
            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
            contentDescription = "Go back",
            tint = colors.text,
          )
        }
        if (inForm && uiState.step != QuoteUiState.STEP_REVIEW) {
          FarmbridgeStepProgress(
            currentStep = uiState.step,
            totalSteps = QuoteUiState.QUESTION_STEP_COUNT,
            currentStepFraction = uiState.stepProgressFraction,
            modifier = Modifier.weight(1f),
          )
        }
      }

      Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
        if (!inForm) {
          Text(
            text = "SELL COCOA",
            style = FarmbridgeTextStyles.Label,
            color = colors.textSecondary,
          )
        }
        Text(
          text = title,
          style = FarmbridgeTextStyles.Display,
          color = colors.text,
        )
        if (!inForm || uiState.step == 0 || uiState.step == QuoteUiState.STEP_REVIEW) {
          Text(
            text = "Your offer stays open until the end of today.",
            style = FarmbridgeTextStyles.Body,
            color = colors.textSecondary,
          )
        }
      }
    }

    when {
      uiState.submitted -> {
        val rows = buildList {
          add("Quantity" to uiState.quantityLabel)
          add("Your price" to "₹${uiState.draft.offeredPricePerKg.trim()} per kg")
          if (uiState.hasEstimate) {
            add("Estimated value" to formatRupees(uiState.estimatedTotal))
          }
          if (uiState.draft.readyOn.isNotBlank()) {
            add("Ready on" to formatDateForIndia(uiState.draft.readyOn))
          }
        }
        QuoteConfirmedView(
          title = if (isRevising) "Quote updated!" else "Quote raised!",
          message = if (isRevising) {
            "Your changes are saved. The buying team will see them when they review your quote today."
          } else {
            "The buying team will review it today. You can follow it on Home."
          },
          rows = rows,
          onBackToHome = onBackToHome,
        )
      }

      uiState.isLoading -> {
        FarmbridgeCard {
          CircularProgressIndicator(
            modifier = Modifier.size(24.dp),
            strokeWidth = 2.5.dp,
            color = colors.accent,
          )
          Text(
            text = "Loading today's cocoa price…",
            style = FarmbridgeTextStyles.Body,
            color = colors.textSecondary,
          )
        }
      }

      uiState.loadError != null && uiState.price == null -> {
        FarmbridgeCard {
          Text(
            text = uiState.loadError,
            style = FarmbridgeTextStyles.Body,
            color = colors.textSecondary,
          )
          FarmbridgeButton(
            label = "Retry",
            outline = true,
            onClick = onRetryLoad,
          )
        }
      }

      uiState.openQuote != null -> {
        FarmbridgeCard {
          Text(
            text = "YOU ALREADY HAVE AN OPEN QUOTE",
            style = FarmbridgeTextStyles.Label,
            color = colors.textSecondary,
          )
          Text(
            text = "You can have one open quote at a time. Wait for the buying team to decide, or manage it in the main app.",
            style = FarmbridgeTextStyles.Body,
            color = colors.text,
          )
          FarmbridgeButton(
            label = "Back to Home",
            outline = true,
            onClick = onBackToHome,
          )
        }
      }

      uiState.price == null -> {
        FarmbridgeCard {
          Text(
            text = "NO PRICE PUBLISHED",
            style = FarmbridgeTextStyles.Label,
            color = colors.textSecondary,
          )
          Text(
            text = "The buying team has not published today's cocoa price yet. Check back later today.",
            style = FarmbridgeTextStyles.Body,
            color = colors.textSecondary,
          )
        }
      }

      else -> {
        AnimatedContent(
          targetState = uiState.step,
          transitionSpec = { fadeIn() togetherWith fadeOut() },
          label = "quote_step",
        ) { currentStep ->
          when (currentStep) {
            QuoteUiState.STEP_COCOA -> CocoaStepCard(
              uiState = uiState,
              onQuantityChanged = onQuantityChanged,
              onUnitChanged = onUnitChanged,
              onPriceChanged = onPriceChanged,
            )

            QuoteUiState.STEP_QUALITY -> QualityStepCard(
              uiState = uiState,
              onMoistureChanged = onMoistureChanged,
              onBeanCountChanged = onBeanCountChanged,
            )

            QuoteUiState.STEP_PICKUP -> PickupStepCard(
              uiState = uiState,
              onChooseToday = { onReadyOnSelected(uiState.todayIso) },
              onChooseTomorrow = { onReadyOnSelected(uiState.tomorrowIso) },
              onOpenDatePicker = { datePickerOpen = true },
              onOpenAddressSheet = { addressSheetOpen = true },
              onInlineAddressChanged = onInlineNewAddressChanged,
            )

            QuoteUiState.STEP_PAYMENT -> PaymentStepCard(
              uiState = uiState,
              onOpenBankSheet = { bankSheetOpen = true },
              onInlineBankChanged = onInlineNewBankChanged,
            )

            else -> ReviewStepContent(
              uiState = uiState,
              onChangeStep = { step -> onGoToStep(step, true) },
              onSubmit = onSubmit,
            )
          }
        }

        if (uiState.step != QuoteUiState.STEP_REVIEW) {
          Column(verticalArrangement = Arrangement.spacedBy(Space.Three)) {
            FormErrorBanner(message = uiState.formError)
            Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.spacedBy(Space.Three),
            ) {
              if (uiState.step > 0 && !uiState.returnToReview) {
                FarmbridgeButton(
                  label = "←  Back",
                  outline = true,
                  onClick = { onGoToStep(uiState.step - 1, false) },
                  modifier = Modifier.weight(1f),
                )
              }
              val nextLabel = when {
                uiState.returnToReview -> "Back to review"
                uiState.step == QuoteUiState.STEP_PAYMENT -> "Review  →"
                else -> "Next  →"
              }
              FarmbridgeButton(
                label = nextLabel,
                onClick = onContinue,
                modifier = Modifier.weight(2f),
              )
            }
          }
        }
      }
    }
  }

  if (datePickerOpen) {
    val minEpochMs = remember(uiState.todayIso) {
      LocalDate.parse(uiState.todayIso).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
    }
    val initialEpochMs = remember(uiState.draft.readyOn, minEpochMs) {
      val existing = runCatching {
        LocalDate.parse(uiState.draft.readyOn).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
      }.getOrNull()
      if (existing != null && existing >= minEpochMs) existing else minEpochMs
    }
    val pickerState = rememberDatePickerState(
      initialSelectedDateMillis = initialEpochMs,
      selectableDates = object : SelectableDates {
        override fun isSelectableDate(utcTimeMillis: Long): Boolean = utcTimeMillis >= minEpochMs
      },
    )
    DatePickerDialog(
      onDismissRequest = { datePickerOpen = false },
      confirmButton = {
        TextButton(
          onClick = {
            val selectedMs = pickerState.selectedDateMillis
            if (selectedMs != null) {
              val date = Instant.ofEpochMilli(selectedMs).atZone(ZoneOffset.UTC).toLocalDate()
              onReadyOnSelected(date.toString())
            }
            datePickerOpen = false
          },
        ) {
          Text("Choose", color = colors.accent, style = FarmbridgeTextStyles.SmallBold)
        }
      },
      dismissButton = {
        TextButton(onClick = { datePickerOpen = false }) {
          Text("Cancel", color = colors.textSecondary, style = FarmbridgeTextStyles.SmallBold)
        }
      },
    ) {
      DatePicker(state = pickerState)
    }
  }

  if (addressSheetOpen) {
    AddressPickerBottomSheet(
      addresses = uiState.addresses,
      selectedId = if (uiState.draft.useNewAddress) null else uiState.draft.selectedAddressId,
      initialUseNew = uiState.draft.useNewAddress,
      initialNewAddress = uiState.draft.newAddress,
      onDismiss = { addressSheetOpen = false },
      onSelectSaved = { id ->
        onSelectSavedAddress(id)
        addressSheetOpen = false
      },
      onCommitNew = { addr ->
        onCommitNewAddress(addr)
        addressSheetOpen = false
      },
    )
  }

  if (bankSheetOpen) {
    BankAccountPickerBottomSheet(
      accounts = uiState.bankAccounts,
      selectedId = if (uiState.draft.useNewBank) null else uiState.draft.selectedBankId,
      initialUseNew = uiState.draft.useNewBank,
      initialNewBank = uiState.draft.newBank,
      onLookupIfsc = onLookupIfsc,
      onDismiss = { bankSheetOpen = false },
      onSelectSaved = { id ->
        onSelectSavedBank(id)
        bankSheetOpen = false
      },
      onCommitNew = { bank, branch ->
        onCommitNewBank(bank, branch)
        bankSheetOpen = false
      },
    )
  }
}

@Composable
private fun CocoaStepCard(
  uiState: QuoteUiState,
  onQuantityChanged: (String) -> Unit,
  onUnitChanged: (PriceUnit) -> Unit,
  onPriceChanged: (String) -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  val baseOffer = uiState.price?.let { offerPriceFromBase(it.basePricePerKg) }.orEmpty()

  FarmbridgeCard {
    FarmbridgeInputField(
      label = "HOW MUCH COCOA?",
      value = uiState.draft.quantity,
      onValueChange = onQuantityChanged,
      placeholder = if (uiState.draft.quantityUnit == PriceUnit.QUINTAL) "e.g. 2.5" else "e.g. 250",
      unit = uiState.draft.quantityUnit.displayLabel,
      error = uiState.fieldErrors[QuoteErrorKey.QUANTITY],
      accessory = {
        FarmbridgeSegmentedToggle(
          options = QUANTITY_UNIT_OPTIONS,
          selectedValue = uiState.draft.quantityUnit,
          onSelect = onUnitChanged,
        )
      },
      keyboardOptions = KeyboardOptions(
        keyboardType = KeyboardType.Decimal,
        imeAction = ImeAction.Next,
      ),
    )

    FarmbridgeInputField(
      label = "YOUR PRICE",
      value = uiState.draft.offeredPricePerKg,
      onValueChange = onPriceChanged,
      placeholder = baseOffer,
      hint = if (baseOffer.isNotEmpty()) "Today's base: ₹$baseOffer/kg" else null,
      prefix = "₹",
      unit = "/kg",
      error = uiState.fieldErrors[QuoteErrorKey.OFFERED_PRICE_PER_KG],
      keyboardOptions = KeyboardOptions(
        keyboardType = KeyboardType.Decimal,
        imeAction = ImeAction.Done,
      ),
    )

    if (uiState.hasEstimate) {
      Column(
        modifier = Modifier
          .fillMaxWidth()
          .clip(RoundedCornerShape(Radius.Control))
          .background(colors.accentCard)
          .padding(Space.Three),
        verticalArrangement = Arrangement.spacedBy(Space.One),
      ) {
        Text(
          text = "ESTIMATED VALUE",
          style = FarmbridgeTextStyles.Label,
          color = colors.textSecondary,
        )
        Text(
          text = formatRupees(uiState.estimatedTotal),
          style = FarmbridgeTextStyles.Figure,
          color = colors.text,
        )
        Text(
          text = uiState.estimateWorking,
          style = FarmbridgeTextStyles.BodySmall,
          color = colors.textSecondary,
        )
      }
    }
  }
}

@Composable
private fun QualityStepCard(
  uiState: QuoteUiState,
  onMoistureChanged: (String) -> Unit,
  onBeanCountChanged: (String) -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  FarmbridgeCard {
    Text(
      text = if (uiState.qualityFromLastQuote) {
        "Filled in from your last quote. Change them if these beans are different."
      } else {
        "Check a sample of the beans you are selling. The buying team confirms these at pickup."
      },
      style = FarmbridgeTextStyles.Body,
      color = colors.textSecondary,
    )

    FarmbridgeInputField(
      label = "BEAN MOISTURE (%)",
      value = uiState.draft.moisturePercent,
      onValueChange = onMoistureChanged,
      placeholder = "e.g. 7.5",
      hint = "The reading from a moisture meter.",
      error = uiState.fieldErrors[QuoteErrorKey.MOISTURE_PERCENT],
      keyboardOptions = KeyboardOptions(
        keyboardType = KeyboardType.Decimal,
        imeAction = ImeAction.Next,
      ),
    )

    FarmbridgeInputField(
      label = "BEAN COUNT PER 100 G",
      value = uiState.draft.beanCountPer100g,
      onValueChange = onBeanCountChanged,
      placeholder = "e.g. 110",
      hint = "Weigh 100 g of beans and count them.",
      error = uiState.fieldErrors[QuoteErrorKey.BEAN_COUNT_PER_100G],
      keyboardOptions = KeyboardOptions(
        keyboardType = KeyboardType.Number,
        imeAction = ImeAction.Done,
      ),
    )
  }
}

@Composable
private fun PickupStepCard(
  uiState: QuoteUiState,
  onChooseToday: () -> Unit,
  onChooseTomorrow: () -> Unit,
  onOpenDatePicker: () -> Unit,
  onOpenAddressSheet: () -> Unit,
  onInlineAddressChanged: (AddressDraft, QuoteErrorKey) -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  val readyChoice = when (uiState.draft.readyOn) {
    uiState.todayIso -> "today"
    uiState.tomorrowIso -> "tomorrow"
    "" -> null
    else -> "other"
  }

  FarmbridgeCard {
    Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
      Text(
        text = "WHEN WILL IT BE READY?",
        style = FarmbridgeTextStyles.Label,
        color = colors.textSecondary,
      )
      ChoiceChipRow(
        options = listOf(
          SegmentOption("today", "Today"),
          SegmentOption("tomorrow", "Tomorrow"),
          SegmentOption(
            "other",
            if (readyChoice == "other") formatDateForIndia(uiState.draft.readyOn) else "Another day",
          ),
        ),
        selectedValue = readyChoice,
        onSelect = { choice ->
          when (choice) {
            "today" -> onChooseToday()
            "tomorrow" -> onChooseTomorrow()
            else -> onOpenDatePicker()
          }
        },
      )
      FieldErrorText(message = uiState.fieldErrors[QuoteErrorKey.READY_ON])
    }

    Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
      Text(
        text = "WHERE SHOULD WE COLLECT IT?",
        style = FarmbridgeTextStyles.Label,
        color = colors.textSecondary,
      )

      if (uiState.addresses.isEmpty()) {
        Text(
          text = "Add the address the driver should come to. We'll save it for next time.",
          style = FarmbridgeTextStyles.BodySmall,
          color = colors.textSecondary,
        )
        FieldErrorText(message = uiState.fieldErrors[QuoteErrorKey.PICKUP_ADDRESS])
        InlineAddressFields(
          value = uiState.draft.newAddress,
          errors = uiState.fieldErrors,
          onChange = onInlineAddressChanged,
        )
      } else {
        val usingNew = uiState.draft.useNewAddress
        val selected = uiState.selectedAddress
        val hasError = uiState.fieldErrors[QuoteErrorKey.PICKUP_ADDRESS] != null
        Surface(
          modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpenAddressSheet),
          shape = RoundedCornerShape(Radius.Control),
          color = colors.backgroundSubtle,
          border = BorderStroke(1.dp, if (hasError) colors.danger else colors.border),
        ) {
          Row(
            modifier = Modifier.padding(Space.Four),
            horizontalArrangement = Arrangement.spacedBy(Space.Three),
            verticalAlignment = Alignment.Top,
          ) {
            Icon(
              imageVector = Icons.Filled.Home,
              contentDescription = null,
              tint = colors.text,
              modifier = Modifier.padding(top = 2.dp),
            )
            Column(
              modifier = Modifier.weight(1f),
              verticalArrangement = Arrangement.spacedBy(Space.One),
            ) {
              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
              ) {
                Row(
                  verticalAlignment = Alignment.CenterVertically,
                  horizontalArrangement = Arrangement.spacedBy(Space.Two),
                  modifier = Modifier.weight(1f),
                ) {
                  Text(
                    text = if (usingNew) uiState.draft.newAddress.label.trim().ifEmpty { "New address" }
                    else selected?.label ?: "Choose address",
                    style = FarmbridgeTextStyles.SmallBold,
                    color = colors.text,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                  )
                  if (usingNew || selected?.isDefault == true) {
                    SmallTagBadge(text = if (usingNew) "NEW" else "DEFAULT")
                  }
                }
                Text(
                  text = "Change",
                  style = FarmbridgeTextStyles.SmallBold,
                  color = colors.accent,
                )
              }
              Text(
                text = if (usingNew) uiState.draft.newAddress.address.trim()
                else selected?.address ?: "Tap to pick where the driver should collect your cocoa.",
                style = FarmbridgeTextStyles.BodySmall,
                color = colors.textSecondary,
              )
              if (usingNew) {
                Text(
                  text = "Will be saved for future quotes.",
                  style = FarmbridgeTextStyles.BodySmall,
                  color = colors.accent,
                )
              }
            }
          }
        }
        FieldErrorText(message = uiState.fieldErrors[QuoteErrorKey.PICKUP_ADDRESS])
      }
    }
  }
}

@Composable
private fun PaymentStepCard(
  uiState: QuoteUiState,
  onOpenBankSheet: () -> Unit,
  onInlineBankChanged: (BankAccountDraft, QuoteErrorKey) -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  FarmbridgeCard {
    Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
      Text(
        text = "WHERE SHOULD WE PAY YOU?",
        style = FarmbridgeTextStyles.Label,
        color = colors.textSecondary,
      )

      if (uiState.bankAccounts.isEmpty()) {
        Text(
          text = "Add the bank account we should send your money to once your cocoa is collected and checked. We'll save it for next time.",
          style = FarmbridgeTextStyles.BodySmall,
          color = colors.textSecondary,
        )
        FieldErrorText(message = uiState.fieldErrors[QuoteErrorKey.BANK_ACCOUNT])
        InlineBankAccountFields(
          value = uiState.draft.newBank,
          ifscHint = uiState.ifscHint,
          errors = uiState.fieldErrors,
          onChange = onInlineBankChanged,
        )
      } else {
        val usingNew = uiState.draft.useNewBank
        val selected = uiState.selectedBank
        val hasError = uiState.fieldErrors[QuoteErrorKey.BANK_ACCOUNT] != null
        Surface(
          modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpenBankSheet),
          shape = RoundedCornerShape(Radius.Control),
          color = colors.backgroundSubtle,
          border = BorderStroke(1.dp, if (hasError) colors.danger else colors.border),
        ) {
          Row(
            modifier = Modifier.padding(Space.Four),
            horizontalArrangement = Arrangement.spacedBy(Space.Three),
            verticalAlignment = Alignment.Top,
          ) {
            Text(
              text = "₹",
              style = FarmbridgeTextStyles.Figure,
              color = colors.text,
              modifier = Modifier.padding(top = 1.dp),
            )
            Column(
              modifier = Modifier.weight(1f),
              verticalArrangement = Arrangement.spacedBy(Space.One),
            ) {
              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
              ) {
                Row(
                  verticalAlignment = Alignment.CenterVertically,
                  horizontalArrangement = Arrangement.spacedBy(Space.Two),
                  modifier = Modifier.weight(1f),
                ) {
                  Text(
                    text = if (usingNew) uiState.draft.newBank.label.trim().ifEmpty { "New account" }
                    else selected?.label ?: "Choose account",
                    style = FarmbridgeTextStyles.SmallBold,
                    color = colors.text,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                  )
                  if (usingNew || selected?.isDefault == true) {
                    SmallTagBadge(text = if (usingNew) "NEW" else "DEFAULT")
                  }
                }
                Text(
                  text = "Change",
                  style = FarmbridgeTextStyles.SmallBold,
                  color = colors.accent,
                )
              }

              if (usingNew) {
                Text(
                  text = uiState.draft.newBank.accountHolderName.trim(),
                  style = FarmbridgeTextStyles.BodySmall,
                  color = colors.textSecondary,
                )
                Text(
                  text = "XXXX ${uiState.draft.newBank.accountNumber.takeLast(4)} · ${uiState.draft.newBank.ifsc}",
                  style = FarmbridgeTextStyles.BodySmall,
                  color = colors.textSecondary,
                )
                if (uiState.draft.newBank.upiId.isNotBlank()) {
                  Text(
                    text = "UPI ${uiState.draft.newBank.upiId.trim()}",
                    style = FarmbridgeTextStyles.BodySmall,
                    color = colors.textSecondary,
                  )
                }
                Text(
                  text = "Will be saved for future quotes.",
                  style = FarmbridgeTextStyles.BodySmall,
                  color = colors.accent,
                )
              } else if (selected != null) {
                Text(
                  text = selected.accountHolderName,
                  style = FarmbridgeTextStyles.BodySmall,
                  color = colors.textSecondary,
                )
                Text(
                  text = "XXXX ${selected.accountNumberLast4}",
                  style = FarmbridgeTextStyles.BodySmall,
                  color = colors.textSecondary,
                )
                val bankAndIfsc = listOfNotNull(selected.bankName?.takeIf { it.isNotBlank() }, selected.ifsc)
                  .joinToString(" · ")
                Text(
                  text = bankAndIfsc,
                  style = FarmbridgeTextStyles.BodySmall,
                  color = colors.textSecondary,
                )
                if (!selected.upiId.isNullOrBlank()) {
                  Text(
                    text = "UPI ${selected.upiId}",
                    style = FarmbridgeTextStyles.BodySmall,
                    color = colors.textSecondary,
                  )
                }
              }
            }
          }
        }
        FieldErrorText(message = uiState.fieldErrors[QuoteErrorKey.BANK_ACCOUNT])
      }
    }
  }
}

@Composable
private fun ReviewStepContent(
  uiState: QuoteUiState,
  onChangeStep: (Int) -> Unit,
  onSubmit: () -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  Column(verticalArrangement = Arrangement.spacedBy(Space.Four)) {
    FarmbridgeCard {
      Column(
        modifier = Modifier
          .fillMaxWidth()
          .clip(RoundedCornerShape(Radius.Control))
          .background(colors.accentCard)
          .padding(Space.Four),
        verticalArrangement = Arrangement.spacedBy(Space.One),
      ) {
        Text(
          text = "ESTIMATED VALUE",
          style = FarmbridgeTextStyles.Label,
          color = colors.textSecondary,
        )
        Text(
          text = formatRupees(uiState.estimatedTotal),
          style = FarmbridgeTextStyles.Price,
          color = colors.text,
        )
        Text(
          text = "${formatIndianNumber(uiState.quantityKg, 0, 2)} kg × ₹${uiState.draft.offeredPricePerKg.trim()}/kg",
          style = FarmbridgeTextStyles.SmallBold,
          color = colors.text,
        )
        Text(
          text = "Final payout uses pickup weight.",
          style = FarmbridgeTextStyles.BodySmall,
          color = colors.textSecondary,
        )
      }

      ReviewSection(title = "COCOA", onChange = { onChangeStep(QuoteUiState.STEP_COCOA) }) {
        ReviewRow("Quantity", "${formatIndianNumber(uiState.quantityKg, 0, 2)} kg")
        ReviewRow("Price", "₹${uiState.draft.offeredPricePerKg.trim()} / kg")
      }

      ReviewSection(title = "QUALITY", onChange = { onChangeStep(QuoteUiState.STEP_QUALITY) }) {
        ReviewRow("Moisture", "${uiState.draft.moisturePercent.trim()}%")
        ReviewRow("Bean count", "${uiState.draft.beanCountPer100g.trim()} / 100 g")
      }

      ReviewSection(title = "PICKUP", onChange = { onChangeStep(QuoteUiState.STEP_PICKUP) }) {
        ReviewRow("Ready on", formatDateForIndia(uiState.draft.readyOn))
        ReviewRow("Address", uiState.pickupSummary)
        if (uiState.draft.useNewAddress) {
          Text(
            text = "Saved for next time.",
            style = FarmbridgeTextStyles.BodySmall,
            color = colors.textSecondary,
          )
        }
      }

      ReviewSection(title = "PAYOUT", onChange = { onChangeStep(QuoteUiState.STEP_PAYMENT) }) {
        ReviewRow("Account", uiState.bankSummary)
        if (uiState.draft.useNewBank) {
          Text(
            text = "Saved for next time.",
            style = FarmbridgeTextStyles.BodySmall,
            color = colors.textSecondary,
          )
        }
      }
    }

    Column(verticalArrangement = Arrangement.spacedBy(Space.Three)) {
      FormErrorBanner(message = uiState.formError)
      FarmbridgeButton(
        label = if (uiState.revisingOfferId != null) "Save changes" else "Submit quote",
        loading = uiState.submitting,
        onClick = onSubmit,
      )
    }
  }
}

@Composable
private fun ReviewSection(
  title: String,
  onChange: () -> Unit,
  content: @Composable ColumnScope.() -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  Column(verticalArrangement = Arrangement.spacedBy(Space.One)) {
    HorizontalDivider(color = colors.border.copy(alpha = 0.7f))
    Spacer(modifier = Modifier.size(Space.Two))
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Text(
        text = title,
        style = FarmbridgeTextStyles.Label,
        color = colors.textSecondary,
      )
      IconButton(onClick = onChange, modifier = Modifier.size(28.dp)) {
        Icon(
          imageVector = Icons.Filled.Edit,
          contentDescription = "Change ${title.lowercase()}",
          tint = colors.accent,
          modifier = Modifier.size(16.dp),
        )
      }
    }
    content()
  }
}

@Composable
private fun ReviewRow(label: String, value: String) {
  val colors = FarmbridgeThemeTokens.colors
  Row(
    modifier = Modifier
      .fillMaxWidth()
      .padding(vertical = Space.One),
    horizontalArrangement = Arrangement.SpaceBetween,
    verticalAlignment = Alignment.Top,
  ) {
    Text(
      text = label,
      style = FarmbridgeTextStyles.Body,
      color = colors.textSecondary,
    )
    Text(
      text = value,
      style = FarmbridgeTextStyles.SmallBold,
      color = colors.text,
      textAlign = TextAlign.End,
      modifier = Modifier.padding(start = Space.Three),
    )
  }
}

@Composable
private fun SmallTagBadge(text: String) {
  val colors = FarmbridgeThemeTokens.colors
  Box(
    modifier = Modifier
      .clip(RoundedCornerShape(Radius.Chip))
      .background(colors.accentSoft)
      .padding(horizontal = Space.Two, vertical = 2.dp),
  ) {
    Text(
      text = text,
      style = FarmbridgeTextStyles.Label,
      color = colors.text,
    )
  }
}

@Composable
private fun InlineAddressFields(
  value: AddressDraft,
  errors: Map<QuoteErrorKey, String>,
  onChange: (AddressDraft, QuoteErrorKey) -> Unit,
) {
  AddressFormFields(
    value = value,
    errors = errors,
    onChange = onChange,
  )
}

@Composable
private fun InlineBankAccountFields(
  value: BankAccountDraft,
  ifscHint: String,
  errors: Map<QuoteErrorKey, String>,
  onChange: (BankAccountDraft, QuoteErrorKey) -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  var hideAccountNumber by remember { mutableStateOf(true) }

  Column(verticalArrangement = Arrangement.spacedBy(Space.Three)) {
    FarmbridgeInputField(
      label = "NAME FOR THIS ACCOUNT",
      value = value.label,
      onValueChange = { onChange(value.copy(label = it.take(40)), QuoteErrorKey.BANK_LABEL) },
      placeholder = "e.g. SBI savings",
      error = errors[QuoteErrorKey.BANK_LABEL],
      keyboardOptions = KeyboardOptions(
        capitalization = KeyboardCapitalization.Words,
        imeAction = ImeAction.Next,
      ),
    )
    FarmbridgeInputField(
      label = "ACCOUNT HOLDER NAME",
      value = value.accountHolderName,
      onValueChange = { onChange(value.copy(accountHolderName = it.take(100)), QuoteErrorKey.BANK_HOLDER_NAME) },
      placeholder = "As printed on your passbook",
      error = errors[QuoteErrorKey.BANK_HOLDER_NAME],
      keyboardOptions = KeyboardOptions(
        capitalization = KeyboardCapitalization.Words,
        imeAction = ImeAction.Next,
      ),
    )
    FarmbridgeInputField(
      label = "ACCOUNT NUMBER",
      value = value.accountNumber,
      onValueChange = {
        onChange(value.copy(accountNumber = it.filter { ch -> ch.isDigit() }.take(18)), QuoteErrorKey.BANK_ACCOUNT_NUMBER)
      },
      placeholder = "000123456789",
      error = errors[QuoteErrorKey.BANK_ACCOUNT_NUMBER],
      visualTransformation = if (hideAccountNumber) PasswordVisualTransformation() else VisualTransformation.None,
      accessory = {
        Text(
          text = if (hideAccountNumber) "Show" else "Hide",
          style = FarmbridgeTextStyles.SmallBold,
          color = colors.accent,
          modifier = Modifier.clickable { hideAccountNumber = !hideAccountNumber },
        )
      },
      keyboardOptions = KeyboardOptions(
        keyboardType = KeyboardType.NumberPassword,
        imeAction = ImeAction.Next,
      ),
    )
    FarmbridgeInputField(
      label = "TYPE ACCOUNT NUMBER AGAIN",
      value = value.confirmAccountNumber,
      onValueChange = {
        onChange(
          value.copy(confirmAccountNumber = it.filter { ch -> ch.isDigit() }.take(18)),
          QuoteErrorKey.BANK_CONFIRM_ACCOUNT_NUMBER,
        )
      },
      placeholder = "Same number again",
      error = errors[QuoteErrorKey.BANK_CONFIRM_ACCOUNT_NUMBER],
      keyboardOptions = KeyboardOptions(
        keyboardType = KeyboardType.Number,
        imeAction = ImeAction.Next,
      ),
    )
    FarmbridgeInputField(
      label = "IFSC",
      value = value.ifsc,
      onValueChange = {
        val cleaned = it.uppercase().filter { ch -> ch in 'A'..'Z' || ch in '0'..'9' }.take(11)
        onChange(value.copy(ifsc = cleaned), QuoteErrorKey.BANK_IFSC)
      },
      placeholder = "SBIN0001234",
      hint = ifscHint,
      error = errors[QuoteErrorKey.BANK_IFSC],
      keyboardOptions = KeyboardOptions(
        capitalization = KeyboardCapitalization.Characters,
        imeAction = ImeAction.Next,
      ),
    )
    FarmbridgeInputField(
      label = "UPI ID (OPTIONAL)",
      value = value.upiId,
      onValueChange = { onChange(value.copy(upiId = it), QuoteErrorKey.BANK_UPI_ID) },
      placeholder = "9876543210@ybl",
      hint = "Find it in PhonePe, Google Pay or Paytm under your profile.",
      error = errors[QuoteErrorKey.BANK_UPI_ID],
      keyboardOptions = KeyboardOptions(
        keyboardType = KeyboardType.Email,
        imeAction = ImeAction.Done,
      ),
    )
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AddressPickerBottomSheet(
  addresses: List<FarmerAddress>,
  selectedId: String?,
  initialUseNew: Boolean,
  initialNewAddress: AddressDraft,
  onDismiss: () -> Unit,
  onSelectSaved: (String) -> Unit,
  onCommitNew: (AddressDraft) -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
  var draftUseNew by remember { mutableStateOf(initialUseNew) }
  var draftId by remember { mutableStateOf(selectedId ?: addresses.firstOrNull()?.id) }
  var draftNew by remember { mutableStateOf(if (initialUseNew) initialNewAddress else AddressDraft(label = "")) }
  var draftErrors by remember { mutableStateOf<Map<QuoteErrorKey, String>>(emptyMap()) }

  ModalBottomSheet(
    onDismissRequest = onDismiss,
    sheetState = sheetState,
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
        Text("Pickup address", style = FarmbridgeTextStyles.Heading, color = colors.text)
        Text(
          "Choose a saved address or add a new one for this quote.",
          style = FarmbridgeTextStyles.BodySmall,
          color = colors.textSecondary,
        )
      }

      Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
        addresses.forEach { address ->
          val isSelected = !draftUseNew && draftId == address.id
          SelectableSheetOption(
            title = address.label,
            subtitle = address.address,
            tag = if (address.isDefault) "DEFAULT" else null,
            selected = isSelected,
            onClick = {
              draftUseNew = false
              draftId = address.id
              draftErrors = emptyMap()
            },
          )
        }
        SelectableSheetOption(
          title = "Add a new address",
          subtitle = "Saved for future quotes too",
          tag = null,
          selected = draftUseNew,
          onClick = {
            draftUseNew = true
            draftErrors = emptyMap()
          },
        )
      }

      if (draftUseNew) {
        InlineAddressFields(
          value = draftNew,
          errors = draftErrors,
          onChange = { updated, cleared ->
            draftNew = updated
            draftErrors = draftErrors - cleared
          },
        )
      }

      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(Space.Three),
      ) {
        FarmbridgeButton(
          label = "Cancel",
          outline = true,
          onClick = onDismiss,
          modifier = Modifier.weight(1f),
        )
        FarmbridgeButton(
          label = "Use address",
          onClick = {
            if (draftUseNew) {
              val problems = validateAddressDraft(draftNew)
              if (problems.isNotEmpty()) {
                draftErrors = problems
                return@FarmbridgeButton
              }
              onCommitNew(draftNew)
            } else {
              val id = draftId ?: return@FarmbridgeButton
              onSelectSaved(id)
            }
          },
          modifier = Modifier.weight(1f),
        )
      }
    }
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun BankAccountPickerBottomSheet(
  accounts: List<MaskedBankAccount>,
  selectedId: String?,
  initialUseNew: Boolean,
  initialNewBank: BankAccountDraft,
  onLookupIfsc: suspend (String) -> Result<IfscBranch?>,
  onDismiss: () -> Unit,
  onSelectSaved: (String) -> Unit,
  onCommitNew: (BankAccountDraft, IfscBranch?) -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
  val canAddNew = accounts.size < QuoteUiState.MAX_BANK_ACCOUNTS
  var draftUseNew by remember { mutableStateOf(initialUseNew && canAddNew) }
  var draftId by remember { mutableStateOf(selectedId ?: accounts.firstOrNull()?.id) }
  var draftNew by remember { mutableStateOf(if (initialUseNew) initialNewBank else BankAccountDraft()) }
  var draftErrors by remember { mutableStateOf<Map<QuoteErrorKey, String>>(emptyMap()) }
  var sheetBranch by remember { mutableStateOf<IfscBranch?>(null) }
  var sheetIfscHint by remember { mutableStateOf("11 characters, printed on your passbook or cheque.") }

  LaunchedEffect(draftUseNew, draftNew.ifsc) {
    if (!draftUseNew || !IFSC_REGEX.matches(draftNew.ifsc)) {
      sheetBranch = null
      sheetIfscHint = "11 characters, printed on your passbook or cheque."
      return@LaunchedEffect
    }
    sheetIfscHint = "Finding your branch…"
    val result = onLookupIfsc(draftNew.ifsc)
    result.onSuccess { found ->
      sheetBranch = found
      sheetIfscHint = if (found != null) "${found.bank}, ${found.branch}"
      else "We couldn't find this IFSC. Check it on your passbook."
    }.onFailure {
      sheetBranch = null
      sheetIfscHint = "Couldn't look up this IFSC right now — you can still save."
    }
  }

  ModalBottomSheet(
    onDismissRequest = onDismiss,
    sheetState = sheetState,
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
        Text("Payout bank account", style = FarmbridgeTextStyles.Heading, color = colors.text)
        Text(
          "Choose where we should pay you once your cocoa is collected.",
          style = FarmbridgeTextStyles.BodySmall,
          color = colors.textSecondary,
        )
      }

      Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
        accounts.forEach { account ->
          val isSelected = !draftUseNew && draftId == account.id
          val detailLine = listOfNotNull(
            "XXXX ${account.accountNumberLast4}",
            account.bankName?.takeIf { it.isNotBlank() },
            account.ifsc,
          ).joinToString(" · ")
          SelectableSheetOption(
            title = account.label,
            subtitle = "${account.accountHolderName}\n$detailLine",
            tag = if (account.isDefault) "DEFAULT" else null,
            selected = isSelected,
            onClick = {
              draftUseNew = false
              draftId = account.id
              draftErrors = emptyMap()
            },
          )
        }
        if (canAddNew) {
          SelectableSheetOption(
            title = "Add a new bank account",
            subtitle = "Saved for future quotes too",
            tag = null,
            selected = draftUseNew,
            onClick = {
              draftUseNew = true
              draftErrors = emptyMap()
            },
          )
        } else {
          Text(
            text = "You have ${QuoteUiState.MAX_BANK_ACCOUNTS} saved accounts. Remove one in the main app to add another.",
            style = FarmbridgeTextStyles.BodySmall,
            color = colors.textSecondary,
          )
        }
      }

      if (draftUseNew) {
        InlineBankAccountFields(
          value = draftNew,
          ifscHint = sheetIfscHint,
          errors = draftErrors,
          onChange = { updated, cleared ->
            draftNew = updated
            draftErrors = draftErrors - cleared
          },
        )
      }

      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(Space.Three),
      ) {
        FarmbridgeButton(
          label = "Cancel",
          outline = true,
          onClick = onDismiss,
          modifier = Modifier.weight(1f),
        )
        FarmbridgeButton(
          label = "Use account",
          onClick = {
            if (draftUseNew) {
              val problems = validateBankAccountDraft(draftNew)
              if (problems.isNotEmpty()) {
                draftErrors = problems
                return@FarmbridgeButton
              }
              onCommitNew(draftNew, sheetBranch)
            } else {
              val id = draftId ?: return@FarmbridgeButton
              onSelectSaved(id)
            }
          },
          modifier = Modifier.weight(1f),
        )
      }
    }
  }
}

@Composable
private fun SelectableSheetOption(
  title: String,
  subtitle: String,
  tag: String?,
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
      colors = RadioButtonDefaults.colors(
        selectedColor = colors.accent,
        unselectedColor = colors.textSecondary,
      ),
      modifier = Modifier.size(24.dp),
    )
    Column(
      modifier = Modifier.weight(1f),
      verticalArrangement = Arrangement.spacedBy(Space.One),
    ) {
      Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(Space.Two),
      ) {
        Text(text = title, style = FarmbridgeTextStyles.SmallBold, color = colors.text)
        if (tag != null) SmallTagBadge(text = tag)
      }
      Text(text = subtitle, style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
    }
  }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 844)
@Composable
private fun QuoteStep0Preview() {
  FarmbridgeTheme(darkTheme = false) {
    QuoteScreen(
      uiState = QuoteUiState(
        isLoading = false,
        price = DailyCocoaPrice("2026-12-17", "245.5000", "24550.00"),
        draft = QuoteDraft(
          quantity = "2.5",
          quantityUnit = PriceUnit.QUINTAL,
          offeredPricePerKg = "250",
        ),
        step = 0,
      ),
      onBack = {},
      onRetryLoad = {},
      onQuantityChanged = {},
      onUnitChanged = {},
      onPriceChanged = {},
      onMoistureChanged = {},
      onBeanCountChanged = {},
      onReadyOnSelected = {},
      onSelectSavedAddress = {},
      onCommitNewAddress = {},
      onInlineNewAddressChanged = { _, _ -> },
      onSelectSavedBank = {},
      onCommitNewBank = { _, _ -> },
      onInlineNewBankChanged = { _, _ -> },
      onLookupIfsc = { Result.success(null) },
      onGoToStep = { _, _ -> },
      onContinue = {},
      onSubmit = {},
      onBackToHome = {},
    )
  }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 844)
@Composable
private fun QuoteReviewPreview() {
  FarmbridgeTheme(darkTheme = false) {
    QuoteScreen(
      uiState = QuoteUiState(
        isLoading = false,
        price = DailyCocoaPrice("2026-12-17", "245.5000", "24550.00"),
        addresses = listOf(FarmerAddress("a1", "Home", "Near Ramalayam, Pedapadu, Eluru", isDefault = true)),
        bankAccounts = listOf(
          MaskedBankAccount(
            id = "b1",
            label = "SBI savings",
            isDefault = true,
            accountHolderName = "K. Venkata Rao",
            accountNumberLast4 = "4321",
            ifsc = "SBIN0001234",
            bankName = "State Bank of India",
          ),
        ),
        draft = QuoteDraft(
          quantity = "2.5",
          quantityUnit = PriceUnit.QUINTAL,
          offeredPricePerKg = "250",
          moisturePercent = "7.5",
          beanCountPer100g = "110",
          readyOn = "2026-12-18",
          selectedAddressId = "a1",
          selectedBankId = "b1",
        ),
        step = QuoteUiState.STEP_REVIEW,
      ),
      onBack = {},
      onRetryLoad = {},
      onQuantityChanged = {},
      onUnitChanged = {},
      onPriceChanged = {},
      onMoistureChanged = {},
      onBeanCountChanged = {},
      onReadyOnSelected = {},
      onSelectSavedAddress = {},
      onCommitNewAddress = {},
      onInlineNewAddressChanged = { _, _ -> },
      onSelectSavedBank = {},
      onCommitNewBank = { _, _ -> },
      onInlineNewBankChanged = { _, _ -> },
      onLookupIfsc = { Result.success(null) },
      onGoToStep = { _, _ -> },
      onContinue = {},
      onSubmit = {},
      onBackToHome = {},
    )
  }
}
