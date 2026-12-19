package com.surya7314.farmer.nativeapp.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
class EmptyJsonBody

@Serializable
data class SendOtpRequest(
  val phoneNumber: String,
)

@Serializable
data class SendOtpResponse(
  val message: String? = null,
)

@Serializable
data class VerifyOtpRequest(
  val phoneNumber: String,
  val code: String,
)

@Serializable
data class AuthUser(
  val id: String,
  val name: String = "",
  val email: String = "",
  val emailVerified: Boolean = false,
  val image: String? = null,
  val phoneNumber: String = "",
  val phoneNumberVerified: Boolean = false,
  val role: String = "farmer",
)

@Serializable
data class AuthSession(
  val id: String,
  val userId: String,
  val expiresAt: String = "",
)

@Serializable
data class VerifyOtpResponse(
  val status: Boolean = false,
  val token: String? = null,
  val user: AuthUser? = null,
)

@Serializable
data class SessionResponse(
  val session: AuthSession,
  val user: AuthUser,
)

@Serializable
data class SignOutResponse(
  val success: Boolean = false,
)

@Serializable
data class ApiErrorBody(
  val error: String? = null,
  val message: String? = null,
  val code: String? = null,
  val fields: Map<String, List<String>>? = null,
  val basePricePerKg: String? = null,
)

@Serializable
data class DailyCocoaPrice(
  val businessDate: String,
  val basePricePerKg: String,
  val basePricePerQuintal: String,
  val currency: String = "INR",
)

@Serializable
data class TodayPriceResponse(
  val businessDate: String,
  val price: DailyCocoaPrice? = null,
)

@Serializable
data class PriceHistoryPoint(
  val businessDate: String,
  val basePricePerKg: String,
)

@Serializable
data class PriceHistoryResponse(
  val range: String,
  val from: String,
  val to: String,
  val points: List<PriceHistoryPoint> = emptyList(),
)

@Serializable
data class FarmerProfile(
  val aadhaarName: String? = null,
  val village: String? = null,
  val mandal: String? = null,
  val farmSizeAcres: String? = null,
  val cocoaTreeCount: Int? = null,
  val onboardedAt: String? = null,
)

@Serializable
data class FarmerProfileInput(
  val aadhaarName: String,
  val village: String,
  val mandal: String,
  val farmSizeAcres: String,
  val cocoaTreeCount: Int,
)

@Serializable
data class FarmerProfileResponse(
  val profile: FarmerProfile? = null,
  val avatarUrl: String? = null,
  val onboarded: Boolean = false,
)

@Serializable
data class AvatarResponse(
  val avatarUrl: String? = null,
)

@Serializable
data class FarmerAddress(
  val id: String,
  val label: String,
  val address: String,
  val latitude: String? = null,
  val longitude: String? = null,
  val mapsUrl: String? = null,
  val isDefault: Boolean = false,
  val createdAt: String = "",
)

@Serializable
data class AddressesResponse(
  val addresses: List<FarmerAddress> = emptyList(),
)

@Serializable
data class AddressEnvelope(
  val address: FarmerAddress,
)

@Serializable
data class MaskedBankAccount(
  val id: String,
  val label: String,
  val isDefault: Boolean = false,
  val accountHolderName: String,
  val accountNumberLast4: String,
  val ifsc: String,
  val bankName: String? = null,
  val branchName: String? = null,
  val upiId: String? = null,
  val updatedAt: String = "",
)

@Serializable
data class BankAccountsResponse(
  val accounts: List<MaskedBankAccount> = emptyList(),
)

@Serializable
data class BankAccountEnvelope(
  val account: MaskedBankAccount,
)

@Serializable
data class RevealBankAccountResponse(
  val accountNumber: String,
)

@Serializable
data class BankAccountSummary(
  val id: String,
  val label: String,
  val accountNumberLast4: String,
  val upiId: String? = null,
  val removed: Boolean = false,
)

@Serializable
data class FarmerDispatch(
  val driverName: String,
  val driverPhoneNumber: String,
  val vehicleNumber: String? = null,
  val dispatchedAt: String = "",
  val handoffOtp: String? = null,
  val handoffVerified: Boolean = false,
)

@Serializable
data class PickupRescheduleRequest(
  val id: String,
  val currentPickupDate: String,
  val requestedPickupDate: String,
  val approvedPickupDate: String? = null,
  val reason: String? = null,
  val status: String, // pending | approved | declined | withdrawn | cancelled
  val requestedAt: String = "",
  val decidedAt: String? = null,
  val adminNote: String? = null,
)

