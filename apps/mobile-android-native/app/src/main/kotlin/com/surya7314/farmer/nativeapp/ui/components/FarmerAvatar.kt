package com.surya7314.farmer.nativeapp.ui.components

import android.Manifest
import android.content.pm.PackageManager
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.Crossfade
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.surya7314.farmer.nativeapp.data.AvatarBitmapCache
import com.surya7314.farmer.nativeapp.data.AvatarImageProcessor
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiClient
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiException
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space
import kotlinx.coroutines.launch

/**
 * Displays the farmer's profile photo (loaded via OkHttp with session support + LruCache)
 * with a clean moss-green monogram fallback.
 */
@Composable
fun FarmerAvatar(
  avatarUrl: String?,
  initial: String,
  apiClient: FarmbridgeApiClient?,
  size: Dp,
  modifier: Modifier = Modifier,
  onClick: (() -> Unit)? = null,
) {
  val colors = FarmbridgeThemeTokens.colors
  val resolvedUrl = remember(avatarUrl, apiClient) { apiClient?.resolveMediaUrl(avatarUrl) }
  var bitmap by remember(resolvedUrl) {
    mutableStateOf<ImageBitmap?>(resolvedUrl?.let { AvatarBitmapCache.get(it) })
  }

  LaunchedEffect(resolvedUrl) {
    if (resolvedUrl == null || apiClient == null) {
      bitmap = null
      return@LaunchedEffect
    }
    AvatarBitmapCache.get(resolvedUrl)?.let { cached ->
      bitmap = cached
      return@LaunchedEffect
    }
    val bytes = apiClient.fetchMediaBytes(resolvedUrl) ?: return@LaunchedEffect
    val decoded = AvatarImageProcessor.decodeImageBitmap(bytes) ?: return@LaunchedEffect
    AvatarBitmapCache.put(resolvedUrl, decoded)
    bitmap = decoded
  }

  Surface(
    modifier = modifier
      .size(size)
      .clip(CircleShape)
      .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier),
    shape = CircleShape,
    color = colors.accent,
  ) {
    Crossfade(targetState = bitmap, label = "avatar_crossfade") { image ->
      if (image != null) {
        Image(
          bitmap = image,
          contentDescription = "Farmer profile photo",
          contentScale = ContentScale.Crop,
          modifier = Modifier.fillMaxSize(),
        )
      } else {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
          Text(
            text = initial,
            style = FarmbridgeTextStyles.Heading.copy(
              fontSize = (size.value * 0.42f).sp,
              fontWeight = FontWeight.Bold,
            ),
            color = colors.accentText,
          )
        }
      }
    }
  }
}

