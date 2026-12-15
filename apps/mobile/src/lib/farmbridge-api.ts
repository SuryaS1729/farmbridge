import { File } from "expo-file-system";
import { Platform } from "react-native";

import type { components, paths } from "@/lib/api-types";
import { authClient } from "@/lib/auth-client";

// Request and response types come from the API's OpenAPI spec, generated into
// api-types.ts. After an API change: `pnpm --filter api openapi`, then
// `pnpm --filter mobile api-types`.
type Schemas = components["schemas"];
type Method = "get" | "post" | "patch" | "delete";
type Operation<P extends keyof paths, M extends Method> = NonNullable<paths[P][M]>;
type Json<T> = T extends { content: { "application/json": infer Body } } ? Body : never;
/** The JSON body of a route's success reply (200, or 201 for a create). */
type Success<P extends keyof paths, M extends Method> =
  Operation<P, M> extends { responses: infer R }
    ? R extends { 200: infer Ok } ? Json<Ok> : R extends { 201: infer Created } ? Json<Created> : never
    : never;
/** The JSON body a route accepts. */
type RequestBody<P extends keyof paths, M extends Method> =
  Operation<P, M> extends { requestBody: infer B } ? Json<B> : never;

export type DailyCocoaPrice = NonNullable<Schemas["TodayPrice"]["price"]>;

export function formatPricePerKg(value: string) {
  const [whole, fraction = ""] = value.split(".");
  const trimmedFraction = fraction.replace(/0+$/, "");
  return trimmedFraction ? `${whole}.${trimmedFraction}` : whole;
}

export function formatDateForIndia(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : value;
}

/** "2026-12-15" as "15th December 2026", or "15th December" without the year. */
export function formatDateInWords(value: string, withYear = true) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const day = Number(match[3]);
  const month = Number(match[2]);
  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  if (month < 1 || month > 12) return value;
  const suffix =
    day % 100 >= 11 && day % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][day % 10 > 3 ? 0 : day % 10];
  return `${day}${suffix} ${months[month - 1]}${withYear ? ` ${match[1]}` : ""}`;
}

/** "2026-12-15" as "15-12-26". */
export function formatDateShort(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}-${match[2]}-${match[1].slice(2)}` : value;
}

/**
 * The base price as a starting offer. Base prices can have four decimals (a quintal
 * price converted to kg), but offers take two, so round *up* to stay at or above base.
 */
export function offerPriceFromBase(basePricePerKg: string) {
  const [whole, fraction = ""] = basePricePerKg.split(".");
  const digits = fraction.padEnd(4, "0");
  let paise = BigInt(whole) * 100n + BigInt(digits.slice(0, 2));
  if (/[1-9]/.test(digits.slice(2))) paise += 1n;
  const rupees = paise / 100n;
  const rest = (paise % 100n).toString().padStart(2, "0").replace(/0+$/, "");
  return rest ? `${rupees}.${rest}` : rupees.toString();
}

/**
 * A quantity in both units, e.g. "2.5 quintals (250 kg)". Quotes are stored in kg and
 * don't record which unit the farmer typed, so showing both always matches what they entered.
 */
export function formatQuantity(quintals: string, kg: string) {
  const unit = quintals === "1" ? "quintal" : "quintals";
  return `${quintals} ${unit} (${formatPricePerKg(kg)} kg)`;
}

const wholeRupeeFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** Whole rupees with Indian digit grouping, e.g. ₹1,23,456. */
export function formatRupees(amount: number) {
  return `₹${wholeRupeeFormatter.format(Math.round(amount))}`;
}

/** An exact rupee amount from the API (a decimal string), rounded half-up to paise when needed: ₹1,27,750 or ₹30,314.87. */
export function formatRupeeAmount(value: string) {
  const trimmed = value.trim();
  const negative = trimmed.startsWith("-");
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [wholeRaw = "0", fraction = ""] = unsigned.split(".");
  let totalPaise = BigInt(wholeRaw || "0") * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));
  if (fraction.length > 2 && Number(fraction[2]) >= 5) {
    totalPaise += 1n;
  }
  const rupees = totalPaise / 100n;
  const paise = (totalPaise % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}₹${wholeRupeeFormatter.format(Number(rupees))}${paise === "00" ? "" : `.${paise}`}`;
}

