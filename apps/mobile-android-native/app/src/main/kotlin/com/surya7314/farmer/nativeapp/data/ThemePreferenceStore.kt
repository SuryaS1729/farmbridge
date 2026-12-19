package com.surya7314.farmer.nativeapp.data

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

enum class ThemeMode(val label: String) {
  SYSTEM("System"),
  LIGHT("Light"),
  DARK("Dark"),
}

class ThemePreferenceStore(context: Context) {
  private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
  private val _mode = MutableStateFlow(readSaved())
  val mode: StateFlow<ThemeMode> = _mode.asStateFlow()

  fun setMode(mode: ThemeMode) {
    _mode.value = mode
    prefs.edit().putString(KEY_THEME_MODE, mode.name).apply()
  }

  private fun readSaved(): ThemeMode {
    val raw = prefs.getString(KEY_THEME_MODE, null) ?: return ThemeMode.SYSTEM
    return ThemeMode.entries.firstOrNull { it.name == raw } ?: ThemeMode.SYSTEM
  }

  private companion object {
    const val PREFS_NAME = "farmbridge_ui_prefs"
    const val KEY_THEME_MODE = "theme_mode"
  }
}