/**
 * Profile avatar with edit badge and a native Android bottom sheet offering
 * Camera capture (TakePicture + FileProvider), Android Photo Picker (PickVisualMedia),
 * and Remove photo.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EditableFarmerAvatar(
  avatarUrl: String?,
  initial: String,
  apiClient: FarmbridgeApiClient?,
  onAvatarUpdated: (String?) -> Unit,
  modifier: Modifier = Modifier,
  size: Dp = 96.dp,
) {
  val colors = FarmbridgeThemeTokens.colors
  val context = LocalContext.current
  val scope = rememberCoroutineScope()

  var sheetOpen by remember { mutableStateOf(false) }
  var busy by remember { mutableStateOf(false) }
  var error by remember { mutableStateOf<String?>(null) }
  var pendingCameraUri by remember { mutableStateOf<Uri?>(null) }

  fun uploadUri(uri: Uri) {
    if (apiClient == null || busy) return
    scope.launch {
      busy = true
      error = null
      try {
        val jpegBytes = AvatarImageProcessor.prepareAvatarJpeg(context, uri)
        val res = apiClient.uploadFarmerAvatar(jpegBytes)
        val resolved = apiClient.resolveMediaUrl(res.avatarUrl)
        if (resolved != null) {
          AvatarImageProcessor.decodeImageBitmap(jpegBytes)?.let { AvatarBitmapCache.put(resolved, it) }
        }
        onAvatarUpdated(res.avatarUrl)
        sheetOpen = false
      } catch (e: FarmbridgeApiException) {
        error = e.message
      } catch (e: Exception) {
        error = e.message ?: "Could not upload your photo. Try again."
      } finally {
        busy = false
      }
    }
  }

  val galleryLauncher = rememberLauncherForActivityResult(
    contract = ActivityResultContracts.PickVisualMedia(),
  ) { uri ->
    if (uri != null) uploadUri(uri)
  }

  val cameraLauncher = rememberLauncherForActivityResult(
    contract = ActivityResultContracts.TakePicture(),
  ) { success ->
    val uri = pendingCameraUri
    if (success && uri != null) uploadUri(uri)
  }

  fun launchCamera() {
    val uri = AvatarImageProcessor.createTempCameraUri(context)
    pendingCameraUri = uri
    cameraLauncher.launch(uri)
  }

  val cameraPermissionLauncher = rememberLauncherForActivityResult(
    contract = ActivityResultContracts.RequestPermission(),
  ) { granted ->
    if (granted) {
      launchCamera()
    } else {
      error = "Camera permission was denied. You can choose a photo from your gallery instead."
    }
  }

  Column(
    modifier = modifier,
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = Arrangement.spacedBy(Space.Two),
  ) {
    Box(
      modifier = Modifier
        .size(size)
        .clickable(enabled = !busy && apiClient != null) {
          error = null
          sheetOpen = true
        },
    ) {
      FarmerAvatar(
        avatarUrl = avatarUrl,
        initial = initial,
        apiClient = apiClient,
        size = size,
      )

      if (busy) {
        Box(
          modifier = Modifier
            .fillMaxSize()
            .clip(CircleShape)
            .background(colors.text.copy(alpha = 0.4f)),
          contentAlignment = Alignment.Center,
        ) {
          CircularProgressIndicator(
            modifier = Modifier.size(26.dp),
            strokeWidth = 2.5.dp,
            color = colors.accentText,
          )
        }
      } else {
        Box(
          modifier = Modifier
            .align(Alignment.BottomEnd)
            .size(30.dp)
            .clip(CircleShape)
            .background(colors.backgroundElement)
            .border(1.5.dp, colors.border, CircleShape),
          contentAlignment = Alignment.Center,
        ) {
          Icon(
            imageVector = Icons.Filled.Edit,
            contentDescription = "Change profile photo",
            tint = colors.accent,
            modifier = Modifier.size(15.dp),
          )
        }
      }
    }

    FieldErrorText(message = error)
  }

  if (sheetOpen) {
    ModalBottomSheet(
      onDismissRequest = { if (!busy) sheetOpen = false },
      sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
      containerColor = colors.background,
    ) {
      Column(
        modifier = Modifier
          .fillMaxWidth()
          .navigationBarsPadding()
          .padding(horizontal = Space.Page, vertical = Space.Three),
        verticalArrangement = Arrangement.spacedBy(Space.Three),
      ) {
        Text("Profile photo", style = FarmbridgeTextStyles.Heading, color = colors.text)

        FormErrorBanner(message = error)

        FarmbridgeButton(
          label = "Take photo with camera",
          enabled = !busy,
          onClick = {
            error = null
            val hasCamera = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
              PackageManager.PERMISSION_GRANTED
            if (hasCamera) {
              launchCamera()
            } else {
              cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
            }
          },
        )

        FarmbridgeButton(
          label = "Choose from gallery",
          outline = true,
          enabled = !busy,
          onClick = {
            error = null
            galleryLauncher.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
          },
        )

        if (!avatarUrl.isNullOrBlank() && apiClient != null) {
          Surface(
            modifier = Modifier
              .fillMaxWidth()
              .clip(RoundedCornerShape(Radius.Control))
              .clickable(enabled = !busy) {
                scope.launch {
                  busy = true
                  error = null
                  try {
                    apiClient.deleteFarmerAvatar()
                    onAvatarUpdated(null)
                    sheetOpen = false
                  } catch (e: FarmbridgeApiException) {
                    error = e.message
                  } finally {
                    busy = false
                  }
                }
              },
            shape = RoundedCornerShape(Radius.Control),
            color = colors.dangerSoft,
            border = BorderStroke(Space.Hairline, colors.danger.copy(alpha = 0.4f)),
          ) {
            Row(
              modifier = Modifier.padding(horizontal = Space.Four, vertical = Space.Three),
              horizontalArrangement = Arrangement.spacedBy(Space.Two, Alignment.CenterHorizontally),
              verticalAlignment = Alignment.CenterVertically,
            ) {
              Icon(Icons.Filled.Delete, contentDescription = null, tint = colors.danger, modifier = Modifier.size(18.dp))
              Text("Remove photo", style = FarmbridgeTextStyles.SmallBold, color = colors.danger)
            }
          }
        }
      }
    }
  }
}