/** Today's date in India as ISO `YYYY-MM-DD`, matching the API's business date. */
export function todayInIndia(now = new Date()) {
  const parts: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now)) {
    parts[part.type] = part.value;
  }
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export type TodayPriceResponse = Schemas["TodayPrice"];

/**
 * A new or revised quote. The spec can't say "exactly one pickup address" or "exactly one
 * bank account" (the API checks those in code), so the rules are added here on top of the
 * generated body.
 */
export type QuoteInput = RequestBody<"/api/offers", "post"> &
  (
    | { pickupAddressId: string; newPickupAddress?: never }
    | { newPickupAddress: AddressInput; pickupAddressId?: never }
  ) &
  (
    | { bankDetailId: string; newBankDetails?: never }
    | { newBankDetails: BankAccountInput; bankDetailId?: never }
  );

export type SubmittedOffer = Schemas["Offer"];

export type FarmerOffer = Schemas["FarmerOffer"];

const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8787"
).replace(/\/$/, "");

async function request<T>(path: string, options: { method: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown }) {
  const result = await authClient.$fetch<T>(`${API_BASE_URL}${path}`, {
    method: options.method,
    body: options.body,
  });

  if (result.error) {
    // Our API sends `{ error: "..." }`; Better Auth's own errors use `message`.
    const apiError = result.error as { error?: string; message?: string };
    throw new Error(apiError.error || apiError.message || "The request could not be completed.");
  }

  if (result.data === null || result.data === undefined) {
    throw new Error("Farmbridge returned an empty response.");
  }

  return result.data;
}

export function getTodayPrice() {
  return request<Success<"/api/prices/today", "get">>("/api/prices/today", { method: "GET" });
}

export type PriceHistoryRange = Schemas["PriceHistoryRange"];

/** Published prices from `from` to `to`, oldest first; days with no price are left out. */
export type PriceHistoryResponse = Schemas["PriceHistory"];

export function getPriceHistory(range: PriceHistoryRange) {
  return request<Success<"/api/prices/history", "get">>(`/api/prices/history?range=${range}`, { method: "GET" });
}

export function submitQuote(input: QuoteInput) {
  return request<Success<"/api/offers", "post">>("/api/offers", {
    method: "POST",
    body: input,
  });
}

/** Changes an open quote. It goes back to "pending" and keeps its end-of-day expiry. */
export function reviseQuote(offerId: string, input: QuoteInput) {
  return request<Success<"/api/offers/{offerId}/revise", "post">>(`/api/offers/${offerId}/revise`, {
    method: "POST",
    body: input,
  });
}

/** Still waiting on the buying team and not past its end-of-day expiry, so it can be revised. */
export function isOpenQuote(quote: FarmerOffer) {
  return (
    (quote.status === "pending" || quote.status === "invalid_needs_revision") &&
    new Date(quote.expiresAt).getTime() > Date.now()
  );
}

/** A farmer can have only one open quote at a time (the API enforces it). */
export function findOpenQuote(quotes: FarmerOffer[] | undefined) {
  return quotes?.find(isOpenQuote) ?? null;
}

/** How long a fully paid deal stays on Home after its last payment, so the farmer sees it land. */
const PAID_DEAL_HOME_DAYS = 3;

/** Where an accepted quote's deal is, from the farmer's point of view. */
export type DealStage = "needs_address" | "awaiting_schedule" | "pickup_scheduled" | "collected";

export function dealStage(quote: FarmerOffer): DealStage {
  if (quote.collectedOn) return "collected";
  if (quote.pickupScheduledOn) return "pickup_scheduled";
  if (!quote.pickupLocation) return "needs_address";
  return "awaiting_schedule";
}

/** Accepted deals not yet fully paid, plus ones paid off in the last few IST days, newest first. */
export function findActiveDeals(quotes: FarmerOffer[] | undefined) {
  const todayIso = todayInIndia();
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  return (quotes ?? []).filter((quote) => {
    if (quote.status !== "accepted" || quote.dealId === null) return false;
    if (quote.dealStatus === "open") return true;
    // Payments come newest first; a completed deal always has at least one.
    const lastPaidOn = quote.payments[0]?.paidOn;
    if (quote.dealStatus !== "completed" || !lastPaidOn) return false;
    const paidMs = Date.parse(`${lastPaidOn}T00:00:00Z`);
    if (!Number.isFinite(paidMs)) return false;
    const daysAgo = Math.round((todayMs - paidMs) / 86_400_000);
    return daysAgo <= PAID_DEAL_HOME_DAYS;
  });
}

