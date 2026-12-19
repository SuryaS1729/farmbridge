package com.surya7314.farmer.nativeapp.data

import okhttp3.MultipartBody
import okhttp3.ResponseBody
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query

/** Declarative Retrofit contract for all Farmbridge farmer + Better Auth endpoints. */
interface FarmbridgeApiService {

  // --- Better Auth ---

  @POST("api/auth/phone-number/send-otp")
  suspend fun sendOtp(@Body body: SendOtpRequest): Response<SendOtpResponse>

  @POST("api/auth/phone-number/verify")
  suspend fun verifyOtp(@Body body: VerifyOtpRequest): Response<VerifyOtpResponse>

  @GET("api/auth/get-session")
  suspend fun getSessionRaw(): Response<ResponseBody>

  @POST("api/auth/sign-out")
  suspend fun signOut(@Body body: EmptyJsonBody = EmptyJsonBody()): Response<SignOutResponse>

  // --- Farmer Profile & Avatar ---

  @GET("api/farmer/profile")
  suspend fun getFarmerProfile(): Response<FarmerProfileResponse>

  @POST("api/farmer/profile")
  suspend fun saveFarmerProfile(@Body body: FarmerProfileInput): Response<FarmerProfileResponse>

  @Multipart
  @POST("api/farmer/avatar")
  suspend fun uploadFarmerAvatar(@Part file: MultipartBody.Part): Response<AvatarResponse>

  @DELETE("api/farmer/avatar")
  suspend fun deleteFarmerAvatar(): Response<AvatarResponse>

  // --- Cocoa Prices ---

  @GET("api/prices/today")
  suspend fun getTodayPrice(): Response<TodayPriceResponse>

  @GET("api/prices/history")
  suspend fun getPriceHistory(@Query("range") range: String): Response<PriceHistoryResponse>

  // --- Quotes & Deals ---

  @GET("api/offers/mine")
  suspend fun getMyOffers(): Response<MyOffersResponse>

  @POST("api/offers")
  suspend fun submitQuote(@Body body: SubmitQuoteRequest): Response<SubmitQuoteResponse>

  @POST("api/offers/{offerId}/revise")
  suspend fun reviseQuote(
    @Path("offerId") offerId: String,
    @Body body: SubmitQuoteRequest,
  ): Response<SubmitQuoteResponse>

  @POST("api/deals/{dealId}/pickup-location")
  suspend fun saveDealPickupLocation(
    @Path("dealId") dealId: String,
    @Body body: SavePickupLocationRequest,
  ): Response<SavePickupLocationResponse>

  @POST("api/deals/{dealId}/reschedule-request")
  suspend fun requestPickupReschedule(
    @Path("dealId") dealId: String,
    @Body body: CreateRescheduleRequestBody,
  ): Response<RescheduleEnvelope>

  @DELETE("api/deals/{dealId}/reschedule-request")
  suspend fun withdrawPickupReschedule(
    @Path("dealId") dealId: String,
  ): Response<WithdrawRescheduleResponse>

  @POST("api/deals/{dealId}/bank-details")
  suspend fun saveDealBankAccount(
    @Path("dealId") dealId: String,
    @Body body: SaveDealBankAccountRequest,
  ): Response<SaveDealBankAccountResponse>

  // --- Saved Addresses ---

  @GET("api/farmer/addresses")
  suspend fun getAddresses(): Response<AddressesResponse>

  @POST("api/farmer/addresses")
  suspend fun createAddress(@Body body: NewPickupAddressRequest): Response<AddressEnvelope>

  @PATCH("api/farmer/addresses/{addressId}")
  suspend fun updateAddress(
    @Path("addressId") addressId: String,
    @Body body: NewPickupAddressRequest,
  ): Response<AddressEnvelope>

  @POST("api/farmer/addresses/{addressId}/default")
  suspend fun setDefaultAddress(
    @Path("addressId") addressId: String,
    @Body body: EmptyJsonBody = EmptyJsonBody(),
  ): Response<ResponseBody>

  @DELETE("api/farmer/addresses/{addressId}")
  suspend fun deleteAddress(@Path("addressId") addressId: String): Response<ResponseBody>

  // --- Saved Bank Accounts ---

  @GET("api/farmer/bank-details")
  suspend fun getBankAccounts(): Response<BankAccountsResponse>

  @POST("api/farmer/bank-details")
  suspend fun createBankAccount(@Body body: NewBankDetailsRequest): Response<BankAccountEnvelope>

  @PATCH("api/farmer/bank-details/{bankDetailId}")
  suspend fun updateBankAccount(
    @Path("bankDetailId") bankDetailId: String,
    @Body body: NewBankDetailsRequest,
  ): Response<BankAccountEnvelope>

  @POST("api/farmer/bank-details/{bankDetailId}/default")
  suspend fun setDefaultBankAccount(
    @Path("bankDetailId") bankDetailId: String,
    @Body body: EmptyJsonBody = EmptyJsonBody(),
  ): Response<ResponseBody>

  @DELETE("api/farmer/bank-details/{bankDetailId}")
  suspend fun removeBankAccount(@Path("bankDetailId") bankDetailId: String): Response<ResponseBody>

  @POST("api/farmer/bank-details/{bankDetailId}/reveal")
  suspend fun revealBankAccount(
    @Path("bankDetailId") bankDetailId: String,
    @Body body: EmptyJsonBody = EmptyJsonBody(),
  ): Response<RevealBankAccountResponse>
}

/** Separate cookie-free Retrofit interface for Razorpay's public IFSC directory. */
interface IfscApiService {
  @GET("{ifsc}")
  suspend fun lookupIfsc(@Path("ifsc") ifsc: String): Response<RazorpayIfscResponse>
}
