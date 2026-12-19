package com.surya7314.farmer.nativeapp.domain

import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FarmbridgeFormattingTest {

  @Test
  fun offerPriceFromBase_roundsUpToTwoDecimals() {
    assertEquals("245", offerPriceFromBase("245.0000"))
    assertEquals("245.5", offerPriceFromBase("245.5000"))
    assertEquals("245.51", offerPriceFromBase("245.5001"))
    assertEquals("245.51", offerPriceFromBase("245.5099"))
    assertEquals("246", offerPriceFromBase("245.9901"))
    assertEquals("245.99", offerPriceFromBase("245.9900"))
    assertEquals("245", offerPriceFromBase("245"))
  }

  @Test
  fun formatPricePerKg_trimsTrailingZeros() {
    assertEquals("245", formatPricePerKg("245.0000"))
    assertEquals("245.5", formatPricePerKg("245.5000"))
    assertEquals("245.125", formatPricePerKg("245.1250"))
    assertEquals("300", formatPricePerKg("300"))
  }

  @Test
  fun formatDateForIndia_formatsIsoDates() {
    assertEquals("15-12-2026", formatDateForIndia("2026-12-15"))
    assertEquals("06-01-2026", formatDateForIndia("2026-01-06"))
    assertEquals("invalid", formatDateForIndia("invalid"))
  }

  @Test
  fun todayInIndia_usesAsiaKolkataTimezone() {
    // 2026-12-15 19:00 UTC is 2026-12-16 00:30 IST.
    val clock = Clock.fixed(Instant.parse("2026-12-15T19:00:00Z"), ZoneOffset.UTC)
    assertEquals("2026-12-16", todayInIndia(clock))
    assertEquals("2026-12-17", tomorrowInIndia(clock))

    // 2026-12-15 18:00 UTC is 2026-12-15 23:30 IST.
    val beforeMidnightIst = Clock.fixed(Instant.parse("2026-12-15T18:00:00Z"), ZoneOffset.UTC)
    assertEquals("2026-12-15", todayInIndia(beforeMidnightIst))
  }

  @Test
  fun shiftDecimal_convertsKgAndQuintalsWithoutFloatDrift() {
    assertEquals("250", shiftDecimal("2.5", 2))
    assertEquals("2.5", shiftDecimal("250", -2))
    assertEquals("2.505", shiftDecimal("250.5", -2))
    assertEquals("0.05", shiftDecimal("5", -2))
    assertEquals("100", shiftDecimal("1", 2))
    assertEquals("0.005", shiftDecimal("0.5", -2))
    assertEquals("", shiftDecimal("2,5", 2))
    assertEquals("", shiftDecimal("", 2))
  }

  @Test
  fun formatRupees_usesIndianDigitGrouping() {
    assertEquals("₹0", formatRupees(0.0))
    assertEquals("₹999", formatRupees(999.0))
    assertEquals("₹1,000", formatRupees(1000.0))
    assertEquals("₹1,23,456", formatRupees(123456.0))
    assertEquals("₹12,34,567", formatRupees(1234567.4))
    assertEquals("₹12,34,568", formatRupees(1234567.5))
  }

  @Test
  fun formatIndianNumber_handlesDecimals() {
    assertEquals("24,550", formatIndianNumber(24550.0, minDecimals = 0, maxDecimals = 0))
    assertEquals("245.50", formatIndianNumber(245.5, minDecimals = 2, maxDecimals = 2))
    assertEquals("245.5", formatIndianNumber(245.5, minDecimals = 0, maxDecimals = 2))
  }

  @Test
  fun normalizePhoneInput_stripsCountryAndTrunkPrefixOnPaste() {
    assertEquals("9876543210", normalizePhoneInput("+91 98765 43210", ""))
    assertEquals("9876543210", normalizePhoneInput("09876543210", ""))
    assertEquals("98765", normalizePhoneInput("98765", "9876"))
    assertEquals("9876543210", normalizePhoneInput("98765432109", "9876543210"))
    assertEquals("98765 43210", formatPhoneDisplay("9876543210"))
  }

  @Test
  fun extractGreetingName_skipsLeadingInitials() {
    assertEquals("Venkata", extractGreetingName("K. Venkata Rao"))
    assertEquals("Reddy", extractGreetingName("M S Reddy"))
    assertEquals("Rao", extractGreetingName("Rao"))
    assertNull(extractGreetingName("   "))
  }

  @Test
  fun validateQuoteDraft_enforcesBasePriceAndFields() {
    val validDraft = QuoteDraft(
      quantity = "2.5",
      quantityUnit = PriceUnit.QUINTAL,
      offeredPricePerKg = "250",
      moisturePercent = "7.5",
      beanCountPer100g = "110",
      readyOn = "2026-12-18",
      selectedAddressId = "addr-1",
      selectedBankId = "bank-1",
    )
    assertTrue(validateQuoteDraft(validDraft, "245.5000", "2026-12-17").isEmpty())

    val belowBase = validDraft.copy(offeredPricePerKg = "245.50")
    val belowErrors = validateQuoteDraft(belowBase, "245.5001", "2026-12-17")
    assertEquals(
      "Your price must be at least ₹245.51 per kg (today's base price).",
      belowErrors[QuoteErrorKey.OFFERED_PRICE_PER_KG],
    )
    assertEquals(0, firstStepWithErrors(belowErrors))

    val pastDate = validDraft.copy(readyOn = "2026-12-16")
    val pastErrors = validateQuoteDraft(pastDate, "245.5000", "2026-12-17")
    assertEquals(2, firstStepWithErrors(pastErrors))
  }

  @Test
  fun validateBankAndMapsUrl_matchesApiRules() {
    assertTrue(isValidGoogleMapsUrl("https://maps.app.goo.gl/abc123"))
    assertTrue(isValidGoogleMapsUrl("https://www.google.com/maps?q=16.5,80.6"))
    assertFalse(isValidGoogleMapsUrl("https://example.com/maps"))
    assertFalse(isValidGoogleMapsUrl("https://www.google.com/search?q=farm"))

    val badBank = BankAccountDraft(
      label = "",
      accountHolderName = "A",
      accountNumber = "1234",
      confirmAccountNumber = "5678",
      ifsc = "INVALID",
      upiId = "not-a-upi",
    )
    val errors = validateBankAccountDraft(badBank)
    assertEquals(6, errors.size)
  }
}
