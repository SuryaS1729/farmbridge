package com.surya7314.farmer.nativeapp.data

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Looper
import android.util.LruCache
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.Locale
import kotlin.coroutines.resume
import kotlin.math.max
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/** Lightweight in-memory avatar cache keyed by resolved URL. */
object AvatarBitmapCache {
  private val cache = LruCache<String, ImageBitmap>(12)

  fun get(key: String): ImageBitmap? = cache.get(key)
  fun put(key: String, bitmap: ImageBitmap) {
    cache.put(key, bitmap)
  }
  fun clear() = cache.evictAll()
}

object AvatarImageProcessor {
  private const val MAX_DIMENSION = 1024

  fun createTempCameraUri(context: Context): Uri {
    val dir = File(context.cacheDir, "camera").apply { mkdirs() }
    val file = File(dir, "avatar_${System.currentTimeMillis()}.jpg")
    return FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
  }

  /**
   * Decodes, respects EXIF rotation, downscales to <= 1024px on the longest edge,
   * and encodes as a clean JPEG byte array ready for multipart upload.
   */
  suspend fun prepareAvatarJpeg(context: Context, uri: Uri): ByteArray = withContext(Dispatchers.IO) {
    val resolver = context.contentResolver

    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
      ?: error("Could not read selected photo.")

    val longest = max(bounds.outWidth, bounds.outHeight).coerceAtLeast(1)
    var sampleSize = 1
    while (longest / (sampleSize * 2) >= MAX_DIMENSION) {
      sampleSize *= 2
    }

    val decoded = resolver.openInputStream(uri)?.use { stream ->
      BitmapFactory.decodeStream(stream, null, BitmapFactory.Options().apply { inSampleSize = sampleSize })
    } ?: error("Could not decode photo.")

    val rotationDegrees = resolver.openInputStream(uri)?.use { stream ->
      runCatching {
        when (ExifInterface(stream).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
          ExifInterface.ORIENTATION_ROTATE_90 -> 90f
          ExifInterface.ORIENTATION_ROTATE_180 -> 180f
          ExifInterface.ORIENTATION_ROTATE_270 -> 270f
          else -> 0f
        }
      }.getOrDefault(0f)
    } ?: 0f

    val scale = (MAX_DIMENSION.toFloat() / max(decoded.width, decoded.height).toFloat()).coerceAtMost(1f)
    val matrix = Matrix().apply {
      if (scale < 1f) postScale(scale, scale)
      if (rotationDegrees != 0f) postRotate(rotationDegrees)
    }

    val finalBitmap = if (scale < 1f || rotationDegrees != 0f) {
      Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true).also {
        if (it !== decoded) decoded.recycle()
      }
    } else {
      decoded
    }

    val output = ByteArrayOutputStream()
    finalBitmap.compress(Bitmap.CompressFormat.JPEG, 85, output)
    finalBitmap.recycle()
    output.toByteArray()
  }

  fun decodeImageBitmap(bytes: ByteArray): ImageBitmap? {
    val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
    return bitmap.asImageBitmap()
  }
}

data class GpsPin(
  val latitude: String,
  val longitude: String,
)

/**
 * Pure Android platform LocationManager helper (no Play Services dependency).
 * Tries GPS + Network providers and returns formatted 6-decimal coordinates.
 */
object NativeLocationHelper {

  @SuppressLint("MissingPermission")
  suspend fun fetchCurrentPin(context: Context): GpsPin? {
    val manager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
    val providers = buildList {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
        runCatching { manager.isProviderEnabled(LocationManager.FUSED_PROVIDER) }.getOrDefault(false)
      ) {
        add(LocationManager.FUSED_PROVIDER)
      }
      if (runCatching { manager.isProviderEnabled(LocationManager.GPS_PROVIDER) }.getOrDefault(false)) {
        add(LocationManager.GPS_PROVIDER)
      }
      if (runCatching { manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER) }.getOrDefault(false)) {
        add(LocationManager.NETWORK_PROVIDER)
      }
    }

    for (provider in providers) {
      val loc = withTimeoutOrNull(10_000L) {
        requestSingleLocation(context, manager, provider)
      }
      if (loc != null) return loc.toGpsPin()
    }

    // Fallback to most recent known location if provider timed out indoors.
    val bestLast = providers
      .mapNotNull { runCatching { manager.getLastKnownLocation(it) }.getOrNull() }
      .maxByOrNull { it.time }
    return bestLast?.toGpsPin()
  }

  @SuppressLint("MissingPermission")
  private suspend fun requestSingleLocation(
    context: Context,
    manager: LocationManager,
    provider: String,
  ): Location? = suspendCancellableCoroutine { cont ->
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val signal = CancellationSignal()
      cont.invokeOnCancellation { signal.cancel() }
      try {
        manager.getCurrentLocation(
          provider,
          signal,
          ContextCompat.getMainExecutor(context),
        ) { location ->
          if (cont.isActive) cont.resume(location)
        }
      } catch (_: Exception) {
        if (cont.isActive) cont.resume(null)
      }
    } else {
      val listener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
          manager.removeUpdates(this)
          if (cont.isActive) cont.resume(location)
        }
        @Deprecated("Deprecated in API 29")
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
        override fun onProviderEnabled(provider: String) = Unit
        override fun onProviderDisabled(provider: String) = Unit
      }
      cont.invokeOnCancellation {
        runCatching { manager.removeUpdates(listener) }
      }
      try {
        @Suppress("DEPRECATION")
        manager.requestSingleUpdate(provider, listener, Looper.getMainLooper())
      } catch (_: Exception) {
        if (cont.isActive) cont.resume(null)
      }
    }
  }

  private fun Location.toGpsPin(): GpsPin = GpsPin(
    latitude = String.format(Locale.US, "%.6f", latitude),
    longitude = String.format(Locale.US, "%.6f", longitude),
  )

  fun googleMapsUrl(latitude: String, longitude: String): String =
    "https://www.google.com/maps/search/?api=1&query=${Uri.encode("$latitude,$longitude")}"
}
