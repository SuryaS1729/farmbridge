import { authClient } from "@/lib/auth-client";

export type DailyCocoaPrice = {
  businessDate: string;
  basePricePerKg: string;
  basePricePerQuintal: string;
  currency: string;
};

export function formatPricePerKg(value: string) {
  const [whole, fraction = ""] = value.split(".");
  const trimmedFraction = fraction.replace(/0+$/, "");
  return trimmedFraction ? `${whole}.${trimmedFraction}` : whole;
}

export function formatDateForIndia(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : value;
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

/** Whole rupees with Indian digit grouping, e.g. ₹1,23,456. */
export function formatRupees(amount: number) {
  return `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Math.round(amount))}`;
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

export type TodayPriceResponse = {
  businessDate: string;
  price: DailyCocoaPrice | null;
};

export type QuoteInput = {
  offeredPricePerKg: string;
  quantity: string;
  quantityUnit: "kg" | "quintal";
  moisturePercent: number;
  beanCountPer100g: number;
  readyOn: string;
} & (
  | { pickupAddressId: string; newPickupAddress?: never }
  | { newPickupAddress: AddressInput; pickupAddressId?: never }
);

export type SubmittedOffer = {
  id: string;
  status: string;
  expiresAt: string;
};

export type FarmerOffer = {
  id: string;
  offeredPricePerKg: string;
  quantityKg: string;
  quantityQuintals: string;
  moisturePercent: string;
  beanCountPer100g: string;
  readyOn: string;
  offerPickupLocation: string | null;
  status:
    | "pending"
    | "invalid_needs_revision"
    | "accepted"
    | "rejected"
    | "withdrawn"
    | "expired";
  rejectionReason: string | null;
  submittedAt: string;
  expiresAt: string;
  dealId: string | null;
  dealStatus: "open" | "completed" | "cancelled" | null;
  acceptedAt: string | null;
  dealOfferedPricePerKg: string | null;
  dealQuantityKg: string | null;
  dealQuantityQuintals: string | null;
  dealMoisturePercent: string | null;
  dealBeanCountPer100g: string | null;
  dealReadyOn: string | null;
  pickupLocation: string | null;
  pickupScheduledOn: string | null;
  collectedOn: string | null;
  collectedWeightKg: string | null;
  collectedWeightQuintals: string | null;
};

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
  return request<TodayPriceResponse>("/api/prices/today", { method: "GET" });
}

export type PriceHistoryRange = "week" | "month" | "year";

export type PriceHistoryResponse = {
  range: PriceHistoryRange;
  /** First and last day of the range, ISO `YYYY-MM-DD`. */
  from: string;
  to: string;
  /** Published prices, oldest first; days with no price are left out. */
  points: { businessDate: string; basePricePerKg: string }[];
};

export function getPriceHistory(range: PriceHistoryRange) {
  return request<PriceHistoryResponse>(`/api/prices/history?range=${range}`, { method: "GET" });
}

export function submitQuote(input: QuoteInput) {
  return request<{ offer: SubmittedOffer }>("/api/offers", {
    method: "POST",
    body: input,
  });
}

/** Changes an open quote. It goes back to "pending" and keeps its end-of-day expiry. */
export function reviseQuote(offerId: string, input: QuoteInput) {
  return request<{ offer: SubmittedOffer }>(`/api/offers/${offerId}/revise`, {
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

/** How long a collected deal stays on Home. Nothing marks a deal completed yet, so this hides it. */
const COLLECTED_DEAL_HOME_DAYS = 7;

/** Where an accepted quote's deal is, from the farmer's point of view. */
export type DealStage = "needs_address" | "awaiting_schedule" | "pickup_scheduled" | "collected";

export function dealStage(quote: FarmerOffer): DealStage {
  if (quote.collectedOn) return "collected";
  if (quote.pickupScheduledOn) return "pickup_scheduled";
  if (!quote.pickupLocation) return "needs_address";
  return "awaiting_schedule";
}

/** Accepted deals still in progress, plus ones collected in the last week, newest first. */
export function findActiveDeals(quotes: FarmerOffer[] | undefined) {
  const cutoff = Date.now() - COLLECTED_DEAL_HOME_DAYS * 24 * 60 * 60 * 1000;
  return (quotes ?? []).filter(
    (quote) =>
      quote.status === "accepted" &&
      quote.dealId !== null &&
      quote.dealStatus === "open" &&
      (!quote.collectedOn || new Date(quote.collectedOn).getTime() >= cutoff),
  );
}

export function getMyQuotes() {
  return request<{ offers: FarmerOffer[] }>("/api/offers/mine", {
    method: "GET",
  });
}

export function savePickupLocation(dealId: string, pickupLocation: string) {
  return request<{ pickupLocation: string }>(`/api/deals/${dealId}/pickup-location`, {
    method: "POST",
    body: { pickupLocation },
  });
}

export type FarmerProfileInput = {
  aadhaarName: string;
  village: string;
  mandal: string;
  farmSizeAcres: string;
  cocoaTreeCount: number;
};

export type FarmerProfile = {
  aadhaarName: string | null;
  village: string | null;
  mandal: string | null;
  farmSizeAcres: string | null;
  cocoaTreeCount: number | null;
  onboardedAt: string | null;
};

export type FarmerProfileResponse = {
  profile: FarmerProfile | null;
  onboarded: boolean;
};

export function getFarmerProfile() {
  return request<FarmerProfileResponse>("/api/farmer/profile", {
    method: "GET",
  });
}

export function saveFarmerProfile(input: FarmerProfileInput) {
  return request<FarmerProfileResponse>("/api/farmer/profile", {
    method: "POST",
    body: input,
  });
}

export type AddressInput = {
  label: string;
  address: string;
};

export type FarmerAddress = AddressInput & {
  id: string;
  isDefault: boolean;
  createdAt: string;
};

export function getAddresses() {
  return request<{ addresses: FarmerAddress[] }>("/api/farmer/addresses", {
    method: "GET",
  });
}

export function createAddress(input: AddressInput & { isDefault?: boolean }) {
  return request<{ address: FarmerAddress }>("/api/farmer/addresses", {
    method: "POST",
    body: input,
  });
}

export function updateAddress(id: string, input: AddressInput) {
  return request<{ address: FarmerAddress }>(`/api/farmer/addresses/${id}`, {
    method: "PATCH",
    body: input,
  });
}

export function setDefaultAddress(id: string) {
  return request<{ id: string }>(`/api/farmer/addresses/${id}/default`, {
    method: "POST",
  });
}

export function deleteAddress(id: string) {
  return request<{ id: string }>(`/api/farmer/addresses/${id}`, {
    method: "DELETE",
  });
}

/** Where the buying team sends the farmer's money. The full account number is never sent back. */
export type BankDetails = {
  accountHolderName: string;
  accountNumberLast4: string;
  ifsc: string;
  bankName: string | null;
  branchName: string | null;
  upiId: string | null;
  updatedAt: string;
};

export type BankDetailsInput = {
  accountHolderName: string;
  accountNumber: string;
  ifsc: string;
  bankName: string | null;
  branchName: string | null;
  upiId: string | null;
};

export function getBankDetails() {
  return request<{ bankDetails: BankDetails | null }>("/api/farmer/bank-details", {
    method: "GET",
  });
}

export function saveBankDetails(input: BankDetailsInput) {
  return request<{ bankDetails: BankDetails }>("/api/farmer/bank-details", {
    method: "POST",
    body: input,
  });
}

export type IfscBranch = { bank: string; branch: string; city: string | null };

/**
 * Looks up the bank and branch for an IFSC in Razorpay's free public directory.
 * Only the IFSC (a public branch code) is sent. Returns null for an unknown code.
 */
export async function lookupIfsc(ifsc: string): Promise<IfscBranch | null> {
  const response = await fetch(`https://ifsc.razorpay.com/${encodeURIComponent(ifsc)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("IFSC lookup failed.");
  const data = (await response.json()) as { BANK?: string; BRANCH?: string; CITY?: string };
  if (!data.BANK || !data.BRANCH) return null;
  return { bank: data.BANK, branch: data.BRANCH, city: data.CITY ?? null };
}
