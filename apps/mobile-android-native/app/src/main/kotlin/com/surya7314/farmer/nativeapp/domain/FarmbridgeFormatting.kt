package com.surya7314.farmer.nativeapp.domain

import java.math.BigDecimal
import java.math.BigInteger
import java.math.RoundingMode
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

val INDIA_ZONE: ZoneId = ZoneId.of("Asia/Kolkata")
private val ISO_DATE_REGEX = Regex("^(\\d{4})-(\\d{2})-(\\d{2})$")
private val DECIMAL_SHIFT_REGEX = Regex("^(\\d*)(?:\\.(\\d*))?$")
private val NON_DIGITS_REGEX = Regex("\\D")
private val NON_LETTERS_REGEX = Regex("[^a-zA-Z]")

enum class PriceUnit(val apiValue: String, val displayLabel: String) {
  KG("kg", "kg"),
  QUINTAL("quintal", "quintal"),
}

/** Strips trailing zeros after the decimal point, matching TS formatPricePerKg. */
fun formatPricePerKg(value: String): String {
  val trimmed = value.trim()
  val parts = trimmed.split(".", limit = 2)
  val whole = parts[0]
  val fraction = parts.getOrNull(1)?.trimEnd('0').orEmpty()
  return if (fraction.isNotEmpty()) "$whole.$fraction" else whole
}

/** Converts ISO YYYY-MM-DD to Indian DD-MM-YYYY. Returns input unchanged if not ISO. */
fun formatDateForIndia(value: String): String {
  val match = ISO_DATE_REGEX.matchEntire(value.trim()) ?: return value
  val (year, month, day) = match.destructured
  return "$day-$month-$year"
}

/** Today's business date in Asia/Kolkata as ISO YYYY-MM-DD. */
fun todayInIndia(clock: Clock = Clock.systemUTC()): String {
  return LocalDate.now(clock.withZone(INDIA_ZONE)).format(DateTimeFormatter.ISO_LOCAL_DATE)
}

/** Tomorrow's date in Asia/Kolkata as ISO YYYY-MM-DD. */
fun tomorrowInIndia(clock: Clock = Clock.systemUTC()): String {
  return LocalDate.now(clock.withZone(INDIA_ZONE)).plusDays(1).format(DateTimeFormatter.ISO_LOCAL_DATE)
}

/**
 * The base price as a starting offer. Base prices can have 4 decimals (from quintal->kg),
 * while offers take 2 decimals, so round *up* to stay at or above base.
 */
fun offerPriceFromBase(basePricePerKg: String): String {
  val trimmed = basePricePerKg.trim()
  val parts = trimmed.split(".", limit = 2)
  val whole = parts[0].ifEmpty { "0" }
  val fraction = parts.getOrNull(1).orEmpty()
  val padded = fraction.padEnd(4, '0')
  var paise = BigInteger(whole).multiply(BigInteger.valueOf(100))
    .add(BigInteger(padded.substring(0, 2)))
  if (padded.substring(2).any { it in '1'..'9' }) {
    paise = paise.add(BigInteger.ONE)
  }
  val rupees = paise.divide(BigInteger.valueOf(100))
  val rest = paise.mod(BigInteger.valueOf(100)).toString().padStart(2, '0').trimEnd('0')
  return if (rest.isNotEmpty()) "$rupees.$rest" else rupees.toString()
}

/**
 * Moves the decimal point without floating-point rounding: +2 turns quintals into kg,
 * -2 turns kg into quintals. Returns "" for anything that isn't a plain unsigned number.
 */
fun shiftDecimal(value: String, places: Int): String {
  val trimmed = value.trim()
  if (trimmed.isEmpty()) return ""
  val match = DECIMAL_SHIFT_REGEX.matchEntire(trimmed) ?: return ""
  val integer = match.groupValues[1]
  val fractional = match.groupValues[2]
  var digits = integer + fractional
  var point = integer.length + places
  if (point < 0) {
    digits = "0".repeat(-point) + digits
    point = 0
  }
  if (digits.length < point) {
    digits = digits.padEnd(point, '0')
  }
  val wholeRaw = digits.substring(0, point).trimStart('0')
  val whole = wholeRaw.ifEmpty { "0" }
  val fraction = digits.substring(point).trimEnd('0')
  return if (fraction.isNotEmpty()) "$whole.$fraction" else whole
}

