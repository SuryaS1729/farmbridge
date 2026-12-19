package com.surya7314.farmer.nativeapp.ui.profile

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Place
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiClient
import com.surya7314.farmer.nativeapp.data.FarmerDataSnapshot
import com.surya7314.farmer.nativeapp.data.FarmerDataStore
import com.surya7314.farmer.nativeapp.data.FarmerProfile
import com.surya7314.farmer.nativeapp.data.MaskedBankAccount
import com.surya7314.farmer.nativeapp.data.ThemeMode
import com.surya7314.farmer.nativeapp.domain.bankAccountLine
import com.surya7314.farmer.nativeapp.domain.extractGreetingName
import com.surya7314.farmer.nativeapp.domain.formatIndianPhone
import com.surya7314.farmer.nativeapp.ui.components.EditableFarmerAvatar
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeCard
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeSegmentedToggle
import com.surya7314.farmer.nativeapp.ui.components.SegmentOption
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeIcons
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTheme
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space

private val THEME_MODE_OPTIONS = listOf(
  SegmentOption(ThemeMode.SYSTEM, "System"),
  SegmentOption(ThemeMode.LIGHT, "Light"),
  SegmentOption(ThemeMode.DARK, "Dark"),
)

@Composable
fun ProfileRoute(
  apiClient: FarmbridgeApiClient,
  dataStore: FarmerDataStore,
  profile: FarmerProfile?,
  avatarUrl: String?,
  phoneNumber: String,
  themeMode: ThemeMode,
  signingOut: Boolean,
  onAvatarUpdated: (String?) -> Unit,
  onThemeModeChange: (ThemeMode) -> Unit,
  onBack: () -> Unit,
  onEditFarmDetails: () -> Unit,
  onOpenAddresses: () -> Unit,
  onOpenPaymentMethods: () -> Unit,
  onSignOut: () -> Unit,
) {
  val snapshot by dataStore.state.collectAsStateWithLifecycle()

  LaunchedEffect(Unit) {
    dataStore.refreshProfileDependencies()
  }

  ProfileScreen(
    apiClient = apiClient,
    profile = profile,
    avatarUrl = avatarUrl,
    phoneNumber = phoneNumber,
    snapshot = snapshot,
    themeMode = themeMode,
    signingOut = signingOut,
    onAvatarUpdated = onAvatarUpdated,
    onThemeModeChange = onThemeModeChange,
    onBack = onBack,
    onEditFarmDetails = onEditFarmDetails,
    onOpenAddresses = onOpenAddresses,
    onOpenPaymentMethods = onOpenPaymentMethods,
    onSignOut = onSignOut,
  )
}

