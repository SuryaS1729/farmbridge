package com.surya7314.farmer.nativeapp.domain

import java.math.BigDecimal
import java.net.URI

val IFSC_REGEX = Regex("^[A-Z]{4}0[A-Z0-9]{6}$")
private val UPI_REGEX = Regex("^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.]{1,63}$")
private val ACCOUNT_NUMBER_REGEX = Regex("^\\d{9,18}$")
private val QUINTAL_QTY_REGEX = Regex("^\\d{1,7}(?:\\.\\d{1,2})?$")
private val KG_QTY_REGEX = Regex("^\\d{1,9}(?:\\.\\d{1,3})?$")
private val OFFER_PRICE_REGEX = Regex("^\\d{1,10}(?:\\.\\d{1,2})?$")
private val MOISTURE_REGEX = Regex("^\\d{1,3}(?:\\.\\d{1,2})?$")
private val BEAN_COUNT_REGEX = Regex("^\\d{1,5}(?:\\.\\d{1,2})?$")

private val ALLOWED_MAPS_HOSTS = setOf(
  "maps.google.com",
  "www.google.com",
  "google.com",
  "maps.app.goo.gl",
  "goo.gl",
)

enum class QuoteErrorKey {
  QUANTITY,
  OFFERED_PRICE_PER_KG,
  MOISTURE_PERCENT,
  BEAN_COUNT_PER_100G,
  READY_ON,
  PICKUP_ADDRESS,
  ADDRESS_LABEL,
  ADDRESS_TEXT,
  ADDRESS_MAPS_URL,
  BANK_ACCOUNT,
  BANK_LABEL,
  BANK_HOLDER_NAME,
  BANK_ACCOUNT_NUMBER,
  BANK_CONFIRM_ACCOUNT_NUMBER,
  BANK_IFSC,
  BANK_UPI_ID,
}

data class AddressDraft(
  val label: String = "Home",
  val address: String = "",
  val latitude: String? = null,
  val longitude: String? = null,
  val mapsUrl: String = "",
)

data class BankAccountDraft(
  val label: String = "",
  val accountHolderName: String = "",
  val accountNumber: String = "",
  val confirmAccountNumber: String = "",
  val ifsc: String = "",
  val upiId: String = "",
)

data class QuoteDraft(
  val quantity: String = "",
  val quantityUnit: PriceUnit = PriceUnit.QUINTAL,
  val offeredPricePerKg: String = "",
  val moisturePercent: String = "",
  val beanCountPer100g: String = "",
  val readyOn: String = "",
  val useNewAddress: Boolean = false,
  val selectedAddressId: String? = null,
  val newAddress: AddressDraft = AddressDraft(),
  val useNewBank: Boolean = false,
  val selectedBankId: String? = null,
  val newBank: BankAccountDraft = BankAccountDraft(),
)

val QUOTE_STEP_KEYS: List<Set<QuoteErrorKey>> = listOf(
  setOf(QuoteErrorKey.QUANTITY, QuoteErrorKey.OFFERED_PRICE_PER_KG),
  setOf(QuoteErrorKey.MOISTURE_PERCENT, QuoteErrorKey.BEAN_COUNT_PER_100G),
  setOf(
    QuoteErrorKey.READY_ON,
    QuoteErrorKey.PICKUP_ADDRESS,
    QuoteErrorKey.ADDRESS_LABEL,
    QuoteErrorKey.ADDRESS_TEXT,
    QuoteErrorKey.ADDRESS_MAPS_URL,
  ),
  setOf(
    QuoteErrorKey.BANK_ACCOUNT,
    QuoteErrorKey.BANK_LABEL,
    QuoteErrorKey.BANK_HOLDER_NAME,
    QuoteErrorKey.BANK_ACCOUNT_NUMBER,
    QuoteErrorKey.BANK_CONFIRM_ACCOUNT_NUMBER,
    QuoteErrorKey.BANK_IFSC,
    QuoteErrorKey.BANK_UPI_ID,
  ),
)

fun isValidGoogleMapsUrl(value: String): Boolean {
  val uri = try {
    URI(value)
  } catch (_: Exception) {
    return false
  }
  val scheme = uri.scheme?.lowercase() ?: return false
  if (scheme != "https" && scheme != "http") return false
  val host = uri.host?.lowercase() ?: return false
  if (host !in ALLOWED_MAPS_HOSTS) return false
  val path = uri.rawPath.orEmpty()
  if (host == "www.google.com" || host == "google.com" || host == "goo.gl") {
    return path.startsWith("/maps")
  }
  return true
}

