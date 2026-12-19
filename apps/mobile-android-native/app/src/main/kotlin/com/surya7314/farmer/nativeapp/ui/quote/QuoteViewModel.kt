package com.surya7314.farmer.nativeapp.ui.quote

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.surya7314.farmer.nativeapp.data.DailyCocoaPrice
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiClient
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiException
import com.surya7314.farmer.nativeapp.data.FarmerAddress
import com.surya7314.farmer.nativeapp.data.FarmerOffer
import com.surya7314.farmer.nativeapp.data.IfscBranch
import com.surya7314.farmer.nativeapp.data.MaskedBankAccount
import com.surya7314.farmer.nativeapp.data.NewBankDetailsRequest
import com.surya7314.farmer.nativeapp.data.NewPickupAddressRequest
import com.surya7314.farmer.nativeapp.data.SubmitQuoteRequest
import com.surya7314.farmer.nativeapp.domain.AddressDraft
import com.surya7314.farmer.nativeapp.domain.BankAccountDraft
import com.surya7314.farmer.nativeapp.domain.IFSC_REGEX
import com.surya7314.farmer.nativeapp.domain.PriceUnit
import com.surya7314.farmer.nativeapp.domain.QuoteDraft
import com.surya7314.farmer.nativeapp.domain.QuoteErrorKey
import com.surya7314.farmer.nativeapp.domain.bankAccountLine
import com.surya7314.farmer.nativeapp.domain.errorsForQuoteStep
import com.surya7314.farmer.nativeapp.domain.firstStepWithErrors
import com.surya7314.farmer.nativeapp.domain.formatIndianNumber
import com.surya7314.farmer.nativeapp.domain.formatPricePerKg
import com.surya7314.farmer.nativeapp.domain.mapApiFieldErrors
import com.surya7314.farmer.nativeapp.domain.offerPriceFromBase
import com.surya7314.farmer.nativeapp.domain.shiftDecimal
import com.surya7314.farmer.nativeapp.domain.todayInIndia
import com.surya7314.farmer.nativeapp.domain.tomorrowInIndia
import com.surya7314.farmer.nativeapp.domain.validateQuoteDraft
import java.time.Instant
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class QuoteUiState(
  val isLoading: Boolean = true,
  val loadError: String? = null,
  val revisingOfferId: String? = null,
  val revisingClosed: Boolean = false,
  val needsRevision: Boolean = false,
  val price: DailyCocoaPrice? = null,
  val openQuote: FarmerOffer? = null,
  val addresses: List<FarmerAddress> = emptyList(),
  val bankAccounts: List<MaskedBankAccount> = emptyList(),
  val draft: QuoteDraft = QuoteDraft(),
  val qualityFromLastQuote: Boolean = false,
  val step: Int = 0,
  val returnToReview: Boolean = false,
  val dirty: Boolean = false,
  val fieldErrors: Map<QuoteErrorKey, String> = emptyMap(),
  val formError: String? = null,
  val submitting: Boolean = false,
  val submitted: Boolean = false,
  val ifscLookupLoading: Boolean = false,
  val ifscBranch: IfscBranch? = null,
  val ifscNotFound: Boolean = false,
  val ifscError: Boolean = false,
  val isUnauthorized: Boolean = false,
) {
  val todayIso: String get() = todayInIndia()
  val tomorrowIso: String get() = tomorrowInIndia()

  val quantityKg: Double
    get() {
      val num = draft.quantity.trim().toDoubleOrNull() ?: return Double.NaN
      return if (draft.quantityUnit == PriceUnit.QUINTAL) num * 100.0 else num
    }

  val estimatedTotal: Double
    get() {
      val pricePerKg = draft.offeredPricePerKg.trim().toDoubleOrNull() ?: return Double.NaN
      return pricePerKg * quantityKg
    }

  val hasEstimate: Boolean get() = estimatedTotal.isFinite() && estimatedTotal > 0.0

  val quantityLabel: String
    get() {
      val qty = draft.quantity.trim()
      val word = when {
        draft.quantityUnit == PriceUnit.KG -> "kg"
        qty.toDoubleOrNull() == 1.0 -> "quintal"
        else -> "quintals"
      }
      return "$qty $word"
    }

  val estimateWorking: String
    get() {
      val kgText = "${formatIndianNumber(quantityKg, minDecimals = 0, maxDecimals = 2)} kg"
      val left = if (draft.quantityUnit == PriceUnit.QUINTAL) "$quantityLabel = $kgText" else kgText
      return "$left × ₹${draft.offeredPricePerKg.trim()}/kg"
    }

  val selectedAddress: FarmerAddress?
    get() = addresses.firstOrNull { it.id == draft.selectedAddressId }

  val selectedBank: MaskedBankAccount?
    get() = bankAccounts.firstOrNull { it.id == draft.selectedBankId }

  val pickupSummary: String
    get() = if (draft.useNewAddress) {
      val addr = draft.newAddress.address.trim()
      if (addr.isEmpty()) "Not set" else "${draft.newAddress.label.trim().ifEmpty { "New address" }} — $addr"
    } else {
      selectedAddress?.let { "${it.label} — ${it.address}" } ?: "Not set"
    }

  val bankSummary: String
    get() = if (draft.useNewBank) {
      val acct = draft.newBank.accountNumber.trim()
      if (acct.isEmpty()) "Not set"
      else "${draft.newBank.label.trim().ifEmpty { "New account" }} · XXXX ${acct.takeLast(4)}"
    } else {
      selectedBank?.let { bankAccountLine(it.label, it.accountNumberLast4) } ?: "Not set"
    }

  val ifscHint: String
    get() {
      val code = draft.newBank.ifsc
      if (!IFSC_REGEX.matches(code)) return "11 characters, printed on your passbook or cheque."
      return when {
        ifscLookupLoading -> "Finding your branch…"
        ifscBranch != null -> "${ifscBranch.bank}, ${ifscBranch.branch}"
        ifscNotFound -> "We couldn't find this IFSC. Check it on your passbook."
        ifscError -> "Couldn't look up this IFSC right now — you can still save."
        else -> "11 characters, printed on your passbook or cheque."
      }
    }

  val stepProgressFraction: Float
    get() {
      fun filled(s: String) = s.trim().isNotEmpty()
      val checks = when (step) {
        0 -> listOf(filled(draft.quantity), filled(draft.offeredPricePerKg))
        1 -> listOf(filled(draft.moisturePercent), filled(draft.beanCountPer100g))
        2 -> buildList {
          add(filled(draft.readyOn))
          if (draft.useNewAddress) {
            add(filled(draft.newAddress.label))
            add(filled(draft.newAddress.address))
          } else {
            add(selectedAddress != null)
          }
        }
        3 -> if (draft.useNewBank) {
          listOf(
            filled(draft.newBank.label),
            filled(draft.newBank.accountHolderName),
            filled(draft.newBank.accountNumber),
            filled(draft.newBank.confirmAccountNumber),
            filled(draft.newBank.ifsc),
          )
        } else {
          listOf(selectedBank != null)
        }
        else -> listOf(true)
      }
      return if (checks.isEmpty()) 1f else checks.count { it }.toFloat() / checks.size.toFloat()
    }

  companion object {
    const val STEP_COCOA = 0
    const val STEP_QUALITY = 1
    const val STEP_PICKUP = 2
    const val STEP_PAYMENT = 3
    const val STEP_REVIEW = 4
    const val QUESTION_STEP_COUNT = 4
    const val MAX_BANK_ACCOUNTS = 5
    val STEP_TITLES = listOf("Your cocoa.", "Bean quality.", "Pickup.", "Payment.")
  }
}

