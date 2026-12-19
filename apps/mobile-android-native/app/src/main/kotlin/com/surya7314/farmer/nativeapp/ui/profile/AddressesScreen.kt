package com.surya7314.farmer.nativeapp.ui.profile

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Home
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiClient
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiException
import com.surya7314.farmer.nativeapp.data.FarmerAddress
import com.surya7314.farmer.nativeapp.data.FarmerDataStore
import com.surya7314.farmer.nativeapp.data.NewPickupAddressRequest
import com.surya7314.farmer.nativeapp.domain.AddressDraft
import com.surya7314.farmer.nativeapp.domain.QuoteErrorKey
import com.surya7314.farmer.nativeapp.domain.validateAddressDraft
import com.surya7314.farmer.nativeapp.ui.components.AddressFormFields
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeButton
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeCard
import com.surya7314.farmer.nativeapp.ui.components.FormErrorBanner
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space
import kotlinx.coroutines.launch

private const val MAX_ADDRESSES = 10

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AddressesRoute(
  apiClient: FarmbridgeApiClient,
  dataStore: FarmerDataStore,
  onBack: () -> Unit,
  onSessionExpired: () -> Unit,
) {
  val snapshot by dataStore.state.collectAsStateWithLifecycle()
  val scope = rememberCoroutineScope()
  val colors = FarmbridgeThemeTokens.colors

  var busyKey by remember { mutableStateOf<String?>(null) }
  var listError by remember { mutableStateOf<String?>(null) }
  var editingId by remember { mutableStateOf<String?>(null) } // "new" or address.id
  var editingDraft by remember { mutableStateOf(AddressDraft()) }
  var sheetOpen by remember { mutableStateOf(false) }
  var sheetError by remember { mutableStateOf<String?>(null) }
  var fieldErrors by remember { mutableStateOf<Map<QuoteErrorKey, String>>(emptyMap()) }
  var deleteTarget by remember { mutableStateOf<FarmerAddress?>(null) }

  LaunchedEffect(Unit) {
    dataStore.refreshAddresses()
  }

  LaunchedEffect(snapshot.unauthorized) {
    if (snapshot.unauthorized) onSessionExpired()
  }

  val addresses = snapshot.addresses
  val isInitialLoading = !snapshot.addressesLoaded && snapshot.addressesError == null

  Column(
    modifier = Modifier
      .fillMaxSize()
      .background(colors.background)
      .verticalScroll(rememberScrollState())
      .statusBarsPadding()
      .navigationBarsPadding()
      .padding(horizontal = Space.Page, vertical = Space.Four),
    verticalArrangement = Arrangement.spacedBy(Space.Five),
  ) {
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      IconButton(onClick = onBack, modifier = Modifier.size(36.dp)) {
        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Go back", tint = colors.text)
      }
      Text("${addresses.size} / $MAX_ADDRESSES", style = FarmbridgeTextStyles.Label, color = colors.textSecondary)
    }

    Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
      Text("Addresses", style = FarmbridgeTextStyles.Display, color = colors.text)
      Text(
        "Choose one of these when you send a quote. The driver collects from that address.",
        style = FarmbridgeTextStyles.Body,
        color = colors.textSecondary,
      )
    }

    when {
      isInitialLoading -> CircularProgressIndicator(color = colors.accent)

      snapshot.addressesError != null && !snapshot.addressesLoaded -> {
        FarmbridgeCard(verticalSpacing = Space.Three) {
          Text(snapshot.addressesError!!, style = FarmbridgeTextStyles.Body, color = colors.textSecondary)
          FarmbridgeButton(
            label = "Try again",
            outline = true,
            onClick = { scope.launch { dataStore.refreshAddresses() } },
          )
        }
      }

      else -> {
        Column(verticalArrangement = Arrangement.spacedBy(Space.Three)) {
          Text("SAVED ADDRESSES", style = FarmbridgeTextStyles.Label, color = colors.textSecondary)

          if (addresses.isEmpty()) {
            FarmbridgeCard {
              Text(
                "No saved addresses yet. Add one here, or type one on your next quote and we'll save it.",
                style = FarmbridgeTextStyles.Body,
                color = colors.textSecondary,
              )
            }
          } else {
            Surface(
              modifier = Modifier.fillMaxWidth(),
              shape = RoundedCornerShape(Radius.Card),
              color = colors.backgroundElement,
              border = BorderStroke(Space.Hairline, colors.border),
            ) {
              Column {
                addresses.forEachIndexed { index, addr ->
                  Row(
                    modifier = Modifier
                      .fillMaxWidth()
                      .padding(Space.Four),
                    horizontalArrangement = Arrangement.spacedBy(Space.Three),
                    verticalAlignment = Alignment.Top,
                  ) {
                    Icon(Icons.Filled.Home, contentDescription = null, tint = colors.text, modifier = Modifier.size(22.dp))
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(Space.One)) {
                      Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(Space.Two),
                      ) {
                        Text(addr.label, style = FarmbridgeTextStyles.SmallBold, color = colors.text)
                        if (addr.isDefault) AddressTag("DEFAULT", highlighted = true)
                        if (!addr.latitude.isNullOrBlank() && !addr.longitude.isNullOrBlank()) {
                          AddressTag("GPS PIN", highlighted = false)
                        } else if (!addr.mapsUrl.isNullOrBlank()) {
                          AddressTag("MAPS LINK", highlighted = false)
                        }
                      }
                      Text(addr.address, style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
                      Row(
                        horizontalArrangement = Arrangement.spacedBy(Space.Four),
                        modifier = Modifier.padding(top = Space.Two),
                      ) {
                        Text(
                          text = "EDIT",
                          style = FarmbridgeTextStyles.SmallBold,
                          color = colors.accent,
                          modifier = Modifier.clickable(enabled = busyKey == null) {
                            listError = null
                            sheetError = null
                            fieldErrors = emptyMap()
                            editingId = addr.id
                            editingDraft = AddressDraft(
                              label = addr.label,
                              address = addr.address,
                              latitude = addr.latitude,
                              longitude = addr.longitude,
                              mapsUrl = addr.mapsUrl.orEmpty(),
                            )
                            sheetOpen = true
                          },
                        )
                        if (!addr.isDefault) {
                          Text(
                            text = if (busyKey == "default:${addr.id}") "SAVING…" else "MAKE DEFAULT",
                            style = FarmbridgeTextStyles.SmallBold,
                            color = colors.accent,
                            modifier = Modifier.clickable(enabled = busyKey == null) {
                              scope.launch {
                                busyKey = "default:${addr.id}"
                                listError = null
                                try {
                                  apiClient.setDefaultAddress(addr.id)
                                  dataStore.refreshAddresses()
                                } catch (e: FarmbridgeApiException) {
                                  listError = e.message
                                } finally {
                                  busyKey = null
                                }
                              }
                            },
                          )
                        }
                        Text(
                          text = if (busyKey == "delete:${addr.id}") "DELETING…" else "DELETE",
                          style = FarmbridgeTextStyles.SmallBold,
                          color = colors.danger,
                          modifier = Modifier.clickable(enabled = busyKey == null) {
                            deleteTarget = addr
                          },
                        )
                      }
                    }
                  }
                  if (index < addresses.lastIndex) {
                    HorizontalDivider(
                      color = colors.border.copy(alpha = 0.7f),
                      modifier = Modifier.padding(start = 52.dp),
                    )
                  }
                }
              }
            }
          }

          if (addresses.size < MAX_ADDRESSES) {
            FarmbridgeButton(
              label = "+ Add new address",
              outline = true,
              enabled = busyKey == null,
              onClick = {
                listError = null
                sheetError = null
                fieldErrors = emptyMap()
                editingId = "new"
                editingDraft = AddressDraft(label = if (addresses.isEmpty()) "Home" else "")
                sheetOpen = true
              },
            )
          }

          FormErrorBanner(message = listError)
        }
      }
    }
  }

  if (sheetOpen) {
    val isSavingSheet = busyKey == "save"
    ModalBottomSheet(
      onDismissRequest = { if (!isSavingSheet) sheetOpen = false },
      sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
      containerColor = colors.background,
    ) {
      Column(
        modifier = Modifier
          .fillMaxWidth()
          .verticalScroll(rememberScrollState())
          .navigationBarsPadding()
          .imePadding()
          .padding(horizontal = Space.Page, vertical = Space.Three),
        verticalArrangement = Arrangement.spacedBy(Space.Four),
      ) {
        Column(verticalArrangement = Arrangement.spacedBy(Space.One)) {
          Text(
            text = if (editingId == "new") "Add new address" else "Edit address",
            style = FarmbridgeTextStyles.Heading,
            color = colors.text,
          )
          Text(
            text = "Include a landmark or directions the driver can follow.",
            style = FarmbridgeTextStyles.BodySmall,
            color = colors.textSecondary,
          )
        }

        AddressFormFields(
          value = editingDraft,
          errors = fieldErrors,
          enabled = !isSavingSheet,
          onChange = { updated, cleared ->
            editingDraft = updated
            fieldErrors = fieldErrors - cleared
          },
        )

        FormErrorBanner(message = sheetError)

        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.spacedBy(Space.Three),
        ) {
          FarmbridgeButton(
            label = "Cancel",
            outline = true,
            enabled = !isSavingSheet,
            onClick = { sheetOpen = false },
            modifier = Modifier.weight(1f),
          )
          FarmbridgeButton(
            label = "Save address",
            loading = isSavingSheet,
            onClick = {
              val problems = validateAddressDraft(editingDraft)
              fieldErrors = problems
              if (problems.isNotEmpty()) return@FarmbridgeButton
              val lat = editingDraft.latitude?.trim()?.ifEmpty { null }
              val lng = editingDraft.longitude?.trim()?.ifEmpty { null }
              val req = NewPickupAddressRequest(
                label = editingDraft.label.trim(),
                address = editingDraft.address.trim(),
                latitude = if (lat != null && lng != null) lat else null,
                longitude = if (lat != null && lng != null) lng else null,
                mapsUrl = editingDraft.mapsUrl.trim().ifEmpty { null },
              )
              scope.launch {
                busyKey = "save"
                sheetError = null
                try {
                  if (editingId == "new") apiClient.createAddress(req)
                  else apiClient.updateAddress(editingId!!, req)
                  dataStore.refreshAddresses()
                  sheetOpen = false
                } catch (e: FarmbridgeApiException) {
                  sheetError = e.message
                } finally {
                  busyKey = null
                }
              }
            },
            modifier = Modifier.weight(1f),
          )
        }
      }
    }
  }

  val pendingDelete = deleteTarget
  if (pendingDelete != null) {
    AlertDialog(
      onDismissRequest = { deleteTarget = null },
      containerColor = colors.backgroundElement,
      titleContentColor = colors.text,
      textContentColor = colors.textSecondary,
      title = { Text("Delete \"${pendingDelete.label}\"?", style = FarmbridgeTextStyles.Subtitle) },
      text = { Text("Quotes and deals you already sent keep their address.", style = FarmbridgeTextStyles.Body) },
      confirmButton = {
        TextButton(
          onClick = {
            deleteTarget = null
            scope.launch {
              busyKey = "delete:${pendingDelete.id}"
              listError = null
              try {
                apiClient.deleteAddress(pendingDelete.id)
                dataStore.refreshAddresses()
              } catch (e: FarmbridgeApiException) {
                listError = e.message
              } finally {
                busyKey = null
              }
            }
          },
        ) {
          Text("Delete", color = colors.danger, style = FarmbridgeTextStyles.SmallBold)
        }
      },
      dismissButton = {
        TextButton(onClick = { deleteTarget = null }) {
          Text("Cancel", color = colors.accent, style = FarmbridgeTextStyles.SmallBold)
        }
      },
    )
  }
}

@Composable
private fun AddressTag(label: String, highlighted: Boolean) {
  val colors = FarmbridgeThemeTokens.colors
  Box(
    modifier = Modifier
      .clip(RoundedCornerShape(Radius.Chip))
      .background(if (highlighted) colors.accentSoft else colors.backgroundSubtle)
      .padding(horizontal = Space.Two, vertical = 2.dp),
  ) {
    Text(
      text = label,
      style = FarmbridgeTextStyles.Label,
      color = if (highlighted) colors.text else colors.textSecondary,
    )
  }
}
