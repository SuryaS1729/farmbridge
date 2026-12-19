package com.surya7314.farmer.nativeapp.domain

import com.surya7314.farmer.nativeapp.data.FarmerOffer
import java.math.BigInteger
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

private val MONTH_NAMES = listOf(
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
)
private val TIME_FORMATTER = DateTimeFormatter.ofPattern("h:mm a", Locale.ENGLISH)

/** "2026-12-15" as "15th December 2026", or "15th December" without the year. */
fun formatDateInWords(isoDate: String, withYear: Boolean = true): String {
  val date = runCatching { LocalDate.parse(isoDate.trim()) }.getOrNull() ?: return isoDate
  val day = date.dayOfMonth
  val suffix = when {
    day % 100 in 11..13 -> "th"
    day % 10 == 1 -> "st"
    day % 10 == 2 -> "nd"
    day % 10 == 3 -> "rd"
    else -> "th"
  }
  val monthName = MONTH_NAMES[date.monthValue - 1]
  return if (withYear) "$day$suffix $monthName ${date.year}" else "$day$suffix $monthName"
}

/** "2026-12-15" as "15-12-26". */
fun formatDateShort(isoDate: String): String {
  val date = runCatching { LocalDate.parse(isoDate.trim()) }.getOrNull() ?: return isoDate
  val dd = date.dayOfMonth.toString().padStart(2, '0')
  val mm = date.monthValue.toString().padStart(2, '0')
  val yy = (date.year % 100).toString().padStart(2, '0')
  return "$dd-$mm-$yy"
}

/** Quantity in both units, e.g. "2.5 quintals (250 kg)". */
fun formatQuantity(quintals: String, kg: String): String {
  val unit = if (quintals.trim() == "1") "quintal" else "quintals"
  return "${quintals.trim()} $unit (${formatPricePerKg(kg)} kg)"
}

/** Exact rupee amount string from API, rounded half-up to paise when needed: ₹1,27,750 or ₹30,314.87. */
fun formatRupeeAmount(value: String): String {
  val trimmed = value.trim()
  if (trimmed.isEmpty()) return "₹0"
  val negative = trimmed.startsWith("-")
  val unsigned = if (negative) trimmed.substring(1) else trimmed
  val parts = unsigned.split(".", limit = 2)
  val wholeRaw = parts[0].ifEmpty { "0" }
  val fraction = parts.getOrNull(1).orEmpty()
  var totalPaise = BigInteger(wholeRaw).multiply(BigInteger.valueOf(100))
    .add(BigInteger(fraction.padEnd(2, '0').substring(0, 2)))
  if (fraction.length > 2 && fraction[2] >= '5') {
    totalPaise = totalPaise.add(BigInteger.ONE)
  }
  val rupees = totalPaise.divide(BigInteger.valueOf(100)).toString()
  val paise = totalPaise.mod(BigInteger.valueOf(100)).toString().padStart(2, '0')
  val sign = if (negative) "-" else ""
  val suffix = if (paise == "00") "" else ".$paise"
  return "${sign}₹${formatIndianInteger(rupees)}$suffix"
}

/** Formats an ISO instant as DD-MM-YYYY in Asia/Kolkata. */
fun formatTimestampDate(isoTimestamp: String): String {
  val instant = runCatching { Instant.parse(isoTimestamp) }.getOrNull() ?: return isoTimestamp
  val date = instant.atZone(INDIA_ZONE).toLocalDate()
  return formatDateForIndia(date.toString())
}

/** Formats an ISO instant as "10:42 am" in Asia/Kolkata. */
fun formatTimestampTime(isoTimestamp: String): String {
  val instant = runCatching { Instant.parse(isoTimestamp) }.getOrNull() ?: return ""
  return instant.atZone(INDIA_ZONE).format(TIME_FORMATTER).lowercase(Locale.ENGLISH)
}

/** ISO YYYY-MM-DD in India for an ISO timestamp. */
fun timestampDateIso(isoTimestamp: String): String {
  val instant = runCatching { Instant.parse(isoTimestamp) }.getOrNull() ?: return todayInIndia()
  return instant.atZone(INDIA_ZONE).toLocalDate().toString()
}