fun validateAddressDraft(draft: AddressDraft): Map<QuoteErrorKey, String> {
  val errors = linkedMapOf<QuoteErrorKey, String>()
  val label = draft.label.trim()
  val address = draft.address.trim()
  val mapsUrl = draft.mapsUrl.trim()

  if (label.isEmpty()) {
    errors[QuoteErrorKey.ADDRESS_LABEL] = "Give this address a short name, like Home."
  } else if (label.length > 40) {
    errors[QuoteErrorKey.ADDRESS_LABEL] = "Keep the address name to 40 characters or fewer."
  }

  if (address.length < 5) {
    errors[QuoteErrorKey.ADDRESS_TEXT] = "Enter the address with a landmark, at least 5 characters."
  } else if (address.length > 500) {
    errors[QuoteErrorKey.ADDRESS_TEXT] = "Keep the address to 500 characters or fewer."
  }

  if (mapsUrl.isNotEmpty() && (mapsUrl.length < 10 || mapsUrl.length > 500 || !isValidGoogleMapsUrl(mapsUrl))) {
    errors[QuoteErrorKey.ADDRESS_MAPS_URL] = "Paste a valid Google Maps link (e.g. https://maps.app.goo.gl/...)."
  }
  return errors
}

fun validateBankAccountDraft(draft: BankAccountDraft): Map<QuoteErrorKey, String> {
  val errors = linkedMapOf<QuoteErrorKey, String>()
  val label = draft.label.trim()
  val holder = draft.accountHolderName.trim()
  val upi = draft.upiId.trim()

  if (label.isEmpty()) {
    errors[QuoteErrorKey.BANK_LABEL] = "Give this account a short name, like SBI savings."
  } else if (label.length > 40) {
    errors[QuoteErrorKey.BANK_LABEL] = "Keep the name to 40 characters or fewer."
  }

  if (holder.length < 2) {
    errors[QuoteErrorKey.BANK_HOLDER_NAME] = "Enter the name exactly as it appears on the bank account."
  } else if (holder.length > 100) {
    errors[QuoteErrorKey.BANK_HOLDER_NAME] = "Keep the name to 100 characters or fewer."
  }

  if (!ACCOUNT_NUMBER_REGEX.matches(draft.accountNumber)) {
    errors[QuoteErrorKey.BANK_ACCOUNT_NUMBER] = "Account numbers have 9 to 18 digits."
  }

  if (draft.confirmAccountNumber != draft.accountNumber) {
    errors[QuoteErrorKey.BANK_CONFIRM_ACCOUNT_NUMBER] = "The two account numbers don't match."
  }

  if (!IFSC_REGEX.matches(draft.ifsc)) {
    errors[QuoteErrorKey.BANK_IFSC] = "Enter the 11-character IFSC, like SBIN0001234."
  }

  if (upi.isNotEmpty() && !UPI_REGEX.matches(upi)) {
    errors[QuoteErrorKey.BANK_UPI_ID] = "Enter a UPI ID like 9876543210@ybl, or leave it empty."
  }
  return errors
}

