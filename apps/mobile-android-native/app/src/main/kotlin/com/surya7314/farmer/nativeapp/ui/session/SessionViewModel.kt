package com.surya7314.farmer.nativeapp.ui.session

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.surya7314.farmer.nativeapp.data.AuthUser
import com.surya7314.farmer.nativeapp.data.AvatarBitmapCache
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiClient
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiException
import com.surya7314.farmer.nativeapp.data.FarmerDataStore
import com.surya7314.farmer.nativeapp.data.FarmerProfile
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

sealed interface SessionUiState {
  data object Loading : SessionUiState
  data object SignedOut : SessionUiState
  data class AdminAccount(val user: AuthUser) : SessionUiState
  data class NeedsOnboarding(val user: AuthUser) : SessionUiState
  data class Ready(
    val user: AuthUser,
    val profile: FarmerProfile?,
    val avatarUrl: String?,
  ) : SessionUiState
  data class ConnectionError(val message: String) : SessionUiState
}

class SessionViewModel(
  private val apiClient: FarmbridgeApiClient,
  private val dataStore: FarmerDataStore,
) : ViewModel() {

  private val _state = MutableStateFlow<SessionUiState>(SessionUiState.Loading)
  val state: StateFlow<SessionUiState> = _state.asStateFlow()

  private val _signingOut = MutableStateFlow(false)
  val signingOut: StateFlow<Boolean> = _signingOut.asStateFlow()

  init {
    refreshSession()
  }

  fun refreshSession() {
    viewModelScope.launch {
      _state.value = SessionUiState.Loading
      if (!apiClient.hasStoredSession()) {
        dataStore.clear()
        AvatarBitmapCache.clear()
        _state.value = SessionUiState.SignedOut
        return@launch
      }
      try {
        val session = apiClient.getSession()
        if (session == null) {
          apiClient.clearLocalSession()
          dataStore.clear()
          AvatarBitmapCache.clear()
          _state.value = SessionUiState.SignedOut
          return@launch
        }
        if (session.user.role == "admin") {
          _state.value = SessionUiState.AdminAccount(session.user)
          return@launch
        }
        val profileResponse = apiClient.getFarmerProfile()
        if (!profileResponse.onboarded) {
          _state.value = SessionUiState.NeedsOnboarding(session.user)
        } else {
          _state.value = SessionUiState.Ready(
            user = session.user,
            profile = profileResponse.profile,
            avatarUrl = profileResponse.avatarUrl,
          )
        }
      } catch (e: FarmbridgeApiException) {
        if (e.isUnauthorized) {
          apiClient.clearLocalSession()
          dataStore.clear()
          AvatarBitmapCache.clear()
          _state.value = SessionUiState.SignedOut
        } else {
          _state.value = SessionUiState.ConnectionError(e.message)
        }
      }
    }
  }

  fun onSignedIn() {
    dataStore.clear()
    AvatarBitmapCache.clear()
    refreshSession()
  }

  fun onProfileSaved(profile: FarmerProfile?, avatarUrl: String? = null) {
    when (val current = _state.value) {
      is SessionUiState.NeedsOnboarding -> {
        _state.value = SessionUiState.Ready(current.user, profile, avatarUrl)
      }
      is SessionUiState.Ready -> {
        _state.value = current.copy(profile = profile, avatarUrl = avatarUrl ?: current.avatarUrl)
      }
      else -> refreshSession()
    }
  }

  fun onAvatarUpdated(avatarUrl: String?) {
    val current = _state.value
    if (current is SessionUiState.Ready) {
      _state.value = current.copy(avatarUrl = avatarUrl)
    }
  }

  fun signOut() {
    if (_signingOut.value) return
    viewModelScope.launch {
      _signingOut.value = true
      try {
        apiClient.signOut()
      } catch (_: Exception) {
        apiClient.clearLocalSession()
      } finally {
        dataStore.clear()
        AvatarBitmapCache.clear()
        _signingOut.value = false
        _state.value = SessionUiState.SignedOut
      }
    }
  }

  companion object {
    fun factory(
      apiClient: FarmbridgeApiClient,
      dataStore: FarmerDataStore,
    ): ViewModelProvider.Factory =
      object : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
          return SessionViewModel(apiClient, dataStore) as T
        }
      }
  }
}
