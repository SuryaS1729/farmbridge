package com.surya7314.farmer.nativeapp.ui.profile

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiClient
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiException
import com.surya7314.farmer.nativeapp.data.FarmerProfile
import com.surya7314.farmer.nativeapp.data.FarmerProfileInput
import com.surya7314.farmer.nativeapp.domain.FarmDetailsDraft
import com.surya7314.farmer.nativeapp.domain.FarmFieldKey
import com.surya7314.farmer.nativeapp.domain.formatIndianPhone
import com.surya7314.farmer.nativeapp.domain.formatPricePerKg
import com.surya7314.farmer.nativeapp.domain.sanitizeAcresInput
import com.surya7314.farmer.nativeapp.domain.validateFarmDetailsDraft
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeButton
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeCard
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeInputField
import com.surya7314.farmer.nativeapp.ui.components.FormErrorBanner
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTheme
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space
import kotlinx.coroutines.launch

@Composable
fun OnboardingScreen(
  phoneNumber: String,
  apiClient: FarmbridgeApiClient,
  signingOut: Boolean,
  onCompleted: (FarmerProfile?) -> Unit,
  onSignOut: () -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  Column(
    modifier = Modifier
      .fillMaxSize()
      .background(colors.background)
      .verticalScroll(rememberScrollState())
      .statusBarsPadding()
      .navigationBarsPadding()
      .imePadding()
      .padding(horizontal = Space.Page, vertical = Space.Four),
    verticalArrangement = Arrangement.spacedBy(Space.Five),
  ) {
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Text("WELCOME TO FARMBRIDGE", style = FarmbridgeTextStyles.Label, color = colors.accent)
      FarmbridgeButton(
        label = if (signingOut) "Signing out…" else "Sign out",
        outline = true,
        enabled = !signingOut,
        onClick = onSignOut,
        modifier = Modifier.fillMaxWidth(0.38f),
      )
    }

    Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
      Text("Tell us about your farm.", style = FarmbridgeTextStyles.Display, color = colors.text)
      Text(
        "You only do this once. It helps the buying team know who they're buying cocoa from.",
        style = FarmbridgeTextStyles.Body,
        color = colors.textSecondary,
      )
    }

    FarmbridgeCard(contentPadding = Space.Five) {
      FarmDetailsFormContent(
        initial = null,
        phoneNumber = phoneNumber,
        submitLabel = "Save and continue  →",
        onSubmit = { input ->
          val response = apiClient.saveFarmerProfile(input)
          onCompleted(response.profile)
        },
      )
    }
  }
}

@Composable
fun FarmDetailsScreen(
  profile: FarmerProfile?,
  phoneNumber: String,
  apiClient: FarmbridgeApiClient,
  onBack: () -> Unit,
  onSaved: (FarmerProfile?) -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  Column(
    modifier = Modifier
      .fillMaxSize()
      .background(colors.background)
      .verticalScroll(rememberScrollState())
      .statusBarsPadding()
      .navigationBarsPadding()
      .imePadding()
      .padding(horizontal = Space.Page, vertical = Space.Four),
    verticalArrangement = Arrangement.spacedBy(Space.Five),
  ) {
    Row(
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(Space.Two),
    ) {
      IconButton(onClick = onBack, modifier = Modifier.size(36.dp)) {
        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Go back", tint = colors.text)
      }
      Text("Farm details", style = FarmbridgeTextStyles.Subtitle, color = colors.text)
    }

    FarmbridgeCard(contentPadding = Space.Five) {
      FarmDetailsFormContent(
        initial = profile,
        phoneNumber = phoneNumber,
        submitLabel = "Save changes",
        onSubmit = { input ->
          val response = apiClient.saveFarmerProfile(input)
          onSaved(response.profile)
        },
      )
    }
  }
}

