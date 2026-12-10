# Mobile App Review & Upgrade Tracker

Created: 2026-12-10
Scope: `apps/mobile` (Expo SDK 58 / React Native 0.88 / Expo Router / TanStack Query)

This document tracks bugs, security/privacy gaps, architecture/performance upgrades, and UI/UX improvements identified in the mobile app audit.

---

## Priority 1 — Bugs, Security & Data Safety (Fix Now)

- [x] **Sign-in phone paste truncation (`apps/mobile/src/app/(auth)/sign-in.tsx`)**
  - `maxLength={PHONE_LENGTH + 1}` (11) truncates pasted `+91 98765 43210` or `919876543210` before `onChangeText` runs, defeating `digits.slice(-10)` and silently corrupting the number.
  - Guard `verifyCode` with a ref against simultaneous `onFilled` + button tap in the same tick.
- [x] **Bank account secret leaks (`apps/mobile/src/components/account-number.tsx`, `apps/mobile/src/app/(farmer)/payment-methods.tsx`)**
  - `useMutation` in `AccountNumber` leaves revealed `{ accountNumber }` in TanStack's `MutationCache` for `gcTime` (5 min); replaced with local async state + request-ID tracking so revealed numbers never enter TanStack caches, and reset on hide, 60s timeout, unmount, `bankDetailId` change, and app background.
  - Clear `editing` plaintext `accountNumber` / `confirmAccountNumber` in `PaymentMethodsScreen` when the sheet closes, saves, or app backgrounds.
- [x] **Avatar upload `onboarded: false` cache fabrication (`apps/mobile/src/components/profile-photo-picker.tsx`)**
  - Never fabricate `{ profile: null, avatarUrl, onboarded: false }` when `profileQuery` cache is empty (kicks onboarded farmers back to `(onboarding)`). Only patch existing cache or invalidate `queryKeys.profile`.
  - Fix busy-state flicker (`setProcessing(false)` before `uploadMutation.mutateAsync`) that flashes `"Photo saved"` before upload starts.
  - Render `"Open Settings"` button in `EditableProfileAvatar` when `needsLibrarySettings` is true.
- [x] **`LivePriceCard` offline & refresh bugs + Home `quotesQuery` handling (`apps/mobile/src/components/live-price-card.tsx`, `apps/mobile/src/app/(farmer)/(tabs)/index.tsx`)**
  - Cold-start offline (`isPending && fetchStatus === "paused"`) shows `● LIVE` + infinite spinner instead of offline message.
  - Foreground resume after >3 min flashes `OFFLINE` while refetching (`isFetching`).
  - First publish (`null -> price`) never triggers `"UPDATED"` / glow animation.
  - Stale error state still enables `"Make a cocoa offer →"`.
  - Add `cancelAnimation(pulse)` cleanup in `LiveBadge`.
  - Home silently swallows `quotesQuery` loading & error states (deals/quotes vanish on error; cold-start lets farmers tap `"Make a cocoa offer →"` even with an existing open quote).
- [x] **`DateField` iOS, Android & Web bugs (`apps/mobile/src/components/date-field.tsx`, `apps/mobile/src/app/(farmer)/quote.tsx`)**
  - iOS: `onValueChange` auto-closes the sheet (breaking month/year wheel changes) and pre-selecting today prevents tapping today from firing `onValueChange`. Switch iOS sheet to draft state + explicit `"Choose <date>"` button.
  - Web: `@expo/ui/community/datetime-picker` renders `null` (empty sheet); add Web `<input type="date">` fallback.
  - Android: pass `themeVariant` for dark mode and validate `isoToLocalDate` so malformed strings cannot throw `RangeError`.
- [x] **`CameraCaptureModal` lifecycle, iOS race & resource leaks (`apps/mobile/src/components/camera-capture-modal.tsx`, `apps/mobile/src/components/profile-photo-picker.tsx`, `apps/mobile/src/lib/avatar-image.ts`)**
  - Conditionally mount inner camera session only when `visible` is true so VisionCamera / `PhotoOutput` / `AppState` listeners aren't allocated while closed.
  - Lower `targetResolution` from 12 MP UHD default to `1280×960`.
  - Track cancellation in `takePhoto()` so closing mid-capture doesn't fire haptics or set stale `capturedUri`.
  - Delete temp captured/resized files on Retake, Close, Switch to Gallery, and after upload/error; revoke Web `blob:` URLs.
  - Release `initialContext` and `cropContext` `SharedObject`s in `avatar-image.ts`.
  - Fix iOS modal/sheet dismissal race before presenting `ImagePicker.launchImageLibraryAsync` / `CameraCaptureModal`.
  - Set `<StatusBar style="light" />` in the dark camera modal, align circular guide with center crop (`0.50`) using measured stage layout, remove duplicate camera-flip button, and handle Android back on preview to retake instead of closing.

