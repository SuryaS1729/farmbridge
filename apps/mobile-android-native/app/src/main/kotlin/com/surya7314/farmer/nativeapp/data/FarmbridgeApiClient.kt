package com.surya7314.farmer.nativeapp.data

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response as OkHttpResponse
import retrofit2.Response
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory

/**
 * Adds the trusted `Origin: farmer://` header required by Better Auth on POSTs to `/api/auth/`
 * routes (such as sign-out when sending the signed session cookie).
 */
class BetterAuthOriginInterceptor : Interceptor {
  override fun intercept(chain: Interceptor.Chain): OkHttpResponse {
    val original = chain.request()
    val builder = original.newBuilder()
      .header("Accept", "application/json")

    if (original.method.equals("POST", ignoreCase = true) &&
      original.url.encodedPath.startsWith("/api/auth/")
    ) {
      builder.header("Origin", TRUSTED_ORIGIN)
    }
    return chain.proceed(builder.build())
  }

  companion object {
    const val TRUSTED_ORIGIN = "farmer://"
  }
}

interface ConnectivityChecker {
  fun isOnline(): Boolean
}

class AndroidConnectivityChecker(context: Context) : ConnectivityChecker {
  private val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager

  override fun isOnline(): Boolean {
    val active = manager?.activeNetwork ?: return false
    val capabilities = manager.getNetworkCapabilities(active) ?: return false
    return capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
  }
}

class FarmbridgeApiException(
  override val message: String,
  val statusCode: Int? = null,
  val fields: Map<String, List<String>>? = null,
  val basePricePerKg: String? = null,
  val isNetworkError: Boolean = false,
) : Exception(message) {
  val isUnauthorized: Boolean get() = statusCode == 401
}

