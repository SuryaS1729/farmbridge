package com.surya7314.farmer.nativeapp

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionLayout
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation3.runtime.entryProvider
import androidx.navigation3.runtime.rememberNavBackStack
import androidx.navigation3.ui.LocalNavAnimatedContentScope
import androidx.navigation3.ui.NavDisplay
import com.surya7314.farmer.nativeapp.data.FarmbridgeApiClient
import com.surya7314.farmer.nativeapp.data.FarmerDataStore
import com.surya7314.farmer.nativeapp.data.FarmerProfile
import com.surya7314.farmer.nativeapp.data.ThemeMode
import com.surya7314.farmer.nativeapp.domain.PriceUnit
import com.surya7314.farmer.nativeapp.domain.isDeal
import com.surya7314.farmer.nativeapp.ui.auth.SignInRoute
import com.surya7314.farmer.nativeapp.ui.auth.SignInViewModel
import com.surya7314.farmer.nativeapp.ui.auth.WelcomeScreen
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeButton
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeCard
import com.surya7314.farmer.nativeapp.ui.deals.DealDetailRoute
import com.surya7314.farmer.nativeapp.ui.deals.DealsTabRoute
import com.surya7314.farmer.nativeapp.ui.explore.ExploreTabScreen
import com.surya7314.farmer.nativeapp.ui.home.HomeTabRoute
import com.surya7314.farmer.nativeapp.ui.prices.PriceHistoryRoute
import com.surya7314.farmer.nativeapp.ui.profile.AddressesRoute
import com.surya7314.farmer.nativeapp.ui.profile.FarmDetailsScreen
import com.surya7314.farmer.nativeapp.ui.profile.OnboardingScreen
import com.surya7314.farmer.nativeapp.ui.profile.PaymentMethodsRoute
import com.surya7314.farmer.nativeapp.ui.profile.ProfileRoute
import com.surya7314.farmer.nativeapp.ui.quote.QuoteRoute
import com.surya7314.farmer.nativeapp.ui.quote.QuoteViewModel
import com.surya7314.farmer.nativeapp.ui.quotes.MyQuotesRoute
import com.surya7314.farmer.nativeapp.ui.session.SessionUiState
import com.surya7314.farmer.nativeapp.ui.session.SessionViewModel
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeIcons
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeMotion
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.LocalNavVisibilityScope
import com.surya7314.farmer.nativeapp.ui.theme.LocalSharedTransitionScope
import com.surya7314.farmer.nativeapp.ui.theme.Space

private enum class FarmerTab(val label: String) {
  HOME("Home"),
  DEALS("Deals"),
  LEARN("Learn"),
}

@Composable
fun FarmbridgeAppRoot(
  apiClient: FarmbridgeApiClient,
  dataStore: FarmerDataStore,
  themeMode: ThemeMode,
  onThemeModeChange: (ThemeMode) -> Unit,
) {
  val sessionViewModel: SessionViewModel = viewModel(
    factory = SessionViewModel.factory(apiClient, dataStore),
  )
  val sessionState by sessionViewModel.state.collectAsStateWithLifecycle()
  val signingOut by sessionViewModel.signingOut.collectAsStateWithLifecycle()

  when (val state = sessionState) {
    SessionUiState.Loading -> {
      val colors = FarmbridgeThemeTokens.colors
      Box(
        modifier = Modifier
          .fillMaxSize()
          .background(colors.background),
        contentAlignment = Alignment.Center,
      ) {
        CircularProgressIndicator(color = colors.accent)
      }
    }

    SessionUiState.SignedOut -> {
      AuthFlow(
        apiClient = apiClient,
        onSignedIn = sessionViewModel::onSignedIn,
      )
    }

    is SessionUiState.NeedsOnboarding -> {
      OnboardingScreen(
        phoneNumber = state.user.phoneNumber,
        apiClient = apiClient,
        signingOut = signingOut,
        onCompleted = { savedProfile -> sessionViewModel.onProfileSaved(savedProfile) },
        onSignOut = sessionViewModel::signOut,
      )
    }

    is SessionUiState.AdminAccount -> {
      StatusGateScreen(
        eyebrow = "ADMIN ACCOUNT",
        title = "Use the web dashboard",
        message = "This mobile app is for farmers. Use the Farmbridge web dashboard to manage prices, quotes, and deals.",
        primaryLabel = if (signingOut) "Signing out…" else "Sign out",
        onPrimary = sessionViewModel::signOut,
        primaryEnabled = !signingOut,
      )
    }

    is SessionUiState.ConnectionError -> {
      StatusGateScreen(
        eyebrow = "CONNECTION",
        title = "Could not reach Farmbridge",
        message = state.message,
        primaryLabel = "Try again",
        onPrimary = sessionViewModel::refreshSession,
        secondaryLabel = if (signingOut) "Signing out…" else "Sign out",
        onSecondary = sessionViewModel::signOut,
        secondaryEnabled = !signingOut,
      )
    }

    is SessionUiState.Ready -> {
      FarmerFlow(
        apiClient = apiClient,
        dataStore = dataStore,
        userId = state.user.id,
        phoneNumber = state.user.phoneNumber,
        profile = state.profile,
        avatarUrl = state.avatarUrl,
        themeMode = themeMode,
        signingOut = signingOut,
        onProfileSaved = { savedProfile -> sessionViewModel.onProfileSaved(savedProfile) },
        onAvatarUpdated = sessionViewModel::onAvatarUpdated,
        onThemeModeChange = onThemeModeChange,
        onSignOut = sessionViewModel::signOut,
        onSessionExpired = sessionViewModel::refreshSession,
      )
    }
  }
}