@Composable
fun FarmDetailsFormContent(
  initial: FarmerProfile?,
  phoneNumber: String,
  submitLabel: String,
  onSubmit: suspend (FarmerProfileInput) -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  val scope = rememberCoroutineScope()

  var draft by remember(initial) {
    mutableStateOf(
      FarmDetailsDraft(
        aadhaarName = initial?.aadhaarName.orEmpty(),
        village = initial?.village.orEmpty(),
        mandal = initial?.mandal.orEmpty(),
        farmSizeAcres = initial?.farmSizeAcres?.let(::formatPricePerKg).orEmpty(),
        cocoaTreeCount = initial?.cocoaTreeCount?.toString().orEmpty(),
      ),
    )
  }
  var errors by remember { mutableStateOf<Map<FarmFieldKey, String>>(emptyMap()) }
  var formError by remember { mutableStateOf<String?>(null) }
  var saving by remember { mutableStateOf(false) }

  Column(verticalArrangement = Arrangement.spacedBy(Space.Four)) {
    FarmbridgeInputField(
      label = "NAME (AS ON AADHAAR CARD)",
      value = draft.aadhaarName,
      onValueChange = {
        draft = draft.copy(aadhaarName = it.take(100))
        errors = errors - FarmFieldKey.AADHAAR_NAME
      },
      placeholder = "e.g. Kollu Venkata Rao",
      error = errors[FarmFieldKey.AADHAAR_NAME],
      enabled = !saving,
      keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next),
    )

    Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
      Text("CONTACT NUMBER", style = FarmbridgeTextStyles.Label, color = colors.textSecondary)
      Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(Radius.Control),
        color = colors.backgroundSubtle,
        border = BorderStroke(1.dp, colors.border),
      ) {
        Row(
          modifier = Modifier.padding(horizontal = Space.Three, vertical = Space.Four),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Text(formatIndianPhone(phoneNumber), style = FarmbridgeTextStyles.Body, color = colors.text)
          Text("VERIFIED", style = FarmbridgeTextStyles.Label, color = colors.accent)
        }
      }
    }

    FarmbridgeInputField(
      label = "VILLAGE",
      value = draft.village,
      onValueChange = {
        draft = draft.copy(village = it.take(80))
        errors = errors - FarmFieldKey.VILLAGE
      },
      placeholder = "Village name",
      error = errors[FarmFieldKey.VILLAGE],
      enabled = !saving,
      keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next),
    )

    FarmbridgeInputField(
      label = "MANDAL",
      value = draft.mandal,
      onValueChange = {
        draft = draft.copy(mandal = it.take(80))
        errors = errors - FarmFieldKey.MANDAL
      },
      placeholder = "Mandal name",
      error = errors[FarmFieldKey.MANDAL],
      enabled = !saving,
      keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next),
    )

    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.spacedBy(Space.Three),
    ) {
      FarmbridgeInputField(
        label = "FARM SIZE (ACRES)",
        value = draft.farmSizeAcres,
        onValueChange = {
          draft = draft.copy(farmSizeAcres = sanitizeAcresInput(it))
          errors = errors - FarmFieldKey.FARM_SIZE_ACRES
        },
        placeholder = "2.5",
        error = errors[FarmFieldKey.FARM_SIZE_ACRES],
        enabled = !saving,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Next),
        modifier = Modifier.weight(1f),
      )
      FarmbridgeInputField(
        label = "COCOA TREES",
        value = draft.cocoaTreeCount,
        onValueChange = {
          draft = draft.copy(cocoaTreeCount = it.filter { ch -> ch.isDigit() }.take(8))
          errors = errors - FarmFieldKey.COCOA_TREE_COUNT
        },
        placeholder = "450",
        error = errors[FarmFieldKey.COCOA_TREE_COUNT],
        enabled = !saving,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Done),
        modifier = Modifier.weight(1f),
      )
    }

    FormErrorBanner(message = formError)

    FarmbridgeButton(
      label = submitLabel,
      loading = saving,
      onClick = {
        val problems = validateFarmDetailsDraft(draft)
        errors = problems
        formError = null
        if (problems.isNotEmpty()) return@FarmbridgeButton
        scope.launch {
          saving = true
          try {
            onSubmit(
              FarmerProfileInput(
                aadhaarName = draft.aadhaarName.trim(),
                village = draft.village.trim(),
                mandal = draft.mandal.trim(),
                farmSizeAcres = draft.farmSizeAcres.trim(),
                cocoaTreeCount = draft.cocoaTreeCount.trim().toInt(),
              ),
            )
          } catch (e: FarmbridgeApiException) {
            formError = e.message
          } finally {
            saving = false
          }
        }
      },
    )
  }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 844)
@Composable
private fun FarmDetailsPreview() {
  FarmbridgeTheme(darkTheme = false) {
    Column(
      modifier = Modifier
        .fillMaxSize()
        .background(FarmbridgeThemeTokens.colors.background)
        .padding(Space.Page),
    ) {
      FarmbridgeCard {
        FarmDetailsFormContent(
          initial = FarmerProfile("K. Venkata Rao", "Pedapadu", "Eluru", "3.50", 600),
          phoneNumber = "+919876543210",
          submitLabel = "Save changes",
          onSubmit = {},
        )
      }
    }
  }
}
