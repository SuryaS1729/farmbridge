package com.surya7314.farmer.nativeapp.data

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl

/** Persistence abstraction so cookie jar logic is unit-testable without Android Keystore. */
interface CookieStorage {
  fun read(): String?
  fun write(value: String?)
}

/** In-memory storage for JVM unit tests. */
class InMemoryCookieStorage : CookieStorage {
  private var data: String? = null
  override fun read(): String? = data
  override fun write(value: String?) {
    data = value
  }
}

/**
 * Encrypts the serialized cookie list with an AES-256-GCM key kept in the Android Keystore,
 * storing the IV + ciphertext in private SharedPreferences.
 */
class KeystoreCookieStorage(context: Context) : CookieStorage {
  private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  override fun read(): String? {
    val encoded = prefs.getString(KEY_COOKIES, null) ?: return null
    return try {
      val combined = Base64.decode(encoded, Base64.NO_WRAP)
      if (combined.size <= GCM_IV_LENGTH) return null
      val iv = combined.copyOfRange(0, GCM_IV_LENGTH)
      val ciphertext = combined.copyOfRange(GCM_IV_LENGTH, combined.size)
      val cipher = Cipher.getInstance(TRANSFORMATION)
      cipher.init(Cipher.DECRYPT_MODE, getOrCreateSecretKey(), GCMParameterSpec(GCM_TAG_BITS, iv))
      String(cipher.doFinal(ciphertext), Charsets.UTF_8)
    } catch (_: Exception) {
      // Key invalidated or corrupted blob: drop it cleanly so user can sign in again.
      prefs.edit().remove(KEY_COOKIES).apply()
      null
    }
  }

  override fun write(value: String?) {
    if (value == null) {
      prefs.edit().remove(KEY_COOKIES).apply()
      return
    }
    try {
      val cipher = Cipher.getInstance(TRANSFORMATION)
      cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey())
      val iv = cipher.iv
      val ciphertext = cipher.doFinal(value.toByteArray(Charsets.UTF_8))
      val combined = ByteArray(iv.size + ciphertext.size)
      System.arraycopy(iv, 0, combined, 0, iv.size)
      System.arraycopy(ciphertext, 0, combined, iv.size, ciphertext.size)
      val encoded = Base64.encodeToString(combined, Base64.NO_WRAP)
      prefs.edit().putString(KEY_COOKIES, encoded).apply()
    } catch (_: Exception) {
      prefs.edit().remove(KEY_COOKIES).apply()
    }
  }

  private fun getOrCreateSecretKey(): SecretKey {
    val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
    val existing = keyStore.getKey(KEY_ALIAS, null) as? SecretKey
    if (existing != null) return existing

    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
    val spec = KeyGenParameterSpec.Builder(
      KEY_ALIAS,
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
    )
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .build()
    generator.init(spec)
    return generator.generateKey()
  }

  private companion object {
    const val ANDROID_KEYSTORE = "AndroidKeyStore"
    const val KEY_ALIAS = "farmbridge_session_cookie_aes_gcm"
    const val PREFS_NAME = "farmbridge_secure_session"
    const val KEY_COOKIES = "encrypted_cookies"
    const val TRANSFORMATION = "AES/GCM/NoPadding"
    const val GCM_IV_LENGTH = 12
    const val GCM_TAG_BITS = 128
  }
}

@Serializable
private data class StoredCookie(
  val name: String,
  val value: String,
  val expiresAt: Long,
  val domain: String,
  val path: String,
  val secure: Boolean,
  val httpOnly: Boolean,
  val hostOnly: Boolean,
)

/**
 * OkHttp CookieJar that persists Better Auth's signed session cookies
 * (`better-auth.session_token` over HTTP and `__Secure-better-auth.session_token` over HTTPS).
 */
class PersistentSessionCookieJar(
  private val storage: CookieStorage,
  private val nowMs: () -> Long = { System.currentTimeMillis() },
) : CookieJar {

  private val json = Json { ignoreUnknownKeys = true }
  private val lock = Any()
  private val cookies = linkedMapOf<String, Cookie>()

  init {
    restoreFromStorage()
  }

  override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
    synchronized(lock) {
      val now = nowMs()
      var changed = false
      for (cookie in cookies) {
        val key = cookieKey(cookie)
        if (cookie.expiresAt <= now || cookie.value.isEmpty()) {
          if (this.cookies.remove(key) != null) changed = true
        } else {
          this.cookies[key] = cookie
          changed = true
        }
      }
      if (changed) persistLocked()
    }
  }

  override fun loadForRequest(url: HttpUrl): List<Cookie> {
    synchronized(lock) {
      val now = nowMs()
      val expiredKeys = cookies.entries
        .filter { (_, cookie) -> cookie.expiresAt <= now }
        .map { it.key }
      if (expiredKeys.isNotEmpty()) {
        expiredKeys.forEach { cookies.remove(it) }
        persistLocked()
      }
      return cookies.values.filter { it.matches(url) }
    }
  }

  fun hasSessionCookie(): Boolean {
    synchronized(lock) {
      val now = nowMs()
      return cookies.values.any { cookie ->
        cookie.expiresAt > now &&
          (cookie.name == SESSION_COOKIE_HTTP || cookie.name == SESSION_COOKIE_HTTPS)
      }
    }
  }

  fun clear() {
    synchronized(lock) {
      cookies.clear()
      storage.write(null)
    }
  }

  private fun cookieKey(cookie: Cookie): String = "${cookie.domain}|${cookie.path}|${cookie.name}"

  private fun restoreFromStorage() {
    synchronized(lock) {
      val raw = storage.read() ?: return
      val decoded = try {
        json.decodeFromString<List<StoredCookie>>(raw)
      } catch (_: Exception) {
        storage.write(null)
        return
      }
      val now = nowMs()
      for (item in decoded) {
        if (item.expiresAt <= now) continue
        val builder = Cookie.Builder()
          .name(item.name)
          .value(item.value)
          .expiresAt(item.expiresAt)
          .path(item.path)
        if (item.hostOnly) builder.hostOnlyDomain(item.domain) else builder.domain(item.domain)
        if (item.secure) builder.secure()
        if (item.httpOnly) builder.httpOnly()
        val cookie = builder.build()
        cookies[cookieKey(cookie)] = cookie
      }
    }
  }

  private fun persistLocked() {
    if (cookies.isEmpty()) {
      storage.write(null)
      return
    }
    val serializable = cookies.values.map { c ->
      StoredCookie(
        name = c.name,
        value = c.value,
        expiresAt = c.expiresAt,
        domain = c.domain,
        path = c.path,
        secure = c.secure,
        httpOnly = c.httpOnly,
        hostOnly = c.hostOnly,
      )
    }
    storage.write(json.encodeToString(serializable))
  }

  companion object {
    const val SESSION_COOKIE_HTTP = "better-auth.session_token"
    const val SESSION_COOKIE_HTTPS = "__Secure-better-auth.session_token"
  }
}