/** Formats Indian phone numbers consistently: +91 98765 43210. */
fun formatIndianPhone(phone: String?): String {
  if (phone.isNullOrBlank()) return ""
  val digits = phone.filter { it.isDigit() }
  val ten = when {
    digits.length >= 10 -> digits.takeLast(10)
    else -> return phone
  }
  return "+91 ${ten.substring(0, 5)} ${ten.substring(5)}"
}

fun isDeal(offer: FarmerOffer): Boolean = offer.status == "accepted" && !offer.dealId.isNullOrBlank()

fun isOpenOffer(offer: FarmerOffer, nowMs: Long = System.currentTimeMillis()): Boolean {
  if (offer.status != "pending" && offer.status != "invalid_needs_revision") return false
  val expiresMs = runCatching { Instant.parse(offer.expiresAt).toEpochMilli() }.getOrNull() ?: return true
  return expiresMs > nowMs
}

fun effectiveOfferStatus(offer: FarmerOffer, nowMs: Long = System.currentTimeMillis()): String {
  if ((offer.status == "pending" || offer.status == "invalid_needs_revision") && !isOpenOffer(offer, nowMs)) {
    return "expired"
  }
  return offer.status
}

enum class DealStage {
  NEEDS_ADDRESS,
  AWAITING_SCHEDULE,
  PICKUP_SCHEDULED,
  COLLECTED,
}

fun dealStageOf(deal: FarmerOffer): DealStage = when {
  !deal.collectedOn.isNullOrBlank() -> DealStage.COLLECTED
  !deal.pickupScheduledOn.isNullOrBlank() -> DealStage.PICKUP_SCHEDULED
  deal.pickupLocation.isNullOrBlank() -> DealStage.NEEDS_ADDRESS
  else -> DealStage.AWAITING_SCHEDULE
}

fun isPartlyAccepted(deal: FarmerOffer): Boolean {
  val acc = deal.acceptedWeightKg?.toDoubleOrNull() ?: return false
  val col = deal.collectedWeightKg?.toDoubleOrNull() ?: return false
  return acc < col
}

data class DealTotal(val label: String, val value: String)

fun dealTotalOf(deal: FarmerOffer): DealTotal? {
  if (deal.dealStatus == "cancelled") return null
  if (!deal.payableAmount.isNullOrBlank()) {
    return DealTotal("Total price", formatRupeeAmount(deal.payableAmount))
  }
  val price = (deal.dealOfferedPricePerKg ?: deal.offeredPricePerKg).toDoubleOrNull() ?: return null
  val weighed = !deal.collectedOn.isNullOrBlank() && !deal.collectedWeightKg.isNullOrBlank()
  val weight = (if (weighed) deal.collectedWeightKg else (deal.dealQuantityKg ?: deal.quantityKg))
    .orEmpty().toDoubleOrNull() ?: return null
  val total = price * weight
  if (!total.isFinite() || total <= 0.0) return null
  return DealTotal("Estimated total", formatRupees(total))
}

data class DealSummary(
  val label: String,
  val headline: String,
  val message: String,
  val highlighted: Boolean,
)

fun describeDeal(deal: FarmerOffer, clock: Clock = Clock.systemUTC()): DealSummary {
  if (deal.dealStatus == "cancelled") {
    return DealSummary(
      label = "CANCELLED",
      headline = "This deal was cancelled",
      message = "No driver will come for this cocoa.",
      highlighted = false,
    )
  }

  return when (dealStageOf(deal)) {
    DealStage.NEEDS_ADDRESS -> DealSummary(
      label = "ADDRESS NEEDED",
      headline = "Choose your pickup address",
      message = "The buying team accepted your quote. They need an address before they can send a driver.",
      highlighted = true,
    )

    DealStage.AWAITING_SCHEDULE -> if (deal.dispatch != null) {
      DealSummary(
        label = "DRIVER ASSIGNED",
        headline = "${deal.dispatch.driverName} is assigned for pickup",
        message = "",
        highlighted = true,
      )
    } else {
      DealSummary(
        label = "ACCEPTED",
        headline = "Waiting for a pickup date",
        message = "The buying team accepted your quote. They will set a pickup date soon.",
        highlighted = false,
      )
    }

    DealStage.PICKUP_SCHEDULED -> {
      val date = deal.pickupScheduledOn!!
      val today = todayInIndia(clock)
      val driver = deal.dispatch
      when {
        date < today -> DealSummary(
          label = "PICKUP DUE",
          headline = if (driver != null) {
            "Pickup with ${driver.driverName} was due on ${formatDateForIndia(date)}"
          } else {
            "Pickup was due on ${formatDateForIndia(date)}"
          },
          message = if (driver != null) {
            "The collection has not been recorded yet. You can call the driver below for an update."
          } else {
            "The collection has not been recorded yet. If the driver has not come, keep your cocoa ready."
          },
          highlighted = true,
        )

        driver != null -> DealSummary(
          label = "DRIVER ASSIGNED",
          headline = if (date == today) "${driver.driverName} is coming today" else "Pickup on ${formatDateInWords(date)}",
          message = "",
          highlighted = true,
        )

        else -> DealSummary(
          label = "PICKUP SCHEDULED",
          headline = if (date == today) "Driver comes today" else "Pickup on ${formatDateInWords(date)}",
          message = "",
          highlighted = true,
        )
      }
    }

    DealStage.COLLECTED -> when (deal.paymentStatus) {
      "not_inspected" -> {
        val collectedDate = deal.collectedOn?.let(::formatDateForIndia) ?: "recently"
        val weightText = if (!deal.collectedWeightQuintals.isNullOrBlank() && !deal.collectedWeightKg.isNullOrBlank()) {
          "The driver collected ${formatQuantity(deal.collectedWeightQuintals, deal.collectedWeightKg)} on $collectedDate."
        } else {
          "The driver collected it on $collectedDate."
        }
        DealSummary(
          label = "COLLECTED",
          headline = "Your cocoa was collected",
          message = "$weightText The buying team will check it, then pay you.",
          highlighted = true,
        )
      }

      "unpaid" -> DealSummary(
        label = "PAYMENT DUE",
        headline = "Payment on the way",
        message = if (!deal.payableAmount.isNullOrBlank()) {
          "${formatRupeeAmount(deal.payableAmount)} will be sent to your bank account."
        } else {
          "Payment will be sent to your bank account."
        },
        highlighted = true,
      )

      "part_paid" -> DealSummary(
        label = "PART PAID",
        headline = if (!deal.outstandingAmount.isNullOrBlank()) {
          "${formatRupeeAmount(deal.paidAmount)} paid, ${formatRupeeAmount(deal.outstandingAmount)} to go"
        } else {
          "${formatRupeeAmount(deal.paidAmount)} paid"
        },
        message = "The rest will be sent to your bank account.",
        highlighted = true,
      )

      else -> DealSummary(
        label = "PAID",
        headline = "Fully paid",
        message = "You received ${formatRupeeAmount(deal.paidAmount)} for this cocoa.",
        highlighted = false,
      )
    }
  }
}

enum class TimelineState { DONE, CURRENT, UPCOMING }

data class DealTimelineStep(
  val title: String,
  val detail: String?,
  val state: TimelineState,
)

fun dealTimelineSteps(deal: FarmerOffer): List<DealTimelineStep> {
  val collected = !deal.collectedOn.isNullOrBlank()
  val steps = mutableListOf(
    DealTimelineStep(
      title = "Quote accepted",
      detail = deal.acceptedAt?.let(::formatTimestampDate),
      state = TimelineState.DONE,
    ),
  )
  if (deal.dealStatus == "cancelled") return steps

  if (!collected || !deal.pickupScheduledOn.isNullOrBlank()) {
    val driver = if (!collected) deal.dispatch else null
    val detailParts = buildList {
      if (driver != null) {
        add(driver.driverName)
        if (!driver.vehicleNumber.isNullOrBlank()) add(driver.vehicleNumber)
      }
      if (!deal.pickupScheduledOn.isNullOrBlank()) {
        add(formatDateForIndia(deal.pickupScheduledOn))
      }
    }
    steps.add(
      DealTimelineStep(
        title = when {
          driver != null -> "Driver assigned"
          !deal.pickupScheduledOn.isNullOrBlank() -> "Pickup scheduled"
          else -> "Pickup date"
        },
        detail = when {
          detailParts.isNotEmpty() -> detailParts.joinToString(" · ")
          !deal.pickupLocation.isNullOrBlank() -> "Not set yet"
          else -> "Needs your address first"
        },
        state = if (collected) TimelineState.DONE else TimelineState.CURRENT,
      ),
    )
  }

  steps.add(
    DealTimelineStep(
      title = "Cocoa collected",
      detail = deal.collectedOn?.let(::formatDateForIndia),
      state = if (collected) TimelineState.DONE else TimelineState.UPCOMING,
    ),
  )

  val lastPayment = deal.payments.firstOrNull()
  val paymentDetail = when (deal.paymentStatus) {
    "paid" -> {
      val datePart = lastPayment?.let { " · ${formatDateForIndia(it.paidOn)}" }.orEmpty()
      "${formatRupeeAmount(deal.paidAmount)}$datePart"
    }
    "part_paid" -> if (!deal.payableAmount.isNullOrBlank()) {
      "${formatRupeeAmount(deal.paidAmount)} of ${formatRupeeAmount(deal.payableAmount)} paid"
    } else {
      "${formatRupeeAmount(deal.paidAmount)} paid"
    }
    "unpaid" -> if (!deal.payableAmount.isNullOrBlank()) {
      "${formatRupeeAmount(deal.payableAmount)} on the way"
    } else {
      "Payment on the way"
    }
    else -> if (collected) "After the buying team checks your cocoa" else null
  }
  steps.add(
    DealTimelineStep(
      title = if (deal.paymentStatus == "paid") "Paid" else "Payment",
      detail = paymentDetail,
      state = when {
        deal.paymentStatus == "paid" -> TimelineState.DONE
        collected -> TimelineState.CURRENT
        else -> TimelineState.UPCOMING
      },
    ),
  )
  return steps
}