@Composable
private fun AuthFlow(
  apiClient: FarmbridgeApiClient,
  onSignedIn: () -> Unit,
) {
  val backStack = rememberNavBackStack(WelcomeKey)
  var signInAttempt by remember { mutableIntStateOf(0) }

  NavDisplay(
    backStack = backStack,
    onBack = {
      if (backStack.size > 1) backStack.removeLastOrNull()
    },
    transitionSpec = { FarmbridgeMotion.pushTransition() },
    popTransitionSpec = { FarmbridgeMotion.popTransition() },
    predictivePopTransitionSpec = { FarmbridgeMotion.predictivePopTransition() },
    entryProvider = entryProvider {
      entry<WelcomeKey> {
        WelcomeScreen(
          onBegin = {
            signInAttempt += 1
            backStack.add(SignInKey)
          },
        )
      }
      entry<SignInKey> {
        val vm: SignInViewModel = viewModel(
          key = "sign_in_$signInAttempt",
          factory = SignInViewModel.factory(apiClient),
        )
        SignInRoute(
          viewModel = vm,
          onBack = {
            if (backStack.size > 1) backStack.removeLastOrNull()
          },
          onSignedIn = onSignedIn,
        )
      }
    },
  )
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun FarmerFlow(
  apiClient: FarmbridgeApiClient,
  dataStore: FarmerDataStore,
  userId: String,
  phoneNumber: String,
  profile: FarmerProfile?,
  avatarUrl: String?,
  themeMode: ThemeMode,
  signingOut: Boolean,
  onProfileSaved: (FarmerProfile?) -> Unit,
  onAvatarUpdated: (String?) -> Unit,
  onThemeModeChange: (ThemeMode) -> Unit,
  onSignOut: () -> Unit,
  onSessionExpired: () -> Unit,
) {
  val backStack = rememberNavBackStack(FarmerTabsKey)
  var quoteSessionId by remember { mutableIntStateOf(0) }

  fun popBack() {
    if (backStack.size > 1) backStack.removeLastOrNull()
  }

  fun openQuote(unit: PriceUnit = PriceUnit.QUINTAL, offerId: String? = null) {
    quoteSessionId += 1
    backStack.add(QuoteKey(initialUnit = unit.apiValue, offerId = offerId))
  }

  SharedTransitionLayout {
    CompositionLocalProvider(LocalSharedTransitionScope provides this) {
      NavDisplay(
        backStack = backStack,
        onBack = ::popBack,
        transitionSpec = { FarmbridgeMotion.pushTransition() },
        popTransitionSpec = { FarmbridgeMotion.popTransition() },
        predictivePopTransitionSpec = { FarmbridgeMotion.predictivePopTransition() },
        entryProvider = entryProvider {
          entry<FarmerTabsKey> {
            CompositionLocalProvider(
              LocalNavVisibilityScope provides LocalNavAnimatedContentScope.current,
            ) {
              FarmerTabsShell(
                apiClient = apiClient,
                dataStore = dataStore,
                profile = profile,
                avatarUrl = avatarUrl,
                onMakeOffer = { unit -> openQuote(unit = unit) },
                onEditQuote = { offerId -> openQuote(offerId = offerId) },
                onOpenMyQuotes = { backStack.add(MyQuotesKey) },
                onOpenPriceHistory = { unit -> backStack.add(PriceHistoryKey(unit.apiValue)) },
                onOpenDeal = { dealId -> backStack.add(DealDetailKey(dealId)) },
                onOpenProfile = { backStack.add(ProfileKey) },
                onSessionExpired = onSessionExpired,
              )
            }
          }

          entry<QuoteKey> { key ->
            val unit = if (key.initialUnit == PriceUnit.KG.apiValue) PriceUnit.KG else PriceUnit.QUINTAL
            val quoteViewModel: QuoteViewModel = viewModel(
              key = "quote_${userId}_${key.offerId ?: "new"}_$quoteSessionId",
              factory = QuoteViewModel.factory(
                apiClient = apiClient,
                initialUnit = unit,
                revisingOfferId = key.offerId,
                onSubmittedSuccess = {
                  dataStore.refreshHome(manual = false)
                  dataStore.refreshProfileDependencies()
                },
              ),
            )
            QuoteRoute(
              viewModel = quoteViewModel,
              onExit = ::popBack,
              onSessionExpired = onSessionExpired,
            )
          }

          entry<MyQuotesKey> {
            MyQuotesRoute(
              dataStore = dataStore,
              onBack = ::popBack,
              onOpenDeal = { dealId -> backStack.add(DealDetailKey(dealId)) },
              onReviseQuote = { offerId -> openQuote(offerId = offerId) },
              onMakeOffer = { openQuote() },
              onSessionExpired = onSessionExpired,
            )
          }

          entry<PriceHistoryKey> { key ->
            val unit = if (key.initialUnit == PriceUnit.QUINTAL.apiValue) PriceUnit.QUINTAL else PriceUnit.KG
            PriceHistoryRoute(
              apiClient = apiClient,
              initialUnit = unit,
              onBack = ::popBack,
              onSessionExpired = onSessionExpired,
            )
          }

          entry<DealDetailKey> { key ->
            CompositionLocalProvider(
              LocalNavVisibilityScope provides LocalNavAnimatedContentScope.current,
            ) {
              DealDetailRoute(
                dealId = key.dealId,
                apiClient = apiClient,
                dataStore = dataStore,
                onBack = ::popBack,
                onSessionExpired = onSessionExpired,
              )
            }
          }

          entry<ProfileKey> {
            ProfileRoute(
              apiClient = apiClient,
              dataStore = dataStore,
              profile = profile,
              avatarUrl = avatarUrl,
              phoneNumber = phoneNumber,
              themeMode = themeMode,
              signingOut = signingOut,
              onAvatarUpdated = onAvatarUpdated,
              onThemeModeChange = onThemeModeChange,
              onBack = ::popBack,
              onEditFarmDetails = { backStack.add(FarmDetailsKey) },
              onOpenAddresses = { backStack.add(AddressesKey) },
              onOpenPaymentMethods = { backStack.add(PaymentMethodsKey) },
              onSignOut = onSignOut,
            )
          }

          entry<FarmDetailsKey> {
            FarmDetailsScreen(
              profile = profile,
              phoneNumber = phoneNumber,
              apiClient = apiClient,
              onBack = ::popBack,
              onSaved = { updated ->
                onProfileSaved(updated)
                popBack()
              },
            )
          }

          entry<AddressesKey> {
            AddressesRoute(
              apiClient = apiClient,
              dataStore = dataStore,
              onBack = ::popBack,
              onSessionExpired = onSessionExpired,
            )
          }

          entry<PaymentMethodsKey> {
            PaymentMethodsRoute(
              apiClient = apiClient,
              dataStore = dataStore,
              onBack = ::popBack,
              onSessionExpired = onSessionExpired,
            )
          }
        },
      )
    }
  }
}

@Composable
private fun FarmerTabsShell(
  apiClient: FarmbridgeApiClient,
  dataStore: FarmerDataStore,
  profile: FarmerProfile?,
  avatarUrl: String?,
  onMakeOffer: (PriceUnit) -> Unit,
  onEditQuote: (String) -> Unit,
  onOpenMyQuotes: () -> Unit,
  onOpenPriceHistory: (PriceUnit) -> Unit,
  onOpenDeal: (String) -> Unit,
  onOpenProfile: () -> Unit,
  onSessionExpired: () -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  var currentTab by rememberSaveable { mutableStateOf(FarmerTab.HOME) }
  val snapshot by dataStore.state.collectAsStateWithLifecycle()
  val openDealCount = remember(snapshot.offers) {
    snapshot.offers.count { isDeal(it) && it.dealStatus == "open" }
  }

  Scaffold(
    containerColor = colors.background,
    bottomBar = {
      NavigationBar(
        containerColor = colors.backgroundElement,
        contentColor = colors.text,
        tonalElevation = 0.dp,
      ) {
        FarmerTab.entries.forEach { tab ->
          val selected = currentTab == tab
          NavigationBarItem(
            selected = selected,
            onClick = { currentTab = tab },
            icon = {
              when (tab) {
                FarmerTab.HOME -> Icon(Icons.Filled.Home, contentDescription = tab.label)
                FarmerTab.DEALS -> BadgedBox(
                  badge = {
                    if (openDealCount > 0) {
                      Badge(
                        containerColor = colors.accent,
                        contentColor = colors.accentText,
                      ) {
                        Text(openDealCount.toString())
                      }
                    }
                  },
                ) {
                  Icon(FarmbridgeIcons.Receipt, contentDescription = tab.label)
                }
                FarmerTab.LEARN -> Icon(FarmbridgeIcons.School, contentDescription = tab.label)
              }
            },
            label = {
              Text(
                text = tab.label,
                style = FarmbridgeTextStyles.BodySmall.copy(
                  fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                ),
              )
            },
            colors = NavigationBarItemDefaults.colors(
              selectedIconColor = colors.accent,
              selectedTextColor = colors.accent,
              indicatorColor = colors.accentSoft,
              unselectedIconColor = colors.textSecondary,
              unselectedTextColor = colors.textSecondary,
            ),
          )
        }
      }
    },
  ) { innerPadding ->
    AnimatedContent(
      targetState = currentTab,
      transitionSpec = { FarmbridgeMotion.tabTransition() },
      label = "farmer_tabs",
    ) { tab ->
      when (tab) {
        FarmerTab.HOME -> HomeTabRoute(
          apiClient = apiClient,
          dataStore = dataStore,
          profile = profile,
          avatarUrl = avatarUrl,
          bottomBarPadding = innerPadding,
          onMakeOffer = onMakeOffer,
          onEditQuote = onEditQuote,
          onOpenMyQuotes = onOpenMyQuotes,
          onOpenPriceHistory = onOpenPriceHistory,
          onOpenDeal = onOpenDeal,
          onOpenProfile = onOpenProfile,
          onSessionExpired = onSessionExpired,
        )

        FarmerTab.DEALS -> DealsTabRoute(
          dataStore = dataStore,
          bottomBarPadding = innerPadding,
          onOpenDeal = onOpenDeal,
          onOpenMyQuotes = onOpenMyQuotes,
          onMakeOffer = { onMakeOffer(PriceUnit.QUINTAL) },
          onEditQuote = onEditQuote,
          onSessionExpired = onSessionExpired,
        )

        FarmerTab.LEARN -> ExploreTabScreen(
          bottomBarPadding = innerPadding,
        )
      }
    }
  }
}

@Composable
private fun StatusGateScreen(
  eyebrow: String,
  title: String,
  message: String,
  primaryLabel: String,
  onPrimary: () -> Unit,
  primaryEnabled: Boolean = true,
  secondaryLabel: String? = null,
  onSecondary: (() -> Unit)? = null,
  secondaryEnabled: Boolean = true,
) {
  val colors = FarmbridgeThemeTokens.colors
  Box(
    modifier = Modifier
      .fillMaxSize()
      .background(colors.background)
      .statusBarsPadding()
      .navigationBarsPadding()
      .padding(horizontal = Space.Page),
    contentAlignment = Alignment.Center,
  ) {
    FarmbridgeCard(
      modifier = Modifier
        .widthIn(max = 430.dp)
        .fillMaxWidth(),
      contentPadding = Space.Five,
      verticalSpacing = Space.Four,
    ) {
      Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(Space.Two),
      ) {
        Text(
          text = eyebrow,
          style = FarmbridgeTextStyles.Label,
          color = colors.textSecondary,
        )
        Text(
          text = title,
          style = FarmbridgeTextStyles.Heading,
          color = colors.text,
          textAlign = TextAlign.Center,
        )
        Text(
          text = message,
          style = FarmbridgeTextStyles.Body,
          color = colors.textSecondary,
          textAlign = TextAlign.Center,
        )
      }

      Column(verticalArrangement = Arrangement.spacedBy(Space.Three)) {
        FarmbridgeButton(
          label = primaryLabel,
          enabled = primaryEnabled,
          onClick = onPrimary,
        )
        if (secondaryLabel != null && onSecondary != null) {
          FarmbridgeButton(
            label = secondaryLabel,
            outline = true,
            enabled = secondaryEnabled,
            onClick = onSecondary,
          )
        }
      }
    }
  }
}
