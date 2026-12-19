package com.surya7314.farmer.nativeapp.ui.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.surya7314.farmer.nativeapp.data.DailyCocoaPrice
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiClient
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiException
import com.surya7314.farmer.nativeapp.data.FarmerOffer
import com.surya7314.farmer.nativeapp.domain.PriceUnit
import java.time.Instant
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class HomeUiState(
  val unit: PriceUnit = PriceUnit.KG,
  val price: DailyCocoaPrice? = null,
  val openQuote: FarmerOffer? = null,
  val isInitialLoading: Boolean = true,
  val isRefreshing: Boolean = false,
  val priceError: String? = null,
  val lastUpdatedAtMs: Long = 0L,
  val priceChangedAtMs: Long? = null,
  val isUnauthorized: Boolean = false,
)

class HomeViewModel(
  private val apiClient: FarmbridgeApiClient,
) : ViewModel() {

  private val _uiState = MutableStateFlow(HomeUiState())
  val uiState: StateFlow<HomeUiState> = _uiState.asStateFlow()

  private var settledOnce = false
  private var lastKnownBasePrice: String? = null

  fun onUnitSelected(unit: PriceUnit) {
    _uiState.update { it.copy(unit = unit) }
  }

  fun refresh(manual: Boolean = false) {
    viewModelScope.launch {
      _uiState.update {
        it.copy(
          isRefreshing = manual || !it.isInitialLoading,
        )
      }
      try {
        val (todayResponse, offersResponse) = coroutineScope {
          val priceDeferred = async { apiClient.getTodayPrice() }
          val offersDeferred = async { runCatching { apiClient.getMyOffers() }.getOrNull() }
          priceDeferred.await() to offersDeferred.await()
        }

        val now = System.currentTimeMillis()
        val nextPrice = todayResponse.price
        val nextBase = nextPrice?.basePricePerKg
        val changed = settledOnce && nextBase != null && nextBase != lastKnownBasePrice
        settledOnce = true
        lastKnownBasePrice = nextBase

        val openQuote = offersResponse?.offers?.firstOrNull { isOpenOffer(it, now) }

        _uiState.update { state ->
          state.copy(
            price = nextPrice,
            openQuote = openQuote,
            isInitialLoading = false,
            isRefreshing = false,
            priceError = null,
            lastUpdatedAtMs = now,
            priceChangedAtMs = if (changed) now else state.priceChangedAtMs,
          )
        }
      } catch (e: FarmbridgeApiException) {
        if (e.isUnauthorized) {
          apiClient.clearLocalSession()
          _uiState.update {
            it.copy(
              isInitialLoading = false,
              isRefreshing = false,
              isUnauthorized = true,
            )
          }
        } else {
          _uiState.update {
            it.copy(
              isInitialLoading = false,
              isRefreshing = false,
              priceError = e.message,
            )
          }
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

  companion object {
    const val POLL_INTERVAL_MS = 60_000L

    fun factory(apiClient: FarmbridgeApiClient): ViewModelProvider.Factory =
      object : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
          return HomeViewModel(apiClient) as T
        }
      }
  }
}
