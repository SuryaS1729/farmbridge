# Farmbridge Native Android (Jetpack Compose)

Full native Android version of the Farmbridge farmer app, built with Kotlin, Jetpack Compose (Material 3), Navigation 3, Retrofit 2, OkHttp, and `kotlinx.serialization`.

This folder intentionally has **no `package.json`**, so pnpm workspaces and Turborepo ignore it. It installs side-by-side with the Expo app (`com.surya7314.farmer`) using application ID `com.surya7314.farmer.nativeapp` (and `.debug` for debug builds).

## Screens & Native Material 3 Highlights

- **Navigation & Motion:** Native Material 3 `NavigationBar` (`Home`, `Deals` with live open-deal count `Badge`, `Learn`) with fade-through tab switching, Navigation 3 Shared-Axis X push/pop transitions, `SharedTransitionLayout` (`sharedBounds`) morphing from Deal cards → Deal Detail, collapsing `LargeTopAppBar` headers on Deals & Learn, native Android predictive-back gesture animations, persisted `System | Light | Dark` theme switcher with dynamic edge-to-edge system bars, and a shared `FarmerDataStore` (`StateFlow` cache) for instant zero-flash navigation.
- **Auth & Onboarding:** Welcome screen → `+91` phone input → 6-digit OTP verification, Android Keystore AES-256-GCM encrypted cookie persistence (`better-auth.session_token` / `__Secure-better-auth.session_token`), `Origin: farmer://` interceptor, and native first-time **Onboarding** (`FarmDetailsForm`).
- **Home:** Live cocoa price card (pulsing `LIVE`/`UPDATED`/`WAITING`/`OFFLINE` badge, rolling number animation, `kg`/`quintal` switch, lifecycle-aware 60s refresh), Price History entry card, and `HorizontalPager` **Order Status Carousel** with spring pill indicators, 5-step tracker, driver tap-to-call, and 4-digit pickup OTP.
- **Quote Flow (New & Revise):** Full 4-step wizard (`Your cocoa` → `Bean quality` → `Pickup` → `Payment`) + `Review` + animated `QuoteConfirmed` view, revising open quotes, bottom-sheet address & bank pickers, Razorpay IFSC lookup, fail-fast offline handling, and price refresh on failed submit.
- **Deals & Deal Detail:** `LIVE DEALS` + `DEAL HISTORY` tab, full Deal Detail screen with tonal hero summary, driver dispatch & tap-to-call (`ACTION_DIAL`) + pickup OTP, pickup address editor sheet, pickup reschedule request/withdraw sheet, payout bank switcher, inspection & payment receipts, vertical progress timeline, and 2×2 spec grid.
- **My Quotes:** Chronologically grouped (`TODAY` / `YESTERDAY` / date) with spring-animated expandable rows, status pills, rejection reason callouts, deal jumps, and `Revise my price →`.
- **Price History:** Pure Jetpack Compose `Canvas` cubic-bezier area chart with animated reveal, touch/drag scrubbing with `HapticFeedbackType.TextHandleMove`, `Week`/`Month`/`Year` switcher, `kg`/`quintal` toggle, and High/Low stat cards.
- **Learn (Explore):** Editorial Cocoa Education tab (`Crop advisory` & `Post-harvest` with `FlowRow` topic chips).
- **Profile, Addresses & Payment Methods:** Farmer profile hub with native Photo Picker + Camera avatar upload, persisted `System | Light | Dark` appearance selector, Farm Details editor, Addresses CRUD (`n / 10`) with pure-platform `LocationManager` GPS pinning & Maps preview, and Payment Methods CRUD (`n / 5`) with logged full account number reveal (auto-cleared on backgrounding) and live Razorpay IFSC lookup.

## Commands

Run from `apps/mobile-android-native/`:

```bash
# Run JUnit unit tests (formatting, validation, deal/order logic, MockWebServer API/auth tests)
./gradlew testDebugUnitTest

# Build debug APK
./gradlew assembleDebug

# Build minified release APK (R8 + resource shrinking, ~2.4 MB)
./gradlew assembleRelease

# Run on emulator or connected phone using Android CLI
android run :app

# List / render Compose @Preview screens headlessly
android preview list :app
```

## Pointing at local Wrangler API

Default `BuildConfig.API_BASE_URL` is `http://10.0.2.2:8787` (Android emulator → host `localhost:8787`).

- **USB phone (`adb reverse`):** run `adb reverse tcp:8787 tcp:8787` and set `farmbridge.apiUrl=http://127.0.0.1:8787` in `local.properties` (or pass `-PFARMBRIDGE_API_URL=http://127.0.0.1:8787`).
- **Phone over Wi-Fi LAN:** set `farmbridge.apiUrl=http://<your-mac-lan-ip>:8787` in `local.properties`.
- **Dev OTP:** printed in the `pnpm --filter api dev` Wrangler terminal (`[DEV OTP]`).