export function getMyQuotes() {
  return request<Success<"/api/offers/mine", "get">>("/api/offers/mine", {
    method: "GET",
  });
}

export type SavePickupLocationInput = RequestBody<"/api/deals/{dealId}/pickup-location", "post">;

export function savePickupLocation(
  dealId: string,
  input: string | SavePickupLocationInput,
) {
  const body: SavePickupLocationInput =
    typeof input === "string" ? { pickupLocation: input } : input;
  return request<Success<"/api/deals/{dealId}/pickup-location", "post">>(`/api/deals/${dealId}/pickup-location`, {
    method: "POST",
    body,
  });
}

export type RequestRescheduleInput = RequestBody<"/api/deals/{dealId}/reschedule-request", "post">;

export function requestPickupReschedule(dealId: string, input: RequestRescheduleInput) {
  return request<Success<"/api/deals/{dealId}/reschedule-request", "post">>(
    `/api/deals/${dealId}/reschedule-request`,
    { method: "POST", body: input },
  );
}

export function withdrawPickupReschedule(dealId: string) {
  return request<Success<"/api/deals/{dealId}/reschedule-request", "delete">>(
    `/api/deals/${dealId}/reschedule-request`,
    { method: "DELETE" },
  );
}

export type FarmerProfileInput = RequestBody<"/api/farmer/profile", "post">;

export type FarmerProfile = Schemas["FarmerProfile"];

export type FarmerProfileResponse = Success<"/api/farmer/profile", "get">;

export function resolveMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^(https?:|file:|content:|blob:|data:)/i.test(url)) return url;
  return `${API_BASE_URL}${url.startsWith("/") ? url : `/${url}`}`;
}

export function getFarmerProfile() {
  return request<Success<"/api/farmer/profile", "get">>("/api/farmer/profile", {
    method: "GET",
  });
}

export function saveFarmerProfile(input: FarmerProfileInput) {
  return request<Success<"/api/farmer/profile", "post">>("/api/farmer/profile", {
    method: "POST",
    body: input,
  });
}

/** Uploads a local JPEG photo as multipart form data; the API stores it in Cloudflare R2. */
export async function uploadFarmerAvatar(
  fileUri: string,
): Promise<Success<"/api/farmer/avatar", "post">> {
  const formData = new FormData();
  if (Platform.OS === "web") {
    const response = await fetch(fileUri);
    const blob = await response.blob();
    formData.append("file", blob, "avatar.jpg");
  } else {
    // Expo's global WinterCG fetch does not support React Native's legacy { uri, name, type }
    // FormData part; it expects a Blob or an expo-file-system File (which implements bytes()).
    const normalizedUri = fileUri.startsWith("/") ? `file://${fileUri}` : fileUri;
    formData.append("file", new File(normalizedUri));
  }

  const headers: Record<string, string> = {};
  if (Platform.OS !== "web") {
    const cookie = await authClient.getCookie();
    if (cookie) headers.Cookie = cookie;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/farmer/avatar`, {
      method: "POST",
      body: formData,
      headers,
      credentials: Platform.OS === "web" ? "include" : "omit",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }

  const data = (await response.json().catch(() => null)) as
    | Success<"/api/farmer/avatar", "post">
    | { error?: string; message?: string }
    | null;

  if (!response.ok) {
    const message =
      (data && "error" in data && data.error) ||
      (data && "message" in data && data.message) ||
      "Could not upload your photo. Try again.";
    throw new Error(message);
  }

  if (!data || !("avatarUrl" in data) || !data.avatarUrl) {
    throw new Error("Farmbridge returned an empty photo response.");
  }

  return data;
}

export function deleteFarmerAvatar() {
  return request<Success<"/api/farmer/avatar", "delete">>("/api/farmer/avatar", {
    method: "DELETE",
  });
}

export type AddressInput = RequestBody<"/api/farmer/addresses/{addressId}", "patch">;

export type FarmerAddress = Schemas["FarmerAddress"];

export function getAddresses() {
  return request<Success<"/api/farmer/addresses", "get">>("/api/farmer/addresses", {
    method: "GET",
  });
}

export function createAddress(input: RequestBody<"/api/farmer/addresses", "post">) {
  return request<Success<"/api/farmer/addresses", "post">>("/api/farmer/addresses", {
    method: "POST",
    body: input,
  });
}

export function updateAddress(id: string, input: AddressInput) {
  return request<Success<"/api/farmer/addresses/{addressId}", "patch">>(`/api/farmer/addresses/${id}`, {
    method: "PATCH",
    body: input,
  });
}

export function setDefaultAddress(id: string) {
  return request<Success<"/api/farmer/addresses/{addressId}/default", "post">>(`/api/farmer/addresses/${id}/default`, {
    method: "POST",
  });
}

export function deleteAddress(id: string) {
  return request<Success<"/api/farmer/addresses/{addressId}", "delete">>(`/api/farmer/addresses/${id}`, {
    method: "DELETE",
  });
}

/** A saved account the buying team can pay into. The full account number is never sent back. */
export type BankAccount = Schemas["MaskedBankAccount"];

/** A bank account's details as typed, including the full number. */
export type BankAccountInput = RequestBody<"/api/farmer/bank-details/{bankDetailId}", "patch">;

/** At most this many saved accounts; the API enforces it. */
export const MAX_BANK_ACCOUNTS = 5;

export function getBankAccounts() {
  return request<Success<"/api/farmer/bank-details", "get">>("/api/farmer/bank-details", {
    method: "GET",
  });
}

export function createBankAccount(input: RequestBody<"/api/farmer/bank-details", "post">) {
  return request<Success<"/api/farmer/bank-details", "post">>("/api/farmer/bank-details", {
    method: "POST",
    body: input,
  });
}

export function updateBankAccount(id: string, input: BankAccountInput) {
  return request<Success<"/api/farmer/bank-details/{bankDetailId}", "patch">>(`/api/farmer/bank-details/${id}`, {
    method: "PATCH",
    body: input,
  });
}

export function setDefaultBankAccount(id: string) {
  return request<Success<"/api/farmer/bank-details/{bankDetailId}/default", "post">>(
    `/api/farmer/bank-details/${id}/default`,
    { method: "POST" },
  );
}

export function removeBankAccount(id: string) {
  return request<Success<"/api/farmer/bank-details/{bankDetailId}", "delete">>(`/api/farmer/bank-details/${id}`, {
    method: "DELETE",
  });
}

/** The full number of one of the farmer's own accounts, to check it. Each call is recorded. */
export function revealBankAccount(id: string) {
  return request<Success<"/api/farmer/bank-details/{bankDetailId}/reveal", "post">>(
    `/api/farmer/bank-details/${id}/reveal`,
    { method: "POST" },
  );
}

/** Switches which saved account an open deal is paid into; refused once a payment is recorded. */
export function saveDealBankAccount(dealId: string, bankDetailId: string) {
  return request<Success<"/api/deals/{dealId}/bank-details", "post">>(`/api/deals/${dealId}/bank-details`, {
    method: "POST",
    body: { bankDetailId },
  });
}

/** "SBI savings · XXXX 1234", for a one-line mention of an account. */
export function bankAccountLine(account: { label: string; accountNumberLast4: string }) {
  return `${account.label} · XXXX ${account.accountNumberLast4}`;
}

export type IfscBranch = { bank: string; branch: string; city: string | null };

/**
 * Looks up the bank and branch for an IFSC in Razorpay's free public directory.
 * Only the IFSC (a public branch code) is sent. Returns null for an unknown code.
 */
export async function lookupIfsc(ifsc: string, externalSignal?: AbortSignal): Promise<IfscBranch | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6_000);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timeout);
      throw new Error("IFSC lookup cancelled.");
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }
  try {
    const response = await fetch(`https://ifsc.razorpay.com/${encodeURIComponent(ifsc)}`, {
      signal: controller.signal,
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error("IFSC lookup failed.");
    const data = (await response.json()) as { BANK?: string; BRANCH?: string; CITY?: string };
    if (!data.BANK || !data.BRANCH) return null;
    return { bank: data.BANK, branch: data.BRANCH, city: data.CITY ?? null };
  } finally {
    clearTimeout(timeout);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}
