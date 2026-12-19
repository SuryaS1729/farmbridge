# Farmbridge — Suggestions & Improvements

Deep exploration of `apps/api`, `apps/mobile`, `apps/web`, the database layer, and root tooling.

---

## 1. Security Loopholes (fix before any deploy)

- **OTP is printed to Worker logs in plaintext** (`apps/api/src/auth.ts:40-42`) and is unconditional. Until an SMS provider is wired, anyone with log access can sign in as any phone, including the admin phone. This is the top blocker.
- **Dev admin phone is hardcoded in the admin login page** (`apps/web/src/pages/login.tsx:21,217`). It ships in the production bundle as a placeholder, and the same number sits in `.dev.vars`. Remove it.
- **DB-level privilege boundaries are missing.** One Hyperdrive/Postgres role can read everything; there's no RLS, column grants, or restricted role for `account_number_encrypted`, `aadhaar_name`, `handoff_otp`. Application-layer checks (`withVerifiedActor`) are the only guard.
- **Cross-farmer bank references aren't prevented in SQL.** `offers.bank_detail_id` and `deals.bank_detail_id` are single-column FKs (`schema.ts:366,484`), so nothing stops farmer A's offer pointing at farmer B's account. Needs a composite FK on `(bank_detail_id, farmer_id)`.
- **`deal_dispatches.handoff_otp` is stored plaintext with no expiry and no hash** (`schema.ts:686`), unlike the pickup token which is hashed. Brute-force protection is app-only; hash it and add expiry, and make `slip_token_hash` unique.
- **Audit trail is weakly constrained**: `offer_events.actor_id` has no FK (`schema.ts:438`), `event_type` is free text, and `user.role` has no DB CHECK (`schema.ts:50`).
- **Rate limiting is per-isolate in-memory** (`lib/rate-limit.ts`) — resets per Worker isolate/PoP. Add Cloudflare Edge Rate Limiting rules, especially for reveal/claim/public pickup routes.
- **Error logging can leak DB detail.** `console.error(error)` in `index.ts:80` and `with-verified-actor.ts:58` can log Postgres `detail`/constraint values (phone numbers, ciphertext). Redact.
- **Better Auth undocumented routes are live** (`/api/auth/*` serves everything, not just the 4 documented). `update-user` can set arbitrary `user.image` URL. Restrict or explicitly allowlist.
- **Encryption key has no rotation path.** `decryptAccountNumber` accepts key arrays, but the app only loads one secret — rotating would make existing accounts unreadable. Add a key-version/dual-key mechanism.
- **Deployment cookie risk**: admin web on a different registrable domain than API breaks cross-site cookies. Either same-site subdomains or `SameSite=None; Secure`.
- **Live-looking creds sit in ignored env files** (Neon password, `BETTER_AUTH_SECRET`, bank key, PostHog token). Verify git history is clean and rotate before sharing the repo.
- **CORS/trustedOrigins defaults to localhost**, and `withVerifiedActor` builds Better Auth without `trustedOrigins` (`with-verified-actor.ts:32-35`).

---

## 2. Product / Feature Gaps vs Requirements

- **Education management and farmer viewing are absent.** No DB tables, no admin page, no routes. `src/app/(farmer)/(tabs)/explore.tsx` exists but is orphaned (not a tab). Video link-vs-upload decision is still open.
- **Notifications don't exist**: no push tokens, no WhatsApp delivery, no notification outbox. Drivers get only `wa.me` click-to-chat links. Progress on pickups/payments relies on 60s foreground polling.
- **Partial deliveries are not modeled** — `deals` has a single `collected_on`/`collected_weight_kg` column. Needs a `deal_collections` child table. Currently a second pickup can't be recorded.
- **Full lot rejection at inspection is impossible** — DB check forces `accepted_weight_kg > 0` (`schema.ts:523`). The product says partial quality acceptance; full rejection likely needs support.
- **Deal cancellation has no metadata** — `deal_status` has `cancelled` but no `cancelled_at/by/reason`.
- **Offer withdrawal has no endpoint**, though the `withdrawn` status exists.
- **Payments aren't tied to a receiving account snapshot**; `deals.bank_detail_id` is mutable until first payment, and payment rows have no account snapshot.
- **Insurance and loan info are unmodeled** (deliberately separate, but nothing exists).
- **Admin web is a Vite SPA, not TanStack Start** as the README/plan says. If SSR wasn't intended, update the docs; if it was, the architecture drifted.
- **Admin OpenAPI coverage gap**: `admin.ts`, `drivers.ts`, `media.ts` use plain Hono and are missing from `openapi.json`, so generated mobile types don't cover them.
- **Mobile has no admin screens** — admins must use the web app; only a blocker screen exists.