---

## Priority 2 — Reliability, Correctness & Visual Trust (Fix Next)

- [x] **Fix `QuoteScreen` revise-mode bugs & UX (`apps/mobile/src/app/(farmer)/quote.tsx`, `quote-selection-sheets.tsx`)**
  - [x] Wait for quotes, addresses & bank accounts before rendering Review in revise mode, and prevent cold-cache new-quote kick-out.
  - [x] Fix revise mode when a previously selected address/bank account was removed (marks form dirty so `"Save changes"` is enabled; avoids blank `"Home — "` / `"XXXX "` summaries).
  - [x] Reset all new-offer state when switching from `openQuote` card to revise mode.
  - [x] Use `offerPriceFromBase()` instead of raw 4-decimal `basePricePerKg` in price validation error; tighten moisture/bean-count validation; fix `"1 quintals"` and untrimmed display.
  - [x] Don't mark empty form `dirty` when toggling kg/quintal; preserve input on malformed decimal instead of wiping.
  - [x] Gate bottom-sheet `keyboardToolbar={open}` so toolbars don't stay mounted and collide.
  - [x] Show today's base price & quintal equivalent on Step 0 to prevent kg/quintal confusion.
  - [x] Add `"Manage saved accounts"` shortcut at 5-account cap in `QuoteBankAccountSection`.
  - [ ] Structural refactor: decompose `QuoteScreen` (1,216 lines) into per-step subcomponents & reducer.
- [x] **Fix `DealPickupAddress` & `DealBankAccount` error handling & cache sync (`deal-pickup-address.tsx`, `deal-bank-account.tsx`)**
  - [x] Surface query errors with Retry instead of silently defaulting to `[]`.
  - [x] Invalidate `queryKeys.quotes` after `savePickupLocation`, initialize empty address/bank caches on create, clear plaintext new bank fields on close/save, and clarify partial-write error messages.
  - [x] Render `<AccountNumber>` reveal toggle on `DealBankAccount`.
- [x] **Fix `DealsScreen` & `DealScreen` data/UX issues (`deals.tsx`, `deal/[dealId].tsx`, `deal-card.tsx`, `deal-payments.tsx`, `my-quotes.tsx`)**
  - [x] Use `dealQuantityKg` / `dealOfferedPricePerKg` instead of offer fields in `DealHistoryRow`.
  - [x] Don't hardcode `"Paid in full"` for all completed deals or show `acceptedAt` as cancellation date.
  - [x] Sort `liveDeals` by urgency (`compareOrderStatuses`) like Home.
  - [x] Fix green `"CANCELLED"` badge in `DealStagePill` and muted grey `"Needs price revision"` pill in `MyQuotesScreen`.
  - [x] Fix `"We could not find this deal."` flash during stale refetch (`loading || quotesResult.isFetching`).
  - [x] Replace brittle `outstandingAmount !== "0.00"` with numeric check; round half-up instead of truncating in `formatRupeeAmount`.
  - [x] Make UTR/UPI references selectable and expose them in `DealPayments` `accessibilityLabel`; elevate removed bank account warning on `DealScreen`.
  - [ ] Add Call / WhatsApp support action on overdue pickups, partial rejections, and payment delays (needs client support phone number).
  - [ ] Support viewing deals older than the 100-item cap on `/api/offers/mine` (needs single-deal API endpoint or pagination).
- [x] **Fix `PriceHistoryScreen` scrub, rounding & refresh bugs (`price-history.tsx`)**
  - [x] Reset/clamp `pressedIndex` on range change; fix quintal `"No change"` threshold; add `RefreshControl` & focus refresh; memoize chart calculations & cache `Intl.NumberFormat`; display single-day data cleanly.
  - [ ] Add Y-axis reference labels/gridlines and isolate scrub readout from chart re-renders.
- [x] **Fix timezone & fetch timeout issues (`farmbridge-api.ts`)**
  - [x] Use `todayInIndia()` IST calendar days instead of `new Date(lastPaidOn)` (UTC midnight) in `findActiveDeals`.
  - [x] Add `AbortController` timeouts to `uploadFarmerAvatar` (30s) and `lookupIfsc` (6s + external `AbortSignal`).
  - [ ] Account for device clock skew in `isOpenQuote` (rely on server-returned expiry status).