fun paymentMethodLabel(method: String): String = if (method == "upi") "UPI" else "Bank transfer"

// --- Order Status cards (Home + Deals tab) ---

val ORDER_STEP_LABELS = listOf("Review", "Accepted", "Date set", "Pickup", "Paid")

enum class OrderStage(val step: Int, val priority: Int) {
  PICKUP_TODAY(4, 0),
  PICKUP_OVERDUE(4, 1),
  NEEDS_ADDRESS(2, 2),
  NEEDS_REVISION(1, 3),
  PART_PAID(5, 4),
  PAYMENT_DUE(5, 5),
  SCHEDULED(3, 6),
  ACCEPTED(2, 7),
  REVIEWING(1, 8),
  EXPIRED(0, 9),
  COLLECTED(5, 10),
  PAID(6, 11),
  CANCELLED(0, 12),
}

sealed interface OrderAction {
  val label: String
  val primary: Boolean

  data class EditQuote(val offerId: String, override val label: String, override val primary: Boolean) : OrderAction
  data class NewQuote(override val label: String, override val primary: Boolean) : OrderAction
  data class OpenDeal(val dealId: String, override val label: String, override val primary: Boolean) : OrderAction
}

data class OrderPickupHandoff(
  val driverName: String,
  val driverPhoneNumber: String,
  val vehicleNumber: String?,
  val code: String?,
  val verified: Boolean,
)

data class OrderStatus(
  val key: String,
  val stage: OrderStage,
  val step: Int,
  val eyebrow: String,
  val headline: String,
  val terms: String?,
  val total: DealTotal?,
  val message: String,
  val datePill: String? = null,
  val pickupHandoff: OrderPickupHandoff? = null,
  val dealId: String? = null,
  val action: OrderAction? = null,
)

private fun termsLine(kg: String?, pricePerKg: String?): String? {
  if (kg.isNullOrBlank() || pricePerKg.isNullOrBlank()) return null
  return "${formatPricePerKg(kg)} kg × ₹${formatPricePerKg(pricePerKg)}/kg"
}

private fun daysBetweenIso(fromIso: String, toIso: String): Long? {
  val a = runCatching { LocalDate.parse(fromIso) }.getOrNull() ?: return null
  val b = runCatching { LocalDate.parse(toIso) }.getOrNull() ?: return null
  return ChronoUnit.DAYS.between(a, b)
}