@Serializable
data class FarmerPayment(
  val id: String,
  val amount: String,
  val paidOn: String,
  val method: String, // upi | bank_transfer
  val reference: String? = null,
)

@Serializable
data class FarmerOffer(
  val id: String,
  val offeredPricePerKg: String,
  val quantityKg: String,
  val quantityQuintals: String,
  val moisturePercent: String,
  val beanCountPer100g: String,
  val readyOn: String,
  val offerPickupLocation: String? = null,
  val status: String,
  val rejectionReason: String? = null,
  val submittedAt: String = "",
  val expiresAt: String,
  val dealId: String? = null,
  val dealStatus: String? = null, // open | completed | cancelled
  val acceptedAt: String? = null,
  val dealOfferedPricePerKg: String? = null,
  val dealQuantityKg: String? = null,
  val dealQuantityQuintals: String? = null,
  val dealMoisturePercent: String? = null,
  val dealBeanCountPer100g: String? = null,
  val dealReadyOn: String? = null,
  val pickupLocation: String? = null,
  val pickupLatitude: String? = null,
  val pickupLongitude: String? = null,
  val pickupMapsUrl: String? = null,
  val pickupScheduledOn: String? = null,
  val dispatch: FarmerDispatch? = null,
  val rescheduleRequest: PickupRescheduleRequest? = null,
  val collectedOn: String? = null,
  val collectedWeightKg: String? = null,
  val collectedWeightQuintals: String? = null,
  val acceptedWeightKg: String? = null,
  val acceptedWeightQuintals: String? = null,
  val inspectionNotes: String? = null,
  val payableAmount: String? = null,
  val paidAmount: String = "0",
  val outstandingAmount: String? = null,
  val paymentStatus: String = "not_inspected", // not_inspected | unpaid | part_paid | paid
  val payments: List<FarmerPayment> = emptyList(),
  val bankAccount: BankAccountSummary? = null,
)

@Serializable
data class MyOffersResponse(
  val offers: List<FarmerOffer> = emptyList(),
)

@Serializable
data class NewPickupAddressRequest(
  val label: String,
  val address: String,
  val latitude: String? = null,
  val longitude: String? = null,
  val mapsUrl: String? = null,
)

@Serializable
data class NewBankDetailsRequest(
  val label: String,
  val accountHolderName: String,
  val accountNumber: String,
  val ifsc: String,
  val bankName: String? = null,
  val branchName: String? = null,
  val upiId: String? = null,
)

@Serializable
data class SubmitQuoteRequest(
  val offeredPricePerKg: String,
  val quantity: String,
  val quantityUnit: String,
  val moisturePercent: Double,
  val beanCountPer100g: Double,
  val readyOn: String,
  val pickupAddressId: String? = null,
  val newPickupAddress: NewPickupAddressRequest? = null,
  val bankDetailId: String? = null,
  val newBankDetails: NewBankDetailsRequest? = null,
)

@Serializable
data class SubmittedOffer(
  val id: String,
  val offeredPricePerKg: String,
  val quantityKg: String,
  val moisturePercent: String,
  val beanCountPer100g: String,
  val readyOn: String,
  val status: String,
  val expiresAt: String,
)

@Serializable
data class SubmitQuoteResponse(
  val offer: SubmittedOffer,
)

@Serializable
data class SavePickupLocationRequest(
  val pickupLocation: String,
  val pickupLatitude: String? = null,
  val pickupLongitude: String? = null,
  val pickupMapsUrl: String? = null,
)

@Serializable
data class SavePickupLocationResponse(
  val pickupLocation: String,
  val pickupLatitude: String? = null,
  val pickupLongitude: String? = null,
  val pickupMapsUrl: String? = null,
)

@Serializable
data class CreateRescheduleRequestBody(
  val requestedPickupDate: String,
  val reason: String? = null,
)

@Serializable
data class RescheduleEnvelope(
  val rescheduleRequest: PickupRescheduleRequest,
)

@Serializable
data class WithdrawRescheduleResponse(
  val withdrawn: Boolean = false,
)

@Serializable
data class SaveDealBankAccountRequest(
  val bankDetailId: String,
)

@Serializable
data class SaveDealBankAccountResponse(
  val bankDetailId: String,
)

@Serializable
data class RazorpayIfscResponse(
  @SerialName("BANK") val bank: String? = null,
  @SerialName("BRANCH") val branch: String? = null,
  @SerialName("CITY") val city: String? = null,
)

data class IfscBranch(
  val bank: String,
  val branch: String,
  val city: String? = null,
)