- [x] **Fix IFSC lookup & form/input bugs (`bank-account-fields.tsx`, `input-field.tsx`, `form-errors.tsx`, `addresses.tsx`, `payment-methods.tsx`, `onboarding/index.tsx`, `farm-details-form.tsx`, `farm-details.tsx`, `index.tsx`, `profile-photo-picker.tsx`)**
  - [x] Surface IFSC network errors, skip refetching unchanged IFSC on edit, forward `AbortSignal`, clamp bank/branch to 100 chars, enforce `accountHolderName <= 100`, add Show/Hide toggle on `ACCOUNT NUMBER`.
  - [x] Track action type alongside `busyId` so deleting doesn't label `"MAKE DEFAULT"` as `"SAVING…"`; style `DELETE`/`REMOVE` in `theme.danger` with >=44px targets; fix `rowTitle` overflow & wrap actions.
  - [x] Spread `{...inputProps}` after defaults in `InputField`; guard `scroll?.getInnerViewRef?.()` in `form-errors.tsx`.
  - [x] Handle offline/error state for `addressResult` in Onboarding; remove duplicate top `"← Back"` button on steps 1–3.
  - [x] Sync `FarmDetailsForm` when `initial` updates, fix `cocoaTreeCount <= 10_000_000` & `onlyAcres` multi-dot bug, add focus refresh & photo-busy disable in `farm-details.tsx`.
  - [x] Fix South Indian initial-first greeting (`"Welcome, Venkata"` instead of `"Welcome, K."`) in `index.tsx`.
  - [x] Confirm `"Remove photo"` with `ConfirmDialog` in `profile-photo-picker.tsx`.
- [x] **Fix Dark Mode contrast, dead `Learn` tab, admin guard & Web layout (`theme.ts`, `button.tsx`, `card.tsx`, `camera-capture-modal.web.tsx`, `app-tabs.tsx`, `app-tabs.web.tsx`, `_layout.tsx`)**
  - [x] Lighten `Colors.dark.accent` (`#7DBE5F` with dark `accentText`) to pass WCAG AA on dark surfaces; fix `Button variant="ink"` and `Card tone="dark"` in dark mode; fix white-on-white in `camera-capture-modal.web.tsx`.
  - [x] Hide placeholder `Learn` (`explore`) tab until real content exists; fix Web tab bar overlap (`app-tabs.web.tsx`).
  - [x] Handle admin sign-in gracefully in `_layout.tsx` with a clear message and Sign out button.
  - [x] Guard `router.back()` with `router.canGoBack()` across farmer screens.
- [ ] **Engineering hygiene (`apps/mobile/package.json`, `app.json`)**
  - [x] Add `check-types` script to `apps/mobile/package.json` so Turborepo covers mobile.
  - [ ] Add Vitest unit tests for `apps/mobile/src/lib/*` and fix 0-byte `eslint.config.js` / ESLint setup.
  - [ ] Add 401 session-expiry interceptor in `farmbridge-api.ts`.
  - [ ] Replace placeholder `"farmer"` / `com.surya7314.farmer` identifiers in `app.json` before release.

---

## Priority 3 — Structural Upgrades (Rural-First Excellence)

- [x] **Offline query persistence:** Persist non-sensitive TanStack Query cache (`profile`, `price`, `quotes`, `addresses`) to MMKV (`react-native-mmkv` v4 on native, `localStorage` on web) via `PersistQueryClientProvider` so farmers can view pickup dates, prices, and payment receipts offline; clear both in-memory and MMKV storage on sign-out (`clearPersistedQueryCache`).
- [ ] **Localization (i18n):** Wire `expo-localization` + lightweight Telugu & English (and Hindi/Kannada/Malayalam/Tamil as needed) translations across all farmer screens.
- [x] **Stop background tab CPU/battery drain:** Gate `OrderStatusArt` loops (and off-screen `OrderCarousel` cards), `LivePriceCard` `useNow` timer & `LiveBadge` (also respecting Reduce Motion), and `refetchInterval` polling on `useIsScreenFocused()` + `AppState === "active"`; cache `Intl.NumberFormat` instances. (Remaining: replace `useRollingNumber` React `setState` loop; switch `step-progress.tsx` & `segmented-toggle.tsx` from layout `width` to GPU `scaleX`.)
- [ ] **Consolidate duplicated code & share validation:** Merge `deals.ts` + `order-status.ts`, unify the 3 form input implementations, extract shared picker bottom sheet, virtualize lists with `FlatList`/`SectionList`, and move shared Zod schemas into a `packages/validation` package.
- [ ] **Accessibility pass:** Respect OS Reduce Motion in `LiveBadge`, add `accessibilityState`/`accessibilityLabel` to `Button`, `FarmDetailsForm`, `StepProgress`, `SegmentedToggle`, remove nested `Pressable`s, and expose UTRs in `DealPayments`.