class FarmbridgeApiClient(
  baseUrl: String,
  private val cookieJar: PersistentSessionCookieJar,
  private val connectivity: ConnectivityChecker = object : ConnectivityChecker {
    override fun isOnline(): Boolean = true
  },
  ifscBaseUrl: String = "https://ifsc.razorpay.com",
) {
  private val json = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    encodeDefaults = true
  }

  private val jsonMediaType = "application/json; charset=utf-8".toMediaType()
  private val cleanBaseUrl = baseUrl.trimEnd('/')

  private val apiClient = OkHttpClient.Builder()
    .cookieJar(cookieJar)
    .addInterceptor(BetterAuthOriginInterceptor())
    .connectTimeout(15, TimeUnit.SECONDS)
    .readTimeout(20, TimeUnit.SECONDS)
    .writeTimeout(20, TimeUnit.SECONDS)
    // Fail fast on quote submissions and mutations; never silently retry POSTs.
    .retryOnConnectionFailure(false)
    .build()

  // Separate client without the Farmbridge cookie jar so session cookies are never sent externally.
  private val externalClient = OkHttpClient.Builder()
    .connectTimeout(6, TimeUnit.SECONDS)
    .readTimeout(6, TimeUnit.SECONDS)
    .retryOnConnectionFailure(false)
    .build()

  private val service: FarmbridgeApiService = Retrofit.Builder()
    .baseUrl("$cleanBaseUrl/")
    .client(apiClient)
    .addConverterFactory(json.asConverterFactory(jsonMediaType))
    .build()
    .create(FarmbridgeApiService::class.java)

  private val ifscService: IfscApiService = Retrofit.Builder()
    .baseUrl("${ifscBaseUrl.trimEnd('/')}/")
    .client(externalClient)
    .addConverterFactory(json.asConverterFactory(jsonMediaType))
    .build()
    .create(IfscApiService::class.java)

  fun hasStoredSession(): Boolean = cookieJar.hasSessionCookie()

  fun clearLocalSession() = cookieJar.clear()

  // --- Auth ---

  suspend fun sendOtp(phoneNumber: String): SendOtpResponse =
    executeCall { service.sendOtp(SendOtpRequest(phoneNumber)) }

  suspend fun verifyOtp(phoneNumber: String, code: String): VerifyOtpResponse =
    executeCall { service.verifyOtp(VerifyOtpRequest(phoneNumber, code)) }

  suspend fun getSession(): SessionResponse? = withContext(Dispatchers.IO) {
    ensureOnline()
    val response = try {
      service.getSessionRaw()
    } catch (_: IOException) {
      throw FarmbridgeApiException(message = CONNECTION_ERROR, isNetworkError = true)
    }
    if (!response.isSuccessful) {
      throw parseErrorResponse(response)
    }
    val raw = response.body()?.string()?.trim().orEmpty()
    if (raw.isEmpty() || raw == "null") {
      null
    } else {
      try {
        json.decodeFromString<SessionResponse>(raw)
      } catch (_: Exception) {
        throw FarmbridgeApiException("Farmbridge returned an unexpected response.", response.code())
      }
    }
  }

  suspend fun signOut() {
    try {
      executeCall { service.signOut() }
    } finally {
      cookieJar.clear()
    }
  }

  // --- Profile & Avatar ---

  suspend fun getFarmerProfile(): FarmerProfileResponse =
    executeCall { service.getFarmerProfile() }

  suspend fun saveFarmerProfile(input: FarmerProfileInput): FarmerProfileResponse =
    executeCall { service.saveFarmerProfile(input) }

  fun resolveMediaUrl(url: String?): String? {
    if (url.isNullOrBlank()) return null
    if (url.startsWith("http://", ignoreCase = true) || url.startsWith("https://", ignoreCase = true)) {
      return url
    }
    return if (url.startsWith("/")) "$cleanBaseUrl$url" else "$cleanBaseUrl/$url"
  }

  suspend fun uploadFarmerAvatar(jpegBytes: ByteArray): AvatarResponse {
    val part = MultipartBody.Part.createFormData(
      name = "file",
      filename = "avatar.jpg",
      body = jpegBytes.toRequestBody("image/jpeg".toMediaType()),
    )
    return executeCall { service.uploadFarmerAvatar(part) }
  }

  suspend fun deleteFarmerAvatar(): AvatarResponse =
    executeCall { service.deleteFarmerAvatar() }

  suspend fun fetchMediaBytes(url: String): ByteArray? = withContext(Dispatchers.IO) {
    val resolved = resolveMediaUrl(url) ?: return@withContext null
    val client = if (resolved.startsWith(cleanBaseUrl)) apiClient else externalClient
    val request = Request.Builder().url(resolved).get().build()
    runCatching {
      client.newCall(request).execute().use { res ->
        if (!res.isSuccessful) return@use null
        res.body?.bytes()
      }
    }.getOrNull()
  }

  // --- Prices ---

  suspend fun getTodayPrice(): TodayPriceResponse =
    executeCall { service.getTodayPrice() }

  suspend fun getPriceHistory(range: String): PriceHistoryResponse =
    executeCall { service.getPriceHistory(range) }

  // --- Quotes & Deals ---

  suspend fun getMyOffers(): MyOffersResponse =
    executeCall { service.getMyOffers() }

  suspend fun submitQuote(request: SubmitQuoteRequest): SubmitQuoteResponse {
    if (!connectivity.isOnline()) {
      throw FarmbridgeApiException(message = OFFLINE_QUOTE_ERROR, isNetworkError = true)
    }
    return executeCall { service.submitQuote(request) }
  }

  suspend fun reviseQuote(offerId: String, request: SubmitQuoteRequest): SubmitQuoteResponse {
    if (!connectivity.isOnline()) {
      throw FarmbridgeApiException(message = OFFLINE_QUOTE_ERROR, isNetworkError = true)
    }
    return executeCall { service.reviseQuote(offerId, request) }
  }

  suspend fun saveDealPickupLocation(
    dealId: String,
    request: SavePickupLocationRequest,
  ): SavePickupLocationResponse =
    executeCall { service.saveDealPickupLocation(dealId, request) }

  suspend fun requestPickupReschedule(
    dealId: String,
    request: CreateRescheduleRequestBody,
  ): RescheduleEnvelope =
    executeCall { service.requestPickupReschedule(dealId, request) }

  suspend fun withdrawPickupReschedule(dealId: String): WithdrawRescheduleResponse =
    executeCall { service.withdrawPickupReschedule(dealId) }

  suspend fun saveDealBankAccount(dealId: String, bankDetailId: String): SaveDealBankAccountResponse =
    executeCall { service.saveDealBankAccount(dealId, SaveDealBankAccountRequest(bankDetailId)) }

  // --- Addresses ---

  suspend fun getAddresses(): AddressesResponse =
    executeCall { service.getAddresses() }

  suspend fun createAddress(input: NewPickupAddressRequest): AddressEnvelope =
    executeCall { service.createAddress(input) }

  suspend fun updateAddress(id: String, input: NewPickupAddressRequest): AddressEnvelope =
    executeCall { service.updateAddress(id, input) }

  suspend fun setDefaultAddress(id: String) {
    executeUnit { service.setDefaultAddress(id) }
  }

  suspend fun deleteAddress(id: String) {
    executeUnit { service.deleteAddress(id) }
  }

  // --- Bank Accounts ---

  suspend fun getBankAccounts(): BankAccountsResponse =
    executeCall { service.getBankAccounts() }

  suspend fun createBankAccount(input: NewBankDetailsRequest): BankAccountEnvelope =
    executeCall { service.createBankAccount(input) }

  suspend fun updateBankAccount(id: String, input: NewBankDetailsRequest): BankAccountEnvelope =
    executeCall { service.updateBankAccount(id, input) }

  suspend fun setDefaultBankAccount(id: String) {
    executeUnit { service.setDefaultBankAccount(id) }
  }

  suspend fun removeBankAccount(id: String) {
    executeUnit { service.removeBankAccount(id) }
  }

  suspend fun revealBankAccount(id: String): RevealBankAccountResponse =
    executeCall { service.revealBankAccount(id) }

  /** Looks up bank and branch from Razorpay's public IFSC directory. Returns null on 404. */
  suspend fun lookupIfsc(ifsc: String): IfscBranch? = withContext(Dispatchers.IO) {
    val response = ifscService.lookupIfsc(ifsc)
    if (response.code() == 404) return@withContext null
    if (!response.isSuccessful) throw IOException("IFSC lookup failed (${response.code()})")
    val parsed = response.body() ?: return@withContext null
    val bank = parsed.bank?.takeIf { it.isNotBlank() } ?: return@withContext null
    val branch = parsed.branch?.takeIf { it.isNotBlank() } ?: return@withContext null
    IfscBranch(bank = bank, branch = branch, city = parsed.city)
  }

  private fun ensureOnline() {
    if (!connectivity.isOnline()) {
      throw FarmbridgeApiException(message = CONNECTION_ERROR, isNetworkError = true)
    }
  }

  private suspend fun <T> executeCall(block: suspend () -> Response<T>): T = withContext(Dispatchers.IO) {
    ensureOnline()
    val response = try {
      block()
    } catch (_: IOException) {
      throw FarmbridgeApiException(message = CONNECTION_ERROR, isNetworkError = true)
    } catch (_: SerializationException) {
      throw FarmbridgeApiException(message = "Farmbridge returned an unexpected response.")
    }
    if (!response.isSuccessful) {
      throw parseErrorResponse(response)
    }
    response.body()
      ?: throw FarmbridgeApiException(
        message = "Farmbridge returned an empty response.",
        statusCode = response.code(),
      )
  }

  private suspend fun executeUnit(block: suspend () -> Response<*>) = withContext(Dispatchers.IO) {
    ensureOnline()
    val response = try {
      block()
    } catch (_: IOException) {
      throw FarmbridgeApiException(message = CONNECTION_ERROR, isNetworkError = true)
    }
    if (!response.isSuccessful) {
      throw parseErrorResponse(response)
    }
  }

  private fun parseErrorResponse(response: Response<*>): FarmbridgeApiException {
    val rawBody = runCatching { response.errorBody()?.string().orEmpty() }.getOrDefault("")
    val errorBody = try {
      if (rawBody.isNotBlank()) json.decodeFromString<ApiErrorBody>(rawBody) else null
    } catch (_: Exception) {
      null
    }
    val message = errorBody?.error?.takeIf { it.isNotBlank() }
      ?: errorBody?.message?.takeIf { it.isNotBlank() }
      ?: "The request could not be completed (${response.code()})."
    return FarmbridgeApiException(
      message = message,
      statusCode = response.code(),
      fields = errorBody?.fields,
      basePricePerKg = errorBody?.basePricePerKg,
    )
  }

  companion object {
    const val CONNECTION_ERROR =
      "Could not reach Farmbridge. Check your connection and try again."
    const val OFFLINE_QUOTE_ERROR =
      "You are offline. Reconnect before submitting your quote so you see the latest price."
  }
}