/** Formats an integer string with Indian grouping (e.g. 1234567 -> 12,34,567). */
fun formatIndianInteger(wholeDigits: String): String {
  val negative = wholeDigits.startsWith("-")
  val unsigned = if (negative) wholeDigits.substring(1) else wholeDigits
  if (unsigned.length <= 3) return if (negative) "-$unsigned" else unsigned
  val lastThree = unsigned.takeLast(3)
  val leading = unsigned.dropLast(3)
  val groupedLeading = buildString {
    val firstGroupLen = if (leading.length % 2 == 0) 2 else 1
    append(leading.substring(0, firstGroupLen))
    var i = firstGroupLen
    while (i < leading.length) {
      append(',')
      append(leading.substring(i, i + 2))
      i += 2
    }
  }
  val result = "$groupedLeading,$lastThree"
  return if (negative) "-$result" else result
}

/** Formats a decimal number with Indian digit grouping and fixed/bounded decimals. */
fun formatIndianNumber(value: Double, minDecimals: Int = 0, maxDecimals: Int = 2): String {
  if (!value.isFinite()) return ""
  val scaled = BigDecimal.valueOf(value).setScale(maxDecimals, RoundingMode.HALF_UP)
  val plain = scaled.toPlainString()
  val negative = plain.startsWith("-")
  val unsigned = if (negative) plain.substring(1) else plain
  val parts = unsigned.split(".", limit = 2)
  val wholeFormatted = formatIndianInteger(parts[0])
  val rawFrac = parts.getOrNull(1).orEmpty()
  val trimmedFrac = if (minDecimals < maxDecimals) {
    val stripped = rawFrac.trimEnd('0')
    if (stripped.length < minDecimals) rawFrac.substring(0, minDecimals) else stripped
  } else {
    rawFrac
  }
  val sign = if (negative) "-" else ""
  return if (trimmedFrac.isNotEmpty()) "$sign$wholeFormatted.$trimmedFrac" else "$sign$wholeFormatted"
}

/** Whole rupees with Indian digit grouping, e.g. ₹1,23,456. */
fun formatRupees(amount: Double): String {
  if (!amount.isFinite()) return "₹0"
  val rounded = BigDecimal.valueOf(amount).setScale(0, RoundingMode.HALF_UP).toPlainString()
  return "₹${formatIndianInteger(rounded)}"
}

/** Number of significant decimal places in a price string (e.g. "245.5000" -> 1, "245.0000" -> 0). */
fun priceDecimalCount(source: String?): Int {
  if (source.isNullOrBlank()) return 0
  return source.split(".", limit = 2).getOrNull(1)?.trimEnd('0')?.length ?: 0
}

/** Formats up to 10 Indian mobile digits as "98765 43210". */
fun formatPhoneDisplay(digits: String): String {
  return if (digits.length > 5) "${digits.substring(0, 5)} ${digits.substring(5)}" else digits
}

/** Normalizes typed or pasted Indian phone input to at most 10 digits. */
fun normalizePhoneInput(text: String, previousDigits: String, maxLength: Int = 10): String {
  val digits = NON_DIGITS_REGEX.replace(text, "")
  if (digits.length <= maxLength) return digits
  val isPasteOrAutofill = digits.length - previousDigits.length > 1
  if (isPasteOrAutofill) {
    if (digits.startsWith("91") && digits.length == maxLength + 2) {
      return digits.substring(2)
    }
    if (digits.startsWith("0") && digits.length == maxLength + 1) {
      return digits.substring(1)
    }
  }
  return if (previousDigits.length == maxLength) previousDigits else digits.take(maxLength)
}

/** Picks the first full word (>2 letters) from South Indian Aadhaar names like "K. Venkata Rao". */
fun extractGreetingName(aadhaarName: String?): String? {
  val tokens = aadhaarName?.trim()?.split(Regex("\\s+"))?.filter { it.isNotEmpty() }.orEmpty()
  if (tokens.isEmpty()) return null
  return tokens.firstOrNull { NON_LETTERS_REGEX.replace(it, "").length > 2 } ?: tokens.first()
}

/** "SBI savings · XXXX 1234", for a one-line mention of an account. */
fun bankAccountLine(label: String, last4: String): String = "$label · XXXX $last4"