@Composable
fun ProfileScreen(
  apiClient: FarmbridgeApiClient?,
  profile: FarmerProfile?,
  avatarUrl: String?,
  phoneNumber: String,
  snapshot: FarmerDataSnapshot,
  themeMode: ThemeMode,
  signingOut: Boolean,
  onAvatarUpdated: (String?) -> Unit,
  onThemeModeChange: (ThemeMode) -> Unit,
  onBack: () -> Unit,
  onEditFarmDetails: () -> Unit,
  onOpenAddresses: () -> Unit,
  onOpenPaymentMethods: () -> Unit,
  onSignOut: () -> Unit,
  modifier: Modifier = Modifier,
) {
  val colors = FarmbridgeThemeTokens.colors
  var confirmSignOut by remember { mutableStateOf(false) }

  val name = profile?.aadhaarName?.trim()?.ifEmpty { null } ?: "Farmer"
  val initial = (extractGreetingName(name) ?: name).firstOrNull()?.uppercaseChar()?.toString() ?: "F"
  val addressCount = if (snapshot.addressesLoaded) snapshot.addresses.size else null
  val accounts = if (snapshot.bankAccountsLoaded) snapshot.bankAccounts else null
  val defaultAccount = accounts?.firstOrNull { it.isDefault } ?: accounts?.firstOrNull()

  Column(
    modifier = modifier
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
      Text("PROFILE", style = FarmbridgeTextStyles.Label, color = colors.textSecondary)
    }

    Column(
      modifier = Modifier.fillMaxWidth(),
      horizontalAlignment = Alignment.CenterHorizontally,
      verticalArrangement = Arrangement.spacedBy(Space.Three),
    ) {
      EditableFarmerAvatar(
        avatarUrl = avatarUrl,
        initial = initial,
        apiClient = apiClient,
        onAvatarUpdated = onAvatarUpdated,
        size = 96.dp,
      )

      Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(Space.One),
      ) {
        Text(
          text = name,
          style = FarmbridgeTextStyles.Heading,
          color = colors.text,
          textAlign = TextAlign.Center,
        )
        val formattedPhone = formatIndianPhone(phoneNumber)
        if (formattedPhone.isNotBlank()) {
          Text(formattedPhone, style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
        }
        val locationLine = listOfNotNull(
          profile?.village?.takeIf { it.isNotBlank() },
          profile?.mandal?.takeIf { it.isNotBlank() },
        ).joinToString(", ")
        if (locationLine.isNotBlank()) {
          Text(locationLine, style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
        }
      }

      Surface(
        shape = RoundedCornerShape(999.dp),
        color = colors.accentSoft,
        modifier = Modifier.clickable(onClick = onEditFarmDetails),
      ) {
        Row(
          modifier = Modifier.padding(horizontal = Space.Four, vertical = Space.Two),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
          Text("Edit farm details", style = FarmbridgeTextStyles.SmallBold, color = colors.accent)
          Icon(
            imageVector = FarmbridgeIcons.ChevronRight,
            contentDescription = null,
            tint = colors.accent,
            modifier = Modifier.size(16.dp),
          )
        }
      }
    }

    Surface(
      modifier = Modifier.fillMaxWidth(),
      shape = RoundedCornerShape(Radius.Card),
      color = colors.backgroundElement,
      border = BorderStroke(Space.Hairline, colors.border),
    ) {
      Column {
        ProfileMenuRow(
          icon = Icons.Filled.Place,
          title = "Addresses",
          subtitle = when (addressCount) {
            null -> "Pickup locations for your cocoa"
            0 -> "No saved addresses yet"
            1 -> "1 saved pickup address"
            else -> "$addressCount saved pickup addresses"
          },
          showChevron = true,
          onClick = onOpenAddresses,
        )
        HorizontalDivider(
          color = colors.border.copy(alpha = 0.7f),
          modifier = Modifier.padding(start = 56.dp),
        )
        ProfileMenuRow(
          icon = FarmbridgeIcons.AccountBalance,
          title = "Payment methods",
          subtitle = when {
            accounts == null || defaultAccount == null -> "Add the bank account we pay you in"
            accounts.size == 1 -> bankAccountLine(defaultAccount.label, defaultAccount.accountNumberLast4)
            else -> "${accounts.size} accounts · default ${bankAccountLine(defaultAccount.label, defaultAccount.accountNumberLast4)}"
          },
          showChevron = true,
          onClick = onOpenPaymentMethods,
        )
      }
    }

    // Native Material 3 Appearance switcher (System / Light / Dark)
    FarmbridgeCard(contentPadding = Space.Four, verticalSpacing = Space.Three) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
          Text("APPEARANCE", style = FarmbridgeTextStyles.Label, color = colors.textSecondary)
          Text("App theme", style = FarmbridgeTextStyles.SmallBold, color = colors.text)
        }
        FarmbridgeSegmentedToggle(
          options = THEME_MODE_OPTIONS,
          selectedValue = themeMode,
          onSelect = onThemeModeChange,
        )
      }
    }

    Surface(
      modifier = Modifier.fillMaxWidth(),
      shape = RoundedCornerShape(Radius.Card),
      color = colors.backgroundElement,
      border = BorderStroke(Space.Hairline, colors.border),
    ) {
      ProfileMenuRow(
        icon = FarmbridgeIcons.Logout,
        title = if (signingOut) "Signing out…" else "Sign out",
        subtitle = null,
        tint = colors.danger,
        showChevron = false,
        enabled = !signingOut,
        onClick = { confirmSignOut = true },
      )
    }
  }

  if (confirmSignOut) {
    AlertDialog(
      onDismissRequest = { confirmSignOut = false },
      containerColor = colors.backgroundElement,
      titleContentColor = colors.text,
      textContentColor = colors.textSecondary,
      title = { Text("Sign out?", style = FarmbridgeTextStyles.Subtitle) },
      text = { Text("You'll need an SMS code to sign in again.", style = FarmbridgeTextStyles.Body) },
      confirmButton = {
        TextButton(
          onClick = {
            confirmSignOut = false
            onSignOut()
          },
        ) {
          Text("Sign out", color = colors.danger, style = FarmbridgeTextStyles.SmallBold)
        }
      },
      dismissButton = {
        TextButton(onClick = { confirmSignOut = false }) {
          Text("Cancel", color = colors.accent, style = FarmbridgeTextStyles.SmallBold)
        }
      },
    )
  }
}

@Composable
private fun ProfileMenuRow(
  icon: ImageVector,
  title: String,
  subtitle: String?,
  showChevron: Boolean,
  tint: Color? = null,
  enabled: Boolean = true,
  onClick: () -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  val iconTint = tint ?: colors.textSecondary
  val titleColor = tint ?: colors.text

  Row(
    modifier = Modifier
      .fillMaxWidth()
      .clickable(enabled = enabled, onClick = onClick)
      .padding(horizontal = Space.Four, vertical = Space.Four),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(Space.Four),
  ) {
    Icon(imageVector = icon, contentDescription = null, tint = iconTint, modifier = Modifier.size(22.dp))
    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
      Text(title, style = FarmbridgeTextStyles.Body.copy(fontWeight = FontWeight.Medium), color = titleColor)
      if (!subtitle.isNullOrBlank()) {
        Text(subtitle, style = FarmbridgeTextStyles.BodySmall, color = colors.textSecondary)
      }
    }
    if (showChevron) {
      Icon(
        imageVector = FarmbridgeIcons.ChevronRight,
        contentDescription = null,
        tint = colors.textSecondary,
        modifier = Modifier.size(20.dp),
      )
    }
  }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 844)
@Composable
private fun ProfilePreview() {
  FarmbridgeTheme(darkTheme = false) {
    ProfileScreen(
      apiClient = null,
      profile = FarmerProfile("K. Venkata Rao", "Pedapadu", "Eluru", "3.5", 600),
      avatarUrl = null,
      phoneNumber = "+919876543210",
      snapshot = FarmerDataSnapshot(
        addressesLoaded = true,
        addresses = emptyList(),
        bankAccountsLoaded = true,
        bankAccounts = listOf(
          MaskedBankAccount(
            id = "b1",
            label = "SBI savings",
            isDefault = true,
            accountHolderName = "K. Venkata Rao",
            accountNumberLast4 = "4321",
            ifsc = "SBIN0001234",
          ),
        ),
      ),
      themeMode = ThemeMode.SYSTEM,
      signingOut = false,
      onAvatarUpdated = {},
      onThemeModeChange = {},
      onBack = {},
      onEditFarmDetails = {},
      onOpenAddresses = {},
      onOpenPaymentMethods = {},
      onSignOut = {},
    )
  }
}