fun validateQuoteDraft(
  draft: QuoteDraft,
  basePricePerKg: String?,
  todayIso: String = todayInIndia(),
): Map<QuoteErrorKey, String> {
  val errors = linkedMapOf<QuoteErrorKey, String>()

  val qty = draft.quantity.trim()
  val qtyRegex = if (draft.quantityUnit == PriceUnit.QUINTAL) QUINTAL_QTY_REGEX else KG_QTY_REGEX
  val qtyNumber = qty.toBigDecimalOrNull()
  if (!qtyRegex.matches(qty) || qtyNumber == null || qtyNumber <= BigDecimal.ZERO) {
    errors[QuoteErrorKey.QUANTITY] = if (draft.quantityUnit == PriceUnit.QUINTAL) {
      "Enter how many quintals, for example 2.5."
    } else {
      "Enter how many kg, for example 250."
    }
  }

  val priceStr = draft.offeredPricePerKg.trim()
  val priceNumber = priceStr.toBigDecimalOrNull()
  if (!OFFER_PRICE_REGEX.matches(priceStr) || priceNumber == null) {
    errors[QuoteErrorKey.OFFERED_PRICE_PER_KG] = "Enter your price in rupees, for example 250 or 250.50."
  } else if (basePricePerKg != null) {
    val base = basePricePerKg.toBigDecimalOrNull()
    if (base != null && priceNumber < base) {
      val minOffer = offerPriceFromBase(basePricePerKg)
      errors[QuoteErrorKey.OFFERED_PRICE_PER_KG] =
        "Your price must be at least ₹$minOffer per kg (today's base price)."
    }
  }

  val moistureStr = draft.moisturePercent.trim()
  val moisture = moistureStr.toBigDecimalOrNull()
  if (!MOISTURE_REGEX.matches(moistureStr) || moisture == null || moisture < BigDecimal.ZERO || moisture > BigDecimal(100)) {
    errors[QuoteErrorKey.MOISTURE_PERCENT] =
      "Enter moisture as a percentage from 0 to 100, for example 7.5."
  }

  val beanStr = draft.beanCountPer100g.trim()
  val beanCount = beanStr.toBigDecimalOrNull()
  if (!BEAN_COUNT_REGEX.matches(beanStr) || beanCount == null || beanCount <= BigDecimal.ZERO) {
    errors[QuoteErrorKey.BEAN_COUNT_PER_100G] =
      "Enter how many beans are in 100 g, for example 110."
  }

  if (draft.readyOn.isBlank()) {
    errors[QuoteErrorKey.READY_ON] = "Choose the day your cocoa will be ready."
  } else if (draft.readyOn < todayIso) {
    errors[QuoteErrorKey.READY_ON] = "That day has passed. Choose today or a later day."
  }

  if (draft.useNewAddress) {
    errors.putAll(validateAddressDraft(draft.newAddress))
  } else if (draft.selectedAddressId.isNullOrBlank()) {
    errors[QuoteErrorKey.PICKUP_ADDRESS] = "Choose where the driver should collect your cocoa."
  }

  if (draft.useNewBank) {
    errors.putAll(validateBankAccountDraft(draft.newBank))
  } else if (draft.selectedBankId.isNullOrBlank()) {
    errors[QuoteErrorKey.BANK_ACCOUNT] = "Choose the bank account we should pay you in."
  }

  return errors
}

fun errorsForQuoteStep(errors: Map<QuoteErrorKey, String>, step: Int): Map<QuoteErrorKey, String> {
  val keys = QUOTE_STEP_KEYS.getOrNull(step) ?: return emptyMap()
  return errors.filterKeys { it in keys }
}

fun firstStepWithErrors(errors: Map<QuoteErrorKey, String>): Int? {
  return QUOTE_STEP_KEYS.indexOfFirst { keys -> errors.keys.any { it in keys } }
    .takeIf { it >= 0 }
}

/** Maps API validation error field names (`{ error, fields: { ... } }`) onto QuoteErrorKey. */
fun mapApiFieldErrors(apiFields: Map<String, List<String>>?): Map<QuoteErrorKey, String> {
  if (apiFields.isNullOrEmpty()) return emptyMap()
  val mapped = linkedMapOf<QuoteErrorKey, String>()
  for ((field, messages) in apiFields) {
    val message = messages.firstOrNull()?.takeIf { it.isNotBlank() } ?: continue
    val key = when (field) {
      "quantity", "quantityUnit" -> QuoteErrorKey.QUANTITY
      "offeredPricePerKg" -> QuoteErrorKey.OFFERED_PRICE_PER_KG
      "moisturePercent" -> QuoteErrorKey.MOISTURE_PERCENT
      "beanCountPer100g" -> QuoteErrorKey.BEAN_COUNT_PER_100G
      "readyOn" -> QuoteErrorKey.READY_ON
      "pickupAddressId" -> QuoteErrorKey.PICKUP_ADDRESS
      "newPickupAddress.label" -> QuoteErrorKey.ADDRESS_LABEL
      "newPickupAddress.address" -> QuoteErrorKey.ADDRESS_TEXT
      "newPickupAddress.mapsUrl" -> QuoteErrorKey.ADDRESS_MAPS_URL
      "bankDetailId" -> QuoteErrorKey.BANK_ACCOUNT
      "newBankDetails.label" -> QuoteErrorKey.BANK_LABEL
      "newBankDetails.accountHolderName" -> QuoteErrorKey.BANK_HOLDER_NAME
      "newBankDetails.accountNumber" -> QuoteErrorKey.BANK_ACCOUNT_NUMBER
      "newBankDetails.ifsc" -> QuoteErrorKey.BANK_IFSC
      "newBankDetails.upiId" -> QuoteErrorKey.BANK_UPI_ID
      else -> null
    }
    if (key != null && key !in mapped) {
      mapped[key] = message
    }
  }
  return mapped
}
