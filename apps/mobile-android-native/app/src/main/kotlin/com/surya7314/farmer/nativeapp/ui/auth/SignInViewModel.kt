package com.surya7314.farmer.nativeapp.ui.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiClient
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiException
import com.surya7314.farmer.nativeapp.domain.normalizePhoneInput
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class SignInUiState(
  val phoneDigits: String = "",
  val otpCode: String = "",
  val otpSent: Boolean = false,
  val sending: Boolean = false,
  val verifying: Boolean = false,
  val error: String? = null,
  val resendInSeconds: Int = 0,
  val signedIn: Boolean = false,
) {
  val fullPhoneNumber: String get() = "+91$phoneDigits"
  val canSendCode: Boolean get() = phoneDigits.length == PHONE_LENGTH && !sending
  val canVerifyCode: Boolean get() = otpCode.length == OTP_LENGTH && !verifying

  companion object {
    const val PHONE_LENGTH = 10
    const val OTP_LENGTH = 6
    const val RESEND_AFTER_SECONDS = 30
  }
}

class SignInViewModel(
  private val apiClient: FarmbridgeApiClient,
) : ViewModel() {

  private val _uiState = MutableStateFlow(SignInUiState())
  val uiState: StateFlow<SignInUiState> = _uiState.asStateFlow()

  private var countdownJob: Job? = null

  fun onPhoneChanged(input: String) {
    _uiState.update { state ->
      state.copy(
        phoneDigits = normalizePhoneInput(input, state.phoneDigits, SignInUiState.PHONE_LENGTH),
        error = null,
      )
    }
  }

  fun onOtpChanged(input: String) {
    val digits = input.filter { it.isDigit() }.take(SignInUiState.OTP_LENGTH)
    val shouldAutoVerify = digits.length == SignInUiState.OTP_LENGTH &&
      digits != _uiState.value.otpCode &&
      !_uiState.value.verifying
    _uiState.update { state ->
      state.copy(
        otpCode = digits,
        error = if (digits.isNotEmpty()) null else state.error,
      )
    }
    if (shouldAutoVerify) {
      verifyCode(digits)
    }
  }

  fun sendCode() {
    val current = _uiState.value
    if (current.sending) return
    if (current.phoneDigits.length != SignInUiState.PHONE_LENGTH) {
      _uiState.update { it.copy(error = "Enter your ${SignInUiState.PHONE_LENGTH}-digit mobile number.") }
      return
    }
    viewModelScope.launch {
      _uiState.update { it.copy(sending = true, error = null) }
      try {
        apiClient.sendOtp(current.fullPhoneNumber)
        _uiState.update {
          it.copy(
            sending = false,
            otpSent = true,
            otpCode = "",
            error = null,
          )
        }
        startResendCountdown()
      } catch (e: FarmbridgeApiException) {
        _uiState.update { it.copy(sending = false, error = e.message) }
      }
    }
  }

  fun verifyCode(codeOverride: String? = null) {
    val current = _uiState.value
    if (current.verifying) return
    val code = codeOverride ?: current.otpCode
    if (code.length != SignInUiState.OTP_LENGTH) {
      _uiState.update { it.copy(error = "Enter the ${SignInUiState.OTP_LENGTH}-digit code.") }
      return
    }
    viewModelScope.launch {
      _uiState.update { it.copy(verifying = true, error = null) }
      try {
        apiClient.verifyOtp(current.fullPhoneNumber, code)
        _uiState.update { it.copy(verifying = false, signedIn = true) }
      } catch (e: FarmbridgeApiException) {
        // Clear OTP cells so the next try starts clean, keeping the error visible.
        _uiState.update {
          it.copy(
            verifying = false,
            otpCode = "",
            error = e.message,
          )
        }
      }
    }
  }

  fun changeNumber() {
    countdownJob?.cancel()
    _uiState.update {
      it.copy(
        otpSent = false,
        otpCode = "",
        error = null,
        resendInSeconds = 0,
      )
    }
  }

  private fun startResendCountdown() {
    countdownJob?.cancel()
    countdownJob = viewModelScope.launch {
      for (remaining in SignInUiState.RESEND_AFTER_SECONDS downTo 1) {
        _uiState.update { it.copy(resendInSeconds = remaining) }
        delay(1_000)
      }
      _uiState.update { it.copy(resendInSeconds = 0) }
    }
  }

  companion object {
    fun factory(apiClient: FarmbridgeApiClient): ViewModelProvider.Factory =
      object : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
          return SignInViewModel(apiClient) as T
        }
      }
  }
}
