package com.surya7314.farmer.nativeapp.ui.components

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Place
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.surya7314.farmer.nativeapp.data.NativeLocationHelper
import com.surya7314.farmer.nativeapp.domain.AddressDraft
import com.surya7314.farmer.nativeapp.domain.QuoteErrorKey
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space
import java.util.Locale
import kotlinx.coroutines.launch

/**
 * Shared pickup address form with native Android GPS pinning, "Check in Maps" intent,
 * and optional Google Maps link field. Used on both AddressesScreen and QuoteScreen.
 */
@Composable
fun AddressFormFields(
  value: AddressDraft,
  errors: Map<QuoteErrorKey, String>,
  onChange: (AddressDraft, QuoteErrorKey) -> Unit,
  enabled: Boolean = true,
  modifier: Modifier = Modifier,
) {
  val colors = FarmbridgeThemeTokens.colors
  val context = LocalContext.current
  val scope = rememberCoroutineScope()

  var locating by remember { mutableStateOf(false) }
  var locationError by remember { mutableStateOf<String?>(null) }

  fun fetchGpsPin() {
    if (!enabled || locating) return
    scope.launch {
      locating = true
      locationError = null
      val pin = NativeLocationHelper.fetchCurrentPin(context)
      locating = false
      if (pin != null) {
        onChange(value.copy(latitude = pin.latitude, longitude = pin.longitude), QuoteErrorKey.PICKUP_ADDRESS)
      } else {
        locationError = "Could not read your GPS location right now. Try moving outdoors or paste a Google Maps link."
      }
    }
  }

  val permissionLauncher = rememberLauncherForActivityResult(
    contract = ActivityResultContracts.RequestMultiplePermissions(),
  ) { grants ->
    val granted = grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
      grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true
    if (granted) {
      fetchGpsPin()
    } else {
      locationError = "Location permission was denied. Enable it in Settings or paste a Google Maps link below."
    }
  }

  fun requestPinLocation() {
    if (!enabled || locating) return
    val hasFine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) ==
      PackageManager.PERMISSION_GRANTED
    val hasCoarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) ==
      PackageManager.PERMISSION_GRANTED
    if (hasFine || hasCoarse) {
      fetchGpsPin()
    } else {
      permissionLauncher.launch(
        arrayOf(
          Manifest.permission.ACCESS_FINE_LOCATION,
          Manifest.permission.ACCESS_COARSE_LOCATION,
        ),
      )
    }
  }

  val hasPin = !value.latitude.isNullOrBlank() && !value.longitude.isNullOrBlank()

  Column(
    modifier = modifier.fillMaxWidth(),
    verticalArrangement = Arrangement.spacedBy(Space.Three),
  ) {
    FarmbridgeInputField(
      label = "ADDRESS NAME",
      value = value.label,
      onValueChange = { onChange(value.copy(label = it.take(40)), QuoteErrorKey.ADDRESS_LABEL) },
      placeholder = "Home, Drying yard, Farm…",
      error = errors[QuoteErrorKey.ADDRESS_LABEL],
      enabled = enabled,
      keyboardOptions = KeyboardOptions(
        capitalization = KeyboardCapitalization.Words,
        imeAction = ImeAction.Next,
      ),
    )

    FarmbridgeInputField(
      label = "PICKUP ADDRESS",
      value = value.address,
      onValueChange = { onChange(value.copy(address = it.take(500)), QuoteErrorKey.ADDRESS_TEXT) },
      placeholder = "Village, landmark, and directions the driver can follow",
      error = errors[QuoteErrorKey.ADDRESS_TEXT],
      enabled = enabled,
      singleLine = false,
      minLines = 3,
    )

    Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
      Text(
        text = "MAP PIN FOR DRIVER (OPTIONAL)",
        style = FarmbridgeTextStyles.Label,
        color = colors.textSecondary,
      )

      if (hasPin) {
        val lat = value.latitude
        val lng = value.longitude
        val coordsDisplay = buildString {
          append(lat.toDoubleOrNull()?.let { String.format(Locale.US, "%.4f", it) } ?: lat)
          append(", ")
          append(lng.toDoubleOrNull()?.let { String.format(Locale.US, "%.4f", it) } ?: lng)
        }
        Surface(
          modifier = Modifier.fillMaxWidth(),
          shape = RoundedCornerShape(Radius.Control),
          color = colors.accentCard,
          border = BorderStroke(1.dp, colors.border),
        ) {
          Column(
            modifier = Modifier.padding(Space.Three),
            verticalArrangement = Arrangement.spacedBy(Space.Two),
          ) {
            Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.SpaceBetween,
              verticalAlignment = Alignment.CenterVertically,
            ) {
              Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
              ) {
                Icon(
                  imageVector = Icons.Filled.Place,
                  contentDescription = null,
                  tint = colors.accent,
                  modifier = Modifier.size(18.dp),
                )
                Text("GPS location pinned", style = FarmbridgeTextStyles.SmallBold, color = colors.text)
              }
              Text(
                text = coordsDisplay,
                style = FarmbridgeTextStyles.BodySmall.copy(
                  fontFamily = FontFamily.Monospace,
                  fontSize = 11.sp,
                ),
                color = colors.textSecondary,
              )
            }
            Row(
              horizontalArrangement = Arrangement.spacedBy(Space.Four),
              verticalAlignment = Alignment.CenterVertically,
            ) {
              Text(
                text = "Check in Maps",
                style = FarmbridgeTextStyles.SmallBold,
                color = colors.accent,
                modifier = Modifier.clickable {
                  val url = NativeLocationHelper.googleMapsUrl(lat, lng)
                  runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                },
              )
              Text(
                text = if (locating) "Updating…" else "Update pin",
                style = FarmbridgeTextStyles.SmallBold,
                color = colors.textSecondary,
                modifier = Modifier.clickable(enabled = enabled && !locating) { requestPinLocation() },
              )
              Text(
                text = "Remove",
                style = FarmbridgeTextStyles.SmallBold,
                color = colors.danger,
                modifier = Modifier.clickable(enabled = enabled && !locating) {
                  onChange(value.copy(latitude = null, longitude = null), QuoteErrorKey.PICKUP_ADDRESS)
                },
              )
            }
          }
        }
      } else {
        Surface(
          modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clickable(enabled = enabled && !locating) { requestPinLocation() },
          shape = RoundedCornerShape(Radius.Control),
          color = colors.backgroundElement,
          border = BorderStroke(1.dp, colors.border),
        ) {
          Row(
            modifier = Modifier.padding(horizontal = Space.Three, vertical = Space.Three),
            horizontalArrangement = Arrangement.spacedBy(Space.Two, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
          ) {
            if (locating) {
              CircularProgressIndicator(
                modifier = Modifier.size(16.dp),
                strokeWidth = 2.dp,
                color = colors.accent,
              )
            } else {
              Icon(
                imageVector = Icons.Filled.LocationOn,
                contentDescription = null,
                tint = colors.accent,
                modifier = Modifier.size(18.dp),
              )
            }
            Text(
              text = if (locating) "Getting GPS location…" else "Pin my current location",
              style = FarmbridgeTextStyles.SmallBold,
              color = colors.accent,
            )
          }
        }
      }

      FieldErrorText(message = locationError)

      FarmbridgeInputField(
        label = "OR GOOGLE MAPS LINK (OPTIONAL)",
        value = value.mapsUrl,
        onValueChange = { onChange(value.copy(mapsUrl = it.take(500)), QuoteErrorKey.ADDRESS_MAPS_URL) },
        placeholder = "https://maps.app.goo.gl/...",
        error = errors[QuoteErrorKey.ADDRESS_MAPS_URL],
        enabled = enabled,
        keyboardOptions = KeyboardOptions(
          keyboardType = KeyboardType.Uri,
          imeAction = ImeAction.Done,
        ),
      )
    }
  }
}