class QuoteViewModel(
  private val apiClient: FarmbridgeApiClient,
  initialUnit: PriceUnit,
  private val revisingOfferId: String? = null,
  private val onSubmittedSuccess: (suspend () -> Unit)? = null,
) : ViewModel() {

  private val _uiState = MutableStateFlow(
    QuoteUiState(
      revisingOfferId = revisingOfferId,
      draft = QuoteDraft(quantityUnit = initialUnit),
    ),
  )
  val uiState: StateFlow<QuoteUiState> = _uiState.asStateFlow()

  private var ifscJob: Job? = null

  init {
    loadInitialData()
  }

  fun loadInitialData() {
    viewModelScope.launch {
      _uiState.update { it.copy(isLoading = true, loadError = null) }
      try {
        val (todayRes, offersRes, addressesRes, bankRes) = coroutineScope {
          val p = async { apiClient.getTodayPrice() }
          val o = async { apiClient.getMyOffers() }
          val a = async { apiClient.getAddresses() }
          val b = async { apiClient.getBankAccounts() }
          Quadruple(p.await(), o.await(), a.await(), b.await())
        }

        val now = System.currentTimeMillis()
        val revisingQuote = revisingOfferId?.let { id -> offersRes.offers.firstOrNull { it.id == id } }
        val revisingClosed = revisingOfferId != null && (revisingQuote == null || !isOpenOffer(revisingQuote, now))
        val openQuote = if (revisingOfferId != null) null else offersRes.offers.firstOrNull { isOpenOffer(it, now) }
        val lastQuote = if (revisingOfferId != null) null else offersRes.offers.firstOrNull()
        val addresses = addressesRes.addresses
        val accounts = bankRes.accounts
        val price = todayRes.price

        val sourceQuote = revisingQuote ?: lastQuote
        val preferredAddress = sourceQuote?.offerPickupLocation?.let { loc ->
          addresses.firstOrNull { it.address == loc }
        } ?: addresses.firstOrNull { it.isDefault } ?: addresses.firstOrNull()

        val preferredBank = sourceQuote?.bankAccount?.id?.let { bankId ->
          accounts.firstOrNull { it.id == bankId }
        } ?: accounts.firstOrNull { it.isDefault } ?: accounts.firstOrNull()

        _uiState.update { state ->
          val nextDraft = if (revisingQuote != null && !revisingClosed) {
            val inQuintals = Regex("^\\d{1,7}(?:\\.\\d{1,2})?$").matches(revisingQuote.quantityQuintals)
            state.draft.copy(
              quantityUnit = if (inQuintals) PriceUnit.QUINTAL else PriceUnit.KG,
              quantity = if (inQuintals) revisingQuote.quantityQuintals else formatPricePerKg(revisingQuote.quantityKg),
              offeredPricePerKg = formatPricePerKg(revisingQuote.offeredPricePerKg),
              moisturePercent = formatPricePerKg(revisingQuote.moisturePercent),
              beanCountPer100g = formatPricePerKg(revisingQuote.beanCountPer100g),
              readyOn = revisingQuote.readyOn,
              useNewAddress = preferredAddress == null,
              selectedAddressId = preferredAddress?.id,
              useNewBank = preferredBank == null,
              selectedBankId = preferredBank?.id,
            )
          } else {
            state.draft.copy(
              offeredPricePerKg = state.draft.offeredPricePerKg.ifEmpty {
                price?.let { offerPriceFromBase(it.basePricePerKg) }.orEmpty()
              },
              moisturePercent = state.draft.moisturePercent.ifEmpty {
                lastQuote?.let { formatPricePerKg(it.moisturePercent) }.orEmpty()
              },
              beanCountPer100g = state.draft.beanCountPer100g.ifEmpty {
                lastQuote?.let { formatPricePerKg(it.beanCountPer100g) }.orEmpty()
              },
              useNewAddress = preferredAddress == null,
              selectedAddressId = preferredAddress?.id,
              useNewBank = preferredBank == null,
              selectedBankId = preferredBank?.id,
            )
          }
          val initialStep = when {
            revisingQuote != null && !revisingClosed && revisingQuote.status == "invalid_needs_revision" -> QuoteUiState.STEP_COCOA
            revisingQuote != null && !revisingClosed -> QuoteUiState.STEP_REVIEW
            else -> state.step
          }
          state.copy(
            isLoading = false,
            loadError = null,
            revisingClosed = revisingClosed,
            needsRevision = revisingQuote?.status == "invalid_needs_revision",
            price = price,
            openQuote = openQuote,
            addresses = addresses,
            bankAccounts = accounts,
            draft = nextDraft,
            step = initialStep,
            qualityFromLastQuote = revisingOfferId == null && lastQuote != null,
          )
        }
      } catch (e: FarmbridgeApiException) {
        if (e.isUnauthorized) {
          apiClient.clearLocalSession()
          _uiState.update { it.copy(isLoading = false, isUnauthorized = true) }
        } else {
          _uiState.update { it.copy(isLoading = false, loadError = e.message) }
        }
      }
    }
  }

  fun onQuantityChanged(value: String) {
    _uiState.update { state ->
      state.copy(
        draft = state.draft.copy(quantity = value),
        fieldErrors = state.fieldErrors - QuoteErrorKey.QUANTITY,
        formError = null,
        dirty = true,
      )
    }
  }

  fun onUnitChanged(unit: PriceUnit) {
    val current = _uiState.value
    if (unit == current.draft.quantityUnit) return
    val rawQty = current.draft.quantity.trim()
    if (rawQty.isEmpty()) {
      _uiState.update { it.copy(draft = it.draft.copy(quantityUnit = unit)) }
      return
    }
    val converted = shiftDecimal(rawQty, if (unit == PriceUnit.KG) 2 else -2)
    if (converted.isEmpty()) {
      _uiState.update { it.copy(draft = it.draft.copy(quantityUnit = unit)) }
      return
    }
    val tooManyQuintalDecimals = unit == PriceUnit.QUINTAL && Regex("\\.\\d{3,}$").containsMatchIn(converted)
    _uiState.update { state ->
      val nextErrors = state.fieldErrors.toMutableMap()
      if (tooManyQuintalDecimals) {
        nextErrors[QuoteErrorKey.QUANTITY] =
          "That is $converted quintals. Quintals take up to two decimals, so round it or switch back to kg."
      } else {
        nextErrors.remove(QuoteErrorKey.QUANTITY)
      }
      state.copy(
        draft = state.draft.copy(quantityUnit = unit, quantity = converted),
        fieldErrors = nextErrors,
        dirty = true,
      )
    }
  }

  fun onPriceChanged(value: String) {
    _uiState.update { state ->
      state.copy(
        draft = state.draft.copy(offeredPricePerKg = value),
        fieldErrors = state.fieldErrors - QuoteErrorKey.OFFERED_PRICE_PER_KG,
        formError = null,
        dirty = true,
      )
    }
  }

  fun onMoistureChanged(value: String) {
    _uiState.update { state ->
      state.copy(
        draft = state.draft.copy(moisturePercent = value),
        fieldErrors = state.fieldErrors - QuoteErrorKey.MOISTURE_PERCENT,
        formError = null,
        dirty = true,
      )
    }
  }

  fun onBeanCountChanged(value: String) {
    _uiState.update { state ->
      state.copy(
        draft = state.draft.copy(beanCountPer100g = value),
        fieldErrors = state.fieldErrors - QuoteErrorKey.BEAN_COUNT_PER_100G,
        formError = null,
        dirty = true,
      )
    }
  }

  fun onReadyOnSelected(isoDate: String) {
    _uiState.update { state ->
      state.copy(
        draft = state.draft.copy(readyOn = isoDate),
        fieldErrors = state.fieldErrors - QuoteErrorKey.READY_ON,
        formError = null,
        dirty = true,
      )
    }
  }

  fun onSelectSavedAddress(addressId: String) {
    _uiState.update { state ->
      state.copy(
        draft = state.draft.copy(useNewAddress = false, selectedAddressId = addressId),
        fieldErrors = state.fieldErrors - setOf(
          QuoteErrorKey.PICKUP_ADDRESS,
          QuoteErrorKey.ADDRESS_LABEL,
          QuoteErrorKey.ADDRESS_TEXT,
          QuoteErrorKey.ADDRESS_MAPS_URL,
        ),
        dirty = true,
      )
    }
  }

  fun onCommitNewAddress(address: AddressDraft) {
    _uiState.update { state ->
      state.copy(
        draft = state.draft.copy(useNewAddress = true, selectedAddressId = null, newAddress = address),
        fieldErrors = state.fieldErrors - setOf(
          QuoteErrorKey.PICKUP_ADDRESS,
          QuoteErrorKey.ADDRESS_LABEL,
          QuoteErrorKey.ADDRESS_TEXT,
          QuoteErrorKey.ADDRESS_MAPS_URL,
        ),
        dirty = true,
      )
    }
  }

  fun onInlineNewAddressChanged(updated: AddressDraft, clearedKey: QuoteErrorKey) {
    _uiState.update { state ->
      state.copy(
        draft = state.draft.copy(useNewAddress = true, newAddress = updated),
        fieldErrors = state.fieldErrors - clearedKey - QuoteErrorKey.PICKUP_ADDRESS,
        dirty = true,
      )
    }
  }

  fun onSelectSavedBank(bankId: String) {
    _uiState.update { state ->
      state.copy(
        draft = state.draft.copy(useNewBank = false, selectedBankId = bankId),
        fieldErrors = state.fieldErrors - BANK_ERROR_KEYS,
        dirty = true,
      )
    }
  }

  fun onCommitNewBank(bank: BankAccountDraft, branch: IfscBranch?) {
    _uiState.update { state ->
      state.copy(
        draft = state.draft.copy(useNewBank = true, selectedBankId = null, newBank = bank),
        ifscBranch = branch,
        fieldErrors = state.fieldErrors - BANK_ERROR_KEYS,
        dirty = true,
      )
    }
  }

  fun onInlineNewBankChanged(updated: BankAccountDraft, clearedKey: QuoteErrorKey) {
    val ifscChanged = updated.ifsc != _uiState.value.draft.newBank.ifsc
    _uiState.update { state ->
      state.copy(
        draft = state.draft.copy(useNewBank = true, newBank = updated),
        fieldErrors = state.fieldErrors - clearedKey - QuoteErrorKey.BANK_ACCOUNT,
        dirty = true,
      )
    }
    if (ifscChanged) {
      triggerIfscLookup(updated.ifsc)
    }
  }

  suspend fun lookupIfscForSheet(ifsc: String): Result<IfscBranch?> {
    return runCatching { apiClient.lookupIfsc(ifsc) }
  }

  private fun triggerIfscLookup(ifsc: String) {
    ifscJob?.cancel()
    if (!IFSC_REGEX.matches(ifsc)) {
      _uiState.update {
        it.copy(ifscLookupLoading = false, ifscBranch = null, ifscNotFound = false, ifscError = false)
      }
      return
    }
    ifscJob = viewModelScope.launch {
      _uiState.update {
        it.copy(ifscLookupLoading = true, ifscBranch = null, ifscNotFound = false, ifscError = false)
      }
      try {
        val branch = apiClient.lookupIfsc(ifsc)
        _uiState.update {
          it.copy(
            ifscLookupLoading = false,
            ifscBranch = branch,
            ifscNotFound = branch == null,
            ifscError = false,
          )
        }
      } catch (_: Exception) {
        _uiState.update {
          it.copy(ifscLookupLoading = false, ifscBranch = null, ifscNotFound = false, ifscError = true)
        }
      }
    }
  }

  fun goToStep(targetStep: Int, fromReview: Boolean = false) {
    _uiState.update {
      it.copy(
        step = targetStep,
        returnToReview = fromReview,
        formError = null,
      )
    }
  }

  fun continueFromStep() {
    val state = _uiState.value
    val allErrors = validateQuoteDraft(state.draft, state.price?.basePricePerKg, state.todayIso)
    val stepErrors = errorsForQuoteStep(allErrors, state.step)
    if (stepErrors.isNotEmpty()) {
      _uiState.update { it.copy(fieldErrors = stepErrors, formError = null) }
      return
    }

    if (state.returnToReview || state.revisingOfferId != null || state.step == QuoteUiState.STEP_PAYMENT) {
      openReview()
    } else {
      _uiState.update {
        it.copy(
          step = it.step + 1,
          fieldErrors = emptyMap(),
          formError = null,
        )
      }
    }
  }

  fun openReview() {
    val state = _uiState.value
    val allErrors = validateQuoteDraft(state.draft, state.price?.basePricePerKg, state.todayIso)
    val badStep = firstStepWithErrors(allErrors)
    if (badStep != null) {
      _uiState.update {
        it.copy(
          step = badStep,
          returnToReview = false,
          fieldErrors = errorsForQuoteStep(allErrors, badStep),
          formError = null,
        )
      }
      return
    }
    _uiState.update {
      it.copy(
        step = QuoteUiState.STEP_REVIEW,
        returnToReview = false,
        fieldErrors = emptyMap(),
        formError = null,
      )
    }
  }

  fun submitQuote() {
    val state = _uiState.value
    if (state.submitting) return
    val allErrors = validateQuoteDraft(state.draft, state.price?.basePricePerKg, state.todayIso)
    val badStep = firstStepWithErrors(allErrors)
    if (badStep != null) {
      _uiState.update {
        it.copy(
          step = badStep,
          returnToReview = false,
          fieldErrors = errorsForQuoteStep(allErrors, badStep),
          formError = null,
        )
      }
      return
    }

    val draft = state.draft
    val request = SubmitQuoteRequest(
      offeredPricePerKg = draft.offeredPricePerKg.trim(),
      quantity = draft.quantity.trim(),
      quantityUnit = draft.quantityUnit.apiValue,
      moisturePercent = draft.moisturePercent.trim().toDouble(),
      beanCountPer100g = draft.beanCountPer100g.trim().toDouble(),
      readyOn = draft.readyOn,
      pickupAddressId = if (draft.useNewAddress) null else draft.selectedAddressId,
      newPickupAddress = if (draft.useNewAddress) {
        val lat = draft.newAddress.latitude?.trim()?.ifEmpty { null }
        val lng = draft.newAddress.longitude?.trim()?.ifEmpty { null }
        NewPickupAddressRequest(
          label = draft.newAddress.label.trim(),
          address = draft.newAddress.address.trim(),
          latitude = if (lat != null && lng != null) lat else null,
          longitude = if (lat != null && lng != null) lng else null,
          mapsUrl = draft.newAddress.mapsUrl.trim().ifEmpty { null },
        )
      } else null,
      bankDetailId = if (draft.useNewBank) null else draft.selectedBankId,
      newBankDetails = if (draft.useNewBank) {
        NewBankDetailsRequest(
          label = draft.newBank.label.trim(),
          accountHolderName = draft.newBank.accountHolderName.trim(),
          accountNumber = draft.newBank.accountNumber.trim(),
          ifsc = draft.newBank.ifsc.trim(),
          bankName = state.ifscBranch?.bank?.trim()?.take(100),
          branchName = state.ifscBranch?.branch?.trim()?.take(100),
          upiId = draft.newBank.upiId.trim().ifEmpty { null },
        )
      } else null,
    )

    viewModelScope.launch {
      _uiState.update { it.copy(submitting = true, formError = null) }
      try {
        if (revisingOfferId != null) {
          apiClient.reviseQuote(revisingOfferId, request)
        } else {
          apiClient.submitQuote(request)
        }
        runCatching { onSubmittedSuccess?.invoke() }
        _uiState.update { it.copy(submitting = false, submitted = true, dirty = false) }
      } catch (e: FarmbridgeApiException) {
        if (e.isUnauthorized) {
          apiClient.clearLocalSession()
          _uiState.update { it.copy(submitting = false, isUnauthorized = true) }
          return@launch
        }

        // Rule from Expo app: a failed submit refreshes today's price so stale price rejections
        // immediately show the latest base price.
        val refreshedPrice = runCatching { apiClient.getTodayPrice().price }.getOrNull()

        val mappedFields = mapApiFieldErrors(e.fields).toMutableMap()
        if (e.statusCode == 422 && QuoteErrorKey.OFFERED_PRICE_PER_KG !in mappedFields) {
          val minBase = e.basePricePerKg ?: refreshedPrice?.basePricePerKg
          mappedFields[QuoteErrorKey.OFFERED_PRICE_PER_KG] = if (minBase != null) {
            "Your price must be at least ₹${offerPriceFromBase(minBase)} per kg (today's base price)."
          } else {
            e.message
          }
        }

        val badFieldStep = firstStepWithErrors(mappedFields)
        _uiState.update { current ->
          current.copy(
            submitting = false,
            price = refreshedPrice ?: current.price,
            step = badFieldStep ?: current.step,
            returnToReview = if (badFieldStep != null) false else current.returnToReview,
            fieldErrors = if (badFieldStep != null) errorsForQuoteStep(mappedFields, badFieldStep) else emptyMap(),
            formError = if (badFieldStep == null) e.message else null,
          )
        }
      }
    }
  }

  private fun isOpenOffer(offer: FarmerOffer, nowMs: Long): Boolean {
    if (offer.status != "pending" && offer.status != "invalid_needs_revision") return false
    val expiresMs = try {
      Instant.parse(offer.expiresAt).toEpochMilli()
    } catch (_: Exception) {
      return true
    }
    return expiresMs > nowMs
  }

  private data class Quadruple<A, B, C, D>(val first: A, val second: B, val third: C, val fourth: D)

  companion object {
    private val BANK_ERROR_KEYS = setOf(
      QuoteErrorKey.BANK_ACCOUNT,
      QuoteErrorKey.BANK_LABEL,
      QuoteErrorKey.BANK_HOLDER_NAME,
      QuoteErrorKey.BANK_ACCOUNT_NUMBER,
      QuoteErrorKey.BANK_CONFIRM_ACCOUNT_NUMBER,
      QuoteErrorKey.BANK_IFSC,
      QuoteErrorKey.BANK_UPI_ID,
    )

    fun factory(
      apiClient: FarmbridgeApiClient,
      initialUnit: PriceUnit,
      revisingOfferId: String? = null,
      onSubmittedSuccess: (suspend () -> Unit)? = null,
    ): ViewModelProvider.Factory =
      object : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
          return QuoteViewModel(apiClient, initialUnit, revisingOfferId, onSubmittedSuccess) as T
        }
      }
  }
}
