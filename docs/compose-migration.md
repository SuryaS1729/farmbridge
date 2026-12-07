# Compose experiment: native Android farmer app

Status: **planned, not started** (written 2026-12-06). Pick up at "Before step 1".

## Why

To find out, with numbers, whether a native Jetpack Compose version of the farmer app is worth it compared with the Expo app (`apps/mobile`). This is a timeboxed slice, not a rewrite. At the end we either stop, or plan a full port.

### Upsides we expect

- **Smaller APK.** React Native + Hermes is usually 25–40 MB. A Compose app is often under 10 MB, which matters on cheap phones with little storage and limited data.
- **Faster on low-end phones.** Better cold start and scrolling, with no JS thread.
- **Direct Android APIs.** For example, the SMS Retriever API reads the OTP without the SMS permission, which fits the plan to add real SMS before launch.
- **Fewer upgrade headaches.** No Expo SDK upgrades or reanimated/worklets pins.
- **Material 3 built in.** The farmer app is Android-first anyway.

### Downsides we expect

- **Better Auth has no Kotlin SDK.** Phone OTP, saving the session, the cookie and the Origin header all become ours to maintain.
- **No shared code with the TypeScript apps.** Formatting and pricing helpers get duplicated in Kotlin and can drift. The OpenAPI spec covers the API shapes, but not this logic.
- **No over-the-air updates (EAS Update).** Every fix goes through a Play Store release.
- **iOS would mean a separate Swift app,** or Compose Multiplatform, which is less mature on iOS.
- **A new toolchain:** Gradle, Kotlin, Android Studio.
- **Bad timing.** It competes with getting the Expo app to launch.

One middle option to keep in mind: `@expo/ui` already renders real Compose components inside the Expo app.

## Groundwork already done

The API contract a Kotlin client generates from is in `main`:

- `apps/api/openapi.json` (OpenAPI 3.1). It covers the 15 farmer-facing routes plus the four Better Auth endpoints the app uses: send OTP, verify, get session, sign out.
- Regenerate it after an API change with `pnpm --filter api openapi`.
- `/doc` serves the same document on localhost while `pnpm --filter api dev` is running.
- `apps/mobile` already generates its TypeScript types from it, with `pnpm --filter mobile api-types`.

Commits `8a77394`..`b963df6`.

## What a non-Expo client must handle (from the spec)

1. **Sign in.** `POST /api/auth/phone-number/send-otp` with `{ phoneNumber: "+91…" }`, then `POST /api/auth/phone-number/verify` with `{ phoneNumber, code }`.
2. **Use the `Set-Cookie` value as the session, not the `token` in the verify JSON.** The cookie is signed, and the raw token doesn't sign you in.
3. **Cookie name.** It's `better-auth.session_token` over HTTP and `__Secure-better-auth.session_token` over HTTPS.
4. **Origin header.** Any POST to `/api/auth/*` that sends the cookie (sign-out, for example) must also send `Origin: farmer://`, or Better Auth answers 403. Our own `/api/*` routes don't check Origin.
5. **Two error shapes.** Our API sends `{ error, fields? }`. Better Auth sends `{ code, message }`.
6. **Rate limit.** 10 phone-number requests a minute. After 3 wrong attempts, a new code is needed.

## The slice

| Screen | In the slice | Left out |
|---|---|---|
| **Sign in** | Phone number → 6-digit OTP. The session survives an app restart. Sign out. | Real SMS, OTP autofill |
| **Home** | Live price card: kg/quintal toggle, the quiet LIVE dot, refresh every 60s while the app is open | Deals, collected-deal list |
| **Quote** | The same 3 steps as the Expo app: quantity and price → bean quality and ready date → pickup address and review. Submit, then a confirmation. | Revising a quote, My Quotes |

**Not in it:** onboarding, Deals, profile, addresses, bank details, price history, Telugu, iOS. Test with an account that has already onboarded in the Expo app. A new account sees "finish setup in the main app".

We copy the 3-step quote flow rather than simplify it. A simpler form would make native look faster to build than it is, and we'd be comparing against a screen we don't ship.

