package com.surya7314.farmer.nativeapp

import androidx.navigation3.runtime.NavKey
import kotlinx.serialization.Serializable

@Serializable data object WelcomeKey : NavKey

@Serializable data object SignInKey : NavKey

@Serializable data object FarmerTabsKey : NavKey

@Serializable data class QuoteKey(val initialUnit: String, val offerId: String? = null) : NavKey

@Serializable data object MyQuotesKey : NavKey

@Serializable data class PriceHistoryKey(val initialUnit: String) : NavKey

@Serializable data class DealDetailKey(val dealId: String) : NavKey

@Serializable data object ProfileKey : NavKey

@Serializable data object FarmDetailsKey : NavKey

@Serializable data object AddressesKey : NavKey

@Serializable data object PaymentMethodsKey : NavKey
