package com.surya7314.farmer.nativeapp.data

import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

data class FarmerDataSnapshot(
  val price: DailyCocoaPrice? = null,
  val priceLoaded: Boolean = false,
  val priceError: String? = null,
  val priceUpdatedAtMs: Long = 0L,
  val priceChangedAtMs: Long? = null,
  val offers: List<FarmerOffer> = emptyList(),
  val offersLoaded: Boolean = false,
  val offersError: String? = null,
  val addresses: List<FarmerAddress> = emptyList(),
  val addressesLoaded: Boolean = false,
  val addressesError: String? = null,
  val bankAccounts: List<MaskedBankAccount> = emptyList(),
  val bankAccountsLoaded: Boolean = false,
  val bankAccountsError: String? = null,
  val isRefreshing: Boolean = false,
  val unauthorized: Boolean = false,
)

/**
 * Lightweight session-scoped reactive cache shared across tabs and detail screens so navigating
 * between Home, Deals, My Quotes, Deal Detail, and Profile renders instantly without spinner flashes.
 */
class FarmerDataStore(
  private val apiClient: FarmbridgeApiClient,
) {
  private val _state = MutableStateFlow(FarmerDataSnapshot())
  val state: StateFlow<FarmerDataSnapshot> = _state.asStateFlow()

  private var priceSettledOnce = false
  private var lastKnownBasePrice: String? = null

  fun clear() {
    priceSettledOnce = false
    lastKnownBasePrice = null
    _state.value = FarmerDataSnapshot()
  }

  suspend fun refreshHome(manual: Boolean = false) {
    if (manual) _state.update { it.copy(isRefreshing = true) }
    try {
      coroutineScope {
        val priceJob = async { refreshTodayPrice() }
        val offersJob = async { refreshOffers() }
        priceJob.await()
        offersJob.await()
      }
    } finally {
      if (manual) _state.update { it.copy(isRefreshing = false) }
    }
  }

  suspend fun refreshTodayPrice() {
    try {
      val response = apiClient.getTodayPrice()
      val now = System.currentTimeMillis()
      val nextPrice = response.price
      val nextBase = nextPrice?.basePricePerKg
      val changed = priceSettledOnce && nextBase != null && nextBase != lastKnownBasePrice
      priceSettledOnce = true
      lastKnownBasePrice = nextBase
      _state.update {
        it.copy(
          price = nextPrice,
          priceLoaded = true,
          priceError = null,
          priceUpdatedAtMs = now,
          priceChangedAtMs = if (changed) now else it.priceChangedAtMs,
        )
      }
    } catch (e: FarmbridgeApiException) {
      if (e.isUnauthorized) {
        apiClient.clearLocalSession()
        _state.update { it.copy(unauthorized = true) }
      } else {
        _state.update { it.copy(priceError = e.message) }
      }
    }
  }

  suspend fun refreshOffers() {
    try {
      val response = apiClient.getMyOffers()
      _state.update {
        it.copy(
          offers = response.offers,
          offersLoaded = true,
          offersError = null,
        )
      }
    } catch (e: FarmbridgeApiException) {
      if (e.isUnauthorized) {
        apiClient.clearLocalSession()
        _state.update { it.copy(unauthorized = true) }
      } else {
        _state.update { it.copy(offersError = e.message) }
      }
    }
  }

  suspend fun refreshAddresses() {
    try {
      val response = apiClient.getAddresses()
      _state.update {
        it.copy(
          addresses = response.addresses,
          addressesLoaded = true,
          addressesError = null,
        )
      }
    } catch (e: FarmbridgeApiException) {
      if (e.isUnauthorized) {
        apiClient.clearLocalSession()
        _state.update { it.copy(unauthorized = true) }
      } else {
        _state.update { it.copy(addressesError = e.message) }
      }
    }
  }

  suspend fun refreshBankAccounts() {
    try {
      val response = apiClient.getBankAccounts()
      _state.update {
        it.copy(
          bankAccounts = response.accounts,
          bankAccountsLoaded = true,
          bankAccountsError = null,
        )
      }
    } catch (e: FarmbridgeApiException) {
      if (e.isUnauthorized) {
        apiClient.clearLocalSession()
        _state.update { it.copy(unauthorized = true) }
      } else {
        _state.update { it.copy(bankAccountsError = e.message) }
      }
    }
  }

  suspend fun refreshProfileDependencies() {
    coroutineScope {
      val addr = async { refreshAddresses() }
      val bank = async { refreshBankAccounts() }
      addr.await()
      bank.await()
    }
  }

  fun updateOfferInPlace(dealId: String, transform: (FarmerOffer) -> FarmerOffer) {
    _state.update { state ->
      state.copy(
        offers = state.offers.map { offer ->
          if (offer.dealId == dealId) transform(offer) else offer
        },
      )
    }
  }
}