fun dealOrderStatus(deal: FarmerOffer, clock: Clock = Clock.systemUTC()): OrderStatus {
  val dealId = deal.dealId!!
  val baseTerms = termsLine(deal.dealQuantityKg ?: deal.quantityKg, deal.dealOfferedPricePerKg ?: deal.offeredPricePerKg)
  val baseTotal = dealTotalOf(deal)
  val handoff = if (deal.dealStatus == "open" && deal.collectedOn.isNullOrBlank() && deal.dispatch != null) {
    OrderPickupHandoff(
      driverName = deal.dispatch.driverName,
      driverPhoneNumber = deal.dispatch.driverPhoneNumber,
      vehicleNumber = deal.dispatch.vehicleNumber,
      code = deal.dispatch.handoffOtp,
      verified = deal.dispatch.handoffVerified,
    )
  } else {
    null
  }

  fun make(
    stage: OrderStage,
    headline: String,
    message: String,
    action: OrderAction? = null,
    terms: String? = baseTerms,
    total: DealTotal? = baseTotal,
    datePill: String? = null,
    pickupHandoff: OrderPickupHandoff? = null,
    stepOverride: Int? = null,
  ) = OrderStatus(
    key = "deal-$dealId",
    stage = stage,
    step = stepOverride ?: stage.step,
    eyebrow = "YOUR DEAL",
    headline = headline,
    terms = terms,
    total = total,
    message = message,
    datePill = datePill,
    pickupHandoff = pickupHandoff,
    dealId = dealId,
    action = action,
  )

  if (deal.dealStatus == "cancelled") {
    return make(OrderStage.CANCELLED, "Deal cancelled", "No driver will come for this cocoa.")
  }

  return when (dealStageOf(deal)) {
    DealStage.NEEDS_ADDRESS -> make(
      stage = OrderStage.NEEDS_ADDRESS,
      headline = "Quote accepted",
      message = "Choose a pickup address so the buying team can send a driver.",
      action = OrderAction.OpenDeal(dealId, "Choose pickup address  →", primary = true),
    )

    DealStage.AWAITING_SCHEDULE -> if (handoff != null) {
      make(
        stage = OrderStage.PICKUP_TODAY,
        headline = "Driver assigned",
        message = "",
        terms = null,
        total = null,
        pickupHandoff = handoff,
      )
    } else {
      make(
        stage = OrderStage.ACCEPTED,
        headline = "Quote accepted",
        message = "The buying team will set a pickup date soon.",
      )
    }

    DealStage.PICKUP_SCHEDULED -> {
      val date = deal.pickupScheduledOn!!
      val days = daysBetweenIso(todayInIndia(clock), date) ?: 0L
      when {
        days == 0L -> make(
          stage = OrderStage.PICKUP_TODAY,
          headline = "Pickup today",
          message = "",
          terms = null,
          total = null,
          datePill = formatDateShort(date),
          pickupHandoff = handoff,
        )

        days < 0L -> make(
          stage = OrderStage.PICKUP_OVERDUE,
          headline = "Pickup was due ${formatDateForIndia(date)}",
          message = if (handoff != null) "" else "The collection hasn't been recorded yet. If the driver hasn't come, keep your cocoa ready.",
          pickupHandoff = handoff,
        )

        else -> make(
          stage = OrderStage.SCHEDULED,
          headline = if (days == 1L) "Pickup tomorrow" else "Pickup on ${formatDateInWords(date, withYear = false)}",
          message = "",
          terms = null,
          total = null,
          datePill = formatDateShort(date),
          pickupHandoff = handoff,
          stepOverride = if (handoff != null) OrderStage.PICKUP_TODAY.step else OrderStage.SCHEDULED.step,
        )
      }
    }

    DealStage.COLLECTED -> {
      val acceptedNote = if (
        isPartlyAccepted(deal) &&
        !deal.acceptedWeightQuintals.isNullOrBlank() &&
        !deal.acceptedWeightKg.isNullOrBlank() &&
        !deal.collectedWeightQuintals.isNullOrBlank() &&
        !deal.collectedWeightKg.isNullOrBlank()
      ) {
        " ${formatQuantity(deal.acceptedWeightQuintals, deal.acceptedWeightKg)} of ${formatQuantity(deal.collectedWeightQuintals, deal.collectedWeightKg)} was accepted."
      } else {
        ""
      }

      when (deal.paymentStatus) {
        "not_inspected" -> {
          val collectedDate = deal.collectedOn?.let(::formatDateForIndia) ?: "recently"
          val weightCopy = if (!deal.collectedWeightQuintals.isNullOrBlank() && !deal.collectedWeightKg.isNullOrBlank()) {
            "The driver collected ${formatQuantity(deal.collectedWeightQuintals, deal.collectedWeightKg)} on $collectedDate."
          } else {
            "The driver collected it on $collectedDate."
          }
          make(
            stage = OrderStage.COLLECTED,
            headline = "Cocoa collected",
            message = "$weightCopy The buying team will check it, then pay you.",
          )
        }

        "unpaid" -> make(
          stage = OrderStage.PAYMENT_DUE,
          headline = "Payment on the way",
          message = if (!deal.payableAmount.isNullOrBlank()) {
            "${formatRupeeAmount(deal.payableAmount)} will be sent to your bank account.$acceptedNote"
          } else {
            "Payment will be sent to your bank account.$acceptedNote"
          },
        )

        "part_paid" -> make(
          stage = OrderStage.PART_PAID,
          headline = if (!deal.outstandingAmount.isNullOrBlank()) {
            "${formatRupeeAmount(deal.paidAmount)} paid, ${formatRupeeAmount(deal.outstandingAmount)} to go"
          } else {
            "${formatRupeeAmount(deal.paidAmount)} paid"
          },
          message = "The rest will be sent to your bank account.$acceptedNote",
        )

        else -> {
          val lastPaid = deal.payments.firstOrNull()?.paidOn?.let(::formatDateForIndia).orEmpty()
          make(
            stage = OrderStage.PAID,
            headline = "Fully paid",
            message = lastPaid,
          )
        }
      }
    }
  }
}

fun compareOrderStatuses(a: OrderStatus, b: OrderStatus): Int {
  val aActiveCode = a.pickupHandoff != null && !a.pickupHandoff.verified
  val bActiveCode = b.pickupHandoff != null && !b.pickupHandoff.verified
  if (aActiveCode != bActiveCode) return if (aActiveCode) -1 else 1
  return a.stage.priority.compareTo(b.stage.priority)
}

fun findOrderStatuses(offers: List<FarmerOffer>, clock: Clock = Clock.systemUTC()): List<OrderStatus> {
  val nowMs = clock.millis()
  val todayIso = todayInIndia(clock)

  val activeDeals = offers.filter { offer ->
    if (!isDeal(offer)) return@filter false
    if (offer.dealStatus == "open") return@filter true
    if (offer.dealStatus == "completed") {
      val lastPaidOn = offer.payments.firstOrNull()?.paidOn ?: return@filter false
      val daysAgo = daysBetweenIso(lastPaidOn, todayIso) ?: return@filter false
      return@filter daysAgo in 0L..3L
    }
    false
  }

  val statuses = activeDeals.map { dealOrderStatus(it, clock) }.toMutableList()
  val openQuote = offers.firstOrNull { isOpenOffer(it, nowMs) }
  if (openQuote != null) {
    val revise = openQuote.status == "invalid_needs_revision"
    statuses.add(
      OrderStatus(
        key = "quote-${openQuote.id}",
        stage = if (revise) OrderStage.NEEDS_REVISION else OrderStage.REVIEWING,
        step = OrderStage.REVIEWING.step,
        eyebrow = "YOUR QUOTE",
        headline = if (revise) "Raise your price" else "Reviewing your quote",
        terms = termsLine(openQuote.quantityKg, openQuote.offeredPricePerKg),
        total = null,
        message = if (revise) {
          "Today's price went above your offer. Revise it so the buying team can accept. It expires at the end of today."
        } else {
          ""
        },
        action = OrderAction.EditQuote(
          offerId = openQuote.id,
          label = if (revise) "Revise my price  →" else "Change my quote",
          primary = revise,
        ),
      ),
    )
  } else {
    val latest = offers.maxByOrNull { runCatching { Instant.parse(it.submittedAt).toEpochMilli() }.getOrDefault(0L) }
    if (latest != null && effectiveOfferStatus(latest, nowMs) == "expired") {
      val daysAgo = daysBetweenIso(timestampDateIso(latest.submittedAt), todayIso)
      if (daysAgo != null && daysAgo in 0L..3L) {
        statuses.add(
          OrderStatus(
            key = "quote-${latest.id}",
            stage = OrderStage.EXPIRED,
            step = 0,
            eyebrow = "YOUR QUOTE",
            headline = "Quote expired",
            terms = termsLine(latest.quantityKg, latest.offeredPricePerKg),
            total = null,
            message = "Raise a new quote with today's price.",
            action = OrderAction.NewQuote("Raise a new quote  →", primary = true),
          ),
        )
      }
    }
  }

  return statuses.sortedWith(::compareOrderStatuses)
}
