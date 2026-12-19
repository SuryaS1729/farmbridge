package com.surya7314.farmer.nativeapp.data

import kotlinx.coroutines.test.runTest
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

class FarmbridgeApiClientTest {

  private lateinit var server: MockWebServer

  @Before
  fun setUp() {
    server = MockWebServer()
    server.start()
  }

  @After
  fun tearDown() {
    server.shutdown()
  }

  @Test
  fun verifyOtp_persistsSignedCookieAcrossRestart_andSignOutSendsOriginHeader() = runTest {
    val storage = InMemoryCookieStorage()
    val jar1 = PersistentSessionCookieJar(storage)
    val client1 = FarmbridgeApiClient(server.url("/").toString(), jar1)

    server.enqueue(
      MockResponse()
        .setResponseCode(200)
        .addHeader(
          "Set-Cookie",
          "better-auth.session_token=signed.token.value; Path=/; HttpOnly; Max-Age=3600",
        )
        .setBody("""{"status":true,"token":"unsigned","user":{"id":"u1","phoneNumber":"+919876543210","phoneNumberVerified":true,"role":"farmer"}}"""),
    )

    val verify = client1.verifyOtp("+919876543210", "123456")
    assertTrue(verify.status)
    assertTrue(jar1.hasSessionCookie())

    val verifyReq = server.takeRequest()
    assertEquals("farmer://", verifyReq.getHeader("Origin"))
    assertEquals("/api/auth/phone-number/verify", verifyReq.path)

    // Simulate app restart with a fresh cookie jar backed by the same encrypted storage.
    val jar2 = PersistentSessionCookieJar(storage)
    assertTrue(jar2.hasSessionCookie())
    val client2 = FarmbridgeApiClient(server.url("/").toString(), jar2)

    server.enqueue(
      MockResponse()
        .setResponseCode(200)
        .setBody("""{"businessDate":"2026-12-17","price":{"businessDate":"2026-12-17","basePricePerKg":"245.5000","basePricePerQuintal":"24550.00","currency":"INR"}}"""),
    )
    val today = client2.getTodayPrice()
    assertEquals("245.5000", today.price?.basePricePerKg)

    val priceReq = server.takeRequest()
    assertTrue(priceReq.getHeader("Cookie")?.contains("better-auth.session_token=signed.token.value") == true)

    // Sign out must include Origin: farmer:// and clear stored cookies.
    server.enqueue(MockResponse().setResponseCode(200).setBody("""{"success":true}"""))
    client2.signOut()
    val signOutReq = server.takeRequest()
    assertEquals("farmer://", signOutReq.getHeader("Origin"))
    assertTrue(signOutReq.getHeader("Cookie")?.contains("better-auth.session_token=signed.token.value") == true)
    assertFalse(jar2.hasSessionCookie())
  }

  @Test
  fun parsesBothApiErrorAndBetterAuthErrorShapes() = runTest {
    val client = FarmbridgeApiClient(server.url("/").toString(), PersistentSessionCookieJar(InMemoryCookieStorage()))

    // Better Auth error shape: { code, message }
    server.enqueue(
      MockResponse()
        .setResponseCode(400)
        .setBody("""{"code":"INVALID_OTP","message":"Invalid OTP"}"""),
    )
    try {
      client.verifyOtp("+919876543210", "000000")
      fail("Expected FarmbridgeApiException")
    } catch (e: FarmbridgeApiException) {
      assertEquals("Invalid OTP", e.message)
      assertEquals(400, e.statusCode)
    }

    // Farmbridge API error shape: { error, fields }
    server.enqueue(
      MockResponse()
        .setResponseCode(422)
        .setBody("""{"error":"Offer price is below today's base price.","basePricePerKg":"245.5000","fields":{"offeredPricePerKg":["Must be at least 245.50"]}}"""),
    )
    try {
      client.submitQuote(
        SubmitQuoteRequest(
          offeredPricePerKg = "200",
          quantity = "2.5",
          quantityUnit = "quintal",
          moisturePercent = 7.5,
          beanCountPer100g = 110.0,
          readyOn = "2026-12-18",
          pickupAddressId = "addr-1",
          bankDetailId = "bank-1",
        ),
      )
      fail("Expected FarmbridgeApiException")
    } catch (e: FarmbridgeApiException) {
      assertEquals("Offer price is below today's base price.", e.message)
      assertEquals(422, e.statusCode)
      assertEquals("245.5000", e.basePricePerKg)
      assertNotNull(e.fields?.get("offeredPricePerKg"))
    }
  }

  @Test
  fun submitQuote_failsFastWhenOffline() = runTest {
    val offlineChecker = object : ConnectivityChecker {
      override fun isOnline(): Boolean = false
    }
    val client = FarmbridgeApiClient(
      baseUrl = server.url("/").toString(),
      cookieJar = PersistentSessionCookieJar(InMemoryCookieStorage()),
      connectivity = offlineChecker,
    )

    try {
      client.submitQuote(
        SubmitQuoteRequest(
          offeredPricePerKg = "250",
          quantity = "2.5",
          quantityUnit = "quintal",
          moisturePercent = 7.5,
          beanCountPer100g = 110.0,
          readyOn = "2026-12-18",
          pickupAddressId = "addr-1",
          bankDetailId = "bank-1",
        ),
      )
      fail("Expected offline error")
    } catch (e: FarmbridgeApiException) {
      assertTrue(e.isNetworkError)
      assertEquals(0, server.requestCount)
    }
  }
}
