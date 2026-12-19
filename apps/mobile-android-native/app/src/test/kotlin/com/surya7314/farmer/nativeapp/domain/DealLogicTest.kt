package com.surya7314.farmer.nativeapp.domain

import com.surya7314.farmer.nativeapp.data.FarmerDispatch
import com.surya7314.farmer.nativeapp.data.FarmerOffer
import com.surya7314.farmer.nativeapp.data.FarmerPayment
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class DealLogicTest {

  private val fixedClock = Clock.fixed(Instant.parse("2026-12-18T06:00:00Z"), ZoneOffset.UTC)

  @Test
  fun formatRupeeAmount_roundsHalfUpAndFormatsIndianGrouping() {
    assertEquals("₹1,27,750", formatRupeeAmount("127750.00"))
    assertEquals("₹30,314.87", formatRupeeAmount("30314.865"))
    assertEquals("₹30,314.86", formatRupeeAmount("30314.864"))
    assertEquals("₹500.50", formatRupeeAmount("500.5"))
  }

  @Test
  fun formatDateInWords_handlesOrdinals() {
    assertEquals("1st December 2026", formatDateInWords("2026-12-01"))
    assertEquals("2nd December", formatDateInWords("2026-12-02", withYear = false))
    assertEquals("3rd December 2026", formatDateInWords("2026-12-03"))
    assertEquals("11th December 2026", formatDateInWords("2026-12-11"))
    assertEquals("21st December 2026", formatDateInWords("2026-12-21"))
    assertEquals("15-12-26", formatDateShort("2026-12-15"))
  }

  @Test
  fun findOrderStatuses_prioritizesDispatchedPickupWithUnverifiedOtpFirst() {
    val reviewingOffer = FarmerOffer(
      id = "q1",
      offeredPricePerKg = "250",
      quantityKg = "250",
      quantityQuintals = "2.5",
      moisturePercent = "7.5",
      beanCountPer100g = "110",
      readyOn = "2026-12-18",
      status = "pending",
      submittedAt = "2026-12-18T04:00:00Z",
      expiresAt = "2026-12-18T18:29:59Z",
    )
    val dispatchedDeal = FarmerOffer(
      id = "q2",
      offeredPricePerKg = "250",
      quantityKg = "500",
      quantityQuintals = "5",
      moisturePercent = "7.5",
      beanCountPer100g = "105",
      readyOn = "2026-12-18",
      status = "accepted",
      submittedAt = "2026-12-17T04:00:00Z",
      expiresAt = "2026-12-17T18:29:59Z",
      dealId = "d1",
      dealStatus = "open",
      dealOfferedPricePerKg = "250",
      dealQuantityKg = "500",
      dealQuantityQuintals = "5",
      pickupLocation = "Near Ramalayam, Pedapadu",
      pickupScheduledOn = "2026-12-18",
      dispatch = FarmerDispatch(
        driverName = "Ramesh",
        driverPhoneNumber = "+919876543210",
        vehicleNumber = "AP37AB1234",
        handoffOtp = "4829",
        handoffVerified = false,
      ),
    )

    val statuses = findOrderStatuses(listOf(reviewingOffer, dispatchedDeal), fixedClock)
    assertEquals(2, statuses.size)
    assertEquals("deal-d1", statuses[0].key)
    assertEquals("Pickup today", statuses[0].headline)
    assertEquals("4829", statuses[0].pickupHandoff?.code)
    assertEquals("quote-q1", statuses[1].key)
  }

  @Test
  fun dealTimelineSteps_reflectsCollectedAndPaidState() {
    val paidDeal = FarmerOffer(
      id = "q3",
      offeredPricePerKg = "250",
      quantityKg = "500",
      quantityQuintals = "5",
      moisturePercent = "7.5",
      beanCountPer100g = "105",
      readyOn = "2026-12-15",
      status = "accepted",
      submittedAt = "2026-12-14T04:00:00Z",
      expiresAt = "2026-12-14T18:29:59Z",
      dealId = "d3",
      dealStatus = "completed",
      acceptedAt = "2026-12-14T06:00:00Z",
      pickupLocation = "Farm gate",
      pickupScheduledOn = "2026-12-15",
      collectedOn = "2026-12-15",
      collectedWeightKg = "500",
      collectedWeightQuintals = "5",
      acceptedWeightKg = "500",
      acceptedWeightQuintals = "5",
      payableAmount = "125000.00",
      paidAmount = "125000.00",
      outstandingAmount = "0.00",
      paymentStatus = "paid",
      payments = listOf(FarmerPayment("p1", "125000.00", "2026-12-16", "upi", "UTR123")),
    )
    val steps = dealTimelineSteps(paidDeal)
    assertEquals(4, steps.size)
    assertTrue(steps.all { it.state == TimelineState.DONE })
    assertEquals("Paid", steps.last().title)
  }

  @Test
  fun validateFarmDetailsDraft_checksAllFields() {
    val valid = FarmDetailsDraft("Kollu Venkata Rao", "Pedapadu", "Eluru", "2.5", "450")
    assertTrue(validateFarmDetailsDraft(valid).isEmpty())

    val invalid = FarmDetailsDraft("A", "", "E", "0", "0")
    assertEquals(5, validateFarmDetailsDraft(invalid).size)
  }
}