## Setup

- **Folder:** `apps/mobile-android/`, a plain Gradle project with no `package.json`, kept out of pnpm and Turbo. pnpm's `apps/*` glob skips folders without a `package.json`. Build and run it from Android Studio or with `./gradlew`.
- **App ID:** `com.surya7314.farmer.dev.native`, so it installs next to the Expo app (`com.surya7314.farmer`) on the same phone.
- **Stack:** Kotlin, Jetpack Compose with Material 3 in light mode, one Activity, Navigation Compose, ViewModel + StateFlow, OkHttp + kotlinx.serialization. No dependency-injection framework.
- **Theme:** `Palette` from `apps/mobile/src/constants/theme.ts` (bone, paper, linen, ink, muted, rule, moss accent, brick danger) becomes a Compose colour scheme. Use the same fonts as `apps/mobile/assets`.
- **API client:** generated from `apps/api/openapi.json` with openapi-generator: Kotlin, Retrofit, kotlinx.serialization.
  - **Risk:** its OpenAPI 3.1 support is incomplete, especially for nullable fields written as `type: ["string","null"]`, which the spec uses everywhere.
  - **Fallback:** about 8 hand-written `@Serializable` classes. Write down which way it went.
- **Session:** an OkHttp cookie jar that saves the signed session cookie encrypted with the Android Keystore, plus an interceptor that adds `Origin: farmer://` to POSTs to `/api/auth/*`.
- **Rules carried over from the Expo app:**
  - A quote submission fails right away when offline and never retries in the background, because a delayed quote could go in at a stale price.
  - A failed submit refreshes today's price.
  - The 60s price refresh pauses in the background.
- **Shared logic ported to Kotlin with unit tests,** using the same cases as `apps/mobile/src/lib/farmbridge-api.ts`:
  - `offerPriceFromBase`
  - `formatPricePerKg`
  - `formatDateForIndia`
  - `todayInIndia`
  - the kg/quintal conversion
- **Local API:**
  - The emulator reaches Wrangler at `http://10.0.2.2:8787`. A real phone uses the Mac's LAN IP.
  - The dev OTP is printed in the Wrangler terminal (`[DEV OTP]`).

## Steps (one at a time)

1. **Skeleton.** Gradle project, theme, a placeholder screen running on the emulator. Check Gradle and Android Gradle Plugin versions against what's installed. The Expo app's wrapper uses Gradle 9.4.1.
2. **API client and session.** Try generating the client from the spec, decide between generated and hand-written, then add the cookie jar and the Origin interceptor.
3. **Sign in.** OTP flow, session kept across restarts, sign out.
4. **Home.** Price card and refresh.
5. **Quote.** The 3 steps, submit, API errors shown on the right field, fail-fast offline.
6. **Measure and decide.** Compare release builds of both apps on the same phone, ideally a cheap Android, and record the results below:
   - APK size (arm64, minified)
   - cold start: median of 10 runs of `adb shell am start -W`
   - memory, from `dumpsys meminfo`
   - clean and incremental build times
   - lines of code for the same screens
   - notes on how it feels to use and to build

**Stopping point:** after step 6, whatever the result. If step 2 or 3 goes badly, for example auth fights back, stop early and write that up as the answer.

## Before step 1

Two decisions are still open. The recommendations are in bold.

1. **Where:** **an `experiment/compose` branch**, or `main`. A branch keeps `main` focused on launch and needs no clean-up if the experiment is dropped.
2. **Quote scope:** **copy the 3-step flow**, or a single-screen form to reach the numbers faster.

## Toolchain on the dev Mac (2026-12-06)

- JDK 21.0.6
- Android SDK at `~/Library/Android/sdk`, platforms android-34 to android-37.0
- Android Studio installed

## Results

_Fill in after step 6._

| Measure | Expo app | Compose slice |
|---|---|---|
| APK size (arm64, release) | | |
| Cold start (median of 10) | | |
| Memory after Home loads | | |
| Clean build | | |
| Incremental build | | |
| Lines of code (slice screens) | | |

Decision:
