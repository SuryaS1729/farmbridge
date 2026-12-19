package com.surya7314.farmer.nativeapp

import android.app.Application
import com.surya7314.farmer.nativeapp.data.AndroidConnectivityChecker
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiClient
import com.surya7314.farmer.nativeapp.data.FarmerDataStore
import com.surya7314.farmer.nativeapp.data.KeystoreCookieStorage
import com.surya7314.farmer.nativeapp.data.PersistentSessionCookieJar
import com.surya7314.farmer.nativeapp.data.ThemePreferenceStore

class FarmbridgeApplication : Application() {
  lateinit var apiClient: FarmbridgeApiClient
    private set

  lateinit var dataStore: FarmerDataStore
    private set

  lateinit var themeStore: ThemePreferenceStore
    private set

  override fun onCreate() {
    super.onCreate()
    val cookieJar = PersistentSessionCookieJar(KeystoreCookieStorage(this))
    val connectivity = AndroidConnectivityChecker(this)
    apiClient = FarmbridgeApiClient(
      baseUrl = BuildConfig.API_BASE_URL,
      cookieJar = cookieJar,
      connectivity = connectivity,
    )
    dataStore = FarmerDataStore(apiClient)
    themeStore = ThemePreferenceStore(this)
  }
}