---

## 3. Bugs and Correctness Issues

- **Phone input bug from `todos.md` is still live** (`apps/mobile/src/app/(auth)/sign-in.tsx:253-256`): at 10 digits, the 11th keystroke slices off the first digit instead of freezing. Also: no `maxLength`, cursor jumps to end while editing mid-number, and no 6–9 Indian-mobile prefix validation.
- **Duplicate "OTP locked" Alert markup** in `apps/web/src/components/deal-workspace-panel.tsx` (~lines 725-737 and 771-783).
- **CSV exports only export the current page**, not the full filtered result (`quotes.tsx`, `farmers.tsx`, `deals.tsx`). Deals board is capped at 100.
- **Client/server filter precision mismatch**: web allows 5 decimals in quote filters, API schema allows 2–4 → server 400 shown as vague page error.
- **`ApiError.fields` is never used** by admin forms; server field errors are flattened to a single message.
- **Validation rules are duplicated** across web/mobile/API with no shared `packages/validation`; drift is inevitable.
- **GET routes with write side effects**: `GET /api/offers/mine` lazily expires offers; bank-detail GETs make outbound IFSC HTTP calls and write back.
- **Lazy expiry sweep has no `expires_at` index** on `offers`.
- **My-quotes/deals cap** at newest 100 with no pagination or single-deal endpoint.
- **Missing indexes** on `bank_detail_id`, `driver_id`, `voided_by`, etc.
- **Auth tables use `timestamp` without timezone** while domain tables use `timestamptz` (`schema.ts`).
- **`deals.moisture_percent` / `bean_count_per_100g` lack value checks** that `offers` has.
- **Migration/deploy blockers**: `nodejs_compat` commented out though `pg` is used; top-level `HYPERDRIVE` points at dev; `BETTER_AUTH_URL` hardcoded to localhost; no `db:migrate` script; no production environment block.

---

## 4. Engineering Hygiene

- **Tests barely exist**: 7 unit test files total; no route/integration tests, no mobile tests, no root `test` task in `turbo.json`, no Vitest config, and `progress.md` says tests were never actually run.
- **Lint is broken**: `apps/api` has no lint script/config; `apps/mobile` has a 0-byte `eslint.config.js` and no ESLint dependency; `packages/eslint-config` is unused by every app.
- **No CI/CD at all** — no `.github`, no automated build/lint/typecheck/test/secret-scan.
- **TypeScript drift**: root pins `typescript@7.0.2`, web/mobile on 6.x, API declares none.
- **Repo hygiene**: `.pnpm-store/v11/index.db` is tracked in git, `.claude/` settings tracked, `.impeccable/` not ignored; stale Expo 57 entries in `pnpm-workspace.yaml` against Expo 58; unused `date-fns` (web), unused root `@neon/env`, unused mobile starter deps/files.
- **Stale docs**: root README says TanStack Start and admin-in-mobile; `apps/web/README.md` says "planned"; app READMEs are template npm instructions; `.env.example` files omit `EXPO_PUBLIC_API_URL`, `VITE_API_URL`, `ALLOWED_ORIGINS`, `PUBLIC_WEB_URL`, `R2_PUBLIC_URL`.

---

## 5. Suggested Next Moves (highest leverage first)

1. Replace the dev OTP log with a real SMS provider (MSG91/Exotel) and strip dev admin phone + hardcoded localhost URLs; add production Wrangler env with dedicated Hyperdrive/secrets.
2. Tighten DB integrity: composite FKs for bank accounts, CHECK on role, FK on `offer_events.actor_id`, hash+expire `handoff_otp`, unique `slip_token_hash`, redact error logs.
3. Add `deal_collections` table + full-rejection support + cancellation metadata + offer withdrawal endpoint.
4. Stand up CI: root `test` task, fix lint for API/mobile, `pnpm audit`, typecheck with unified TS version, `db:migrate` script.
5. Build education admin + farmer viewing, and pick notification channel with an outbox table.
6. Fix the phone input freeze bug, duplicate markup, CSV export pagination, and add shared `packages/validation` for cross-surface schemas.
