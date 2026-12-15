import { and, eq, inArray } from "drizzle-orm";

import type { createDb } from "../db/client";
import { dealDispatches } from "../db/schema";
import type { AvatarImageType } from "./avatars";

type Database = ReturnType<typeof createDb>["db"];
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type DbLike = Database | Transaction;

export type DispatchChannel = "whatsapp_link" | "manual_copy" | "whatsapp_api" | "arattai_api";

export const MAX_HANDOFF_OTP_ATTEMPTS = 5;

export type DriverPickupReport = {
  weightKg: string;
  weightQuintals: string;
  unit: "kg" | "quintal";
  note: string | null;
  photoUrl: string | null;
  reportedAt: string;
  otpVerified: boolean;
};

export type ActiveDispatchSummary = {
  id: string;
  batchId: string | null;
  stopOrder: number | null;
  driverId: string | null;
  driverName: string;
  driverPhoneNumber: string;
  vehicleNumber: string | null;
  channel: DispatchChannel;
  instructions: string | null;
  dispatchedAt: string;
  lastResentAt: string | null;
  slipTokenExpiresAt: string | null;
  otpLocked: boolean;
  driverReport: DriverPickupReport | null;
  isStale: boolean;
  staleReasons: Array<"pickup_date" | "pickup_location" | "maps_url">;
};

export type FarmerDispatchSummary = {
  driverName: string;
  driverPhoneNumber: string;
  vehicleNumber: string | null;
  dispatchedAt: string;
  handoffOtp: string | null;
  handoffVerified: boolean;
};

export type DriverStopInfo = {
  dealId: string;
  farmerName: string | null;
  farmerPhoneNumber: string | null;
  farmerVillage: string | null;
  farmerMandal: string | null;
  pickupScheduledOn: string | null;
  pickupLocation: string | null;
  pickupLatitude: string | null;
  pickupLongitude: string | null;
  pickupMapsUrl: string | null;
  quantityKg: string;
  quantityQuintals: string;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Formats YYYY-MM-DD as "12 Dec" (or "Today (12 Dec)" / "Tomorrow (13 Dec)" when relative to businessDate). */
export function formatPickupDateForDriver(isoDate: string | null, businessDate?: string): string {
  if (!isoDate) return "Unscheduled";
  const [year, monthStr, dayStr] = isoDate.split("-");
  const monthIdx = Number(monthStr) - 1;
  const day = Number(dayStr);
  if (!year || Number.isNaN(monthIdx) || Number.isNaN(day) || !MONTHS[monthIdx]) return isoDate;
  const shortDate = `${day} ${MONTHS[monthIdx]}`;

  if (businessDate) {
    if (isoDate === businessDate) return `Today (${shortDate})`;
    const todayUtc = Date.parse(`${businessDate}T00:00:00Z`);
    const targetUtc = Date.parse(`${isoDate}T00:00:00Z`);
    if (!Number.isNaN(todayUtc) && !Number.isNaN(targetUtc)) {
      const diffDays = Math.round((targetUtc - todayUtc) / 86_400_000);
      if (diffDays === 1) return `Tomorrow (${shortDate})`;
    }
  }
  return `${shortDate} ${year}`;
}

/** Strips non-digits for wa.me links (e.g. "+919876543210" -> "919876543210"). */
export function phoneForWhatsApp(phoneNumber: string): string {
  return phoneNumber.replace(/\D/g, "");
}

/** Human-readable phone display for messages (e.g. "+919876543210" -> "+91 98765 43210"). */
export function formatPhoneForMessage(phoneNumber: string | null): string {
  if (!phoneNumber) return "Not available";
  const digits = phoneNumber.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return phoneNumber;
}

/** Short reference derived from deal UUID so drivers & admins can quote it easily on a call. */
export function shortDealRef(dealId: string): string {
  return `FB-${dealId.slice(0, 6).toUpperCase()}`;
}

/**
 * Resolves the best Google Maps navigation URL for a pickup stop:
 * 1. Exact GPS pin (latitude + longitude) -> exact pin link
 * 2. Saved Google Maps link (pickupMapsUrl) -> exact shared link
 * 3. Fallback search query from pickupLocation + village + mandal -> approximate search link
 */
export function resolveMapsLink(stop: {
  pickupLatitude: string | null;
  pickupLongitude: string | null;
  pickupMapsUrl: string | null;
  pickupLocation: string | null;
  farmerVillage: string | null;
  farmerMandal: string | null;
}): { url: string; exact: boolean } | null {
  if (stop.pickupLatitude && stop.pickupLongitude) {
    return {
      url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${stop.pickupLatitude},${stop.pickupLongitude}`,
      )}`,
      exact: true,
    };
  }
  if (stop.pickupMapsUrl?.trim()) {
    return { url: stop.pickupMapsUrl.trim(), exact: true };
  }
  const parts = [stop.pickupLocation, stop.farmerVillage, stop.farmerMandal]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part));
  if (parts.length === 0) return null;
  return {
    url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parts.join(", "))}`,
    exact: false,
  };
}

/** Formats kg cleanly (drops trailing .000 zeros). */
function formatKgClean(quantityKg: string): string {
  const num = Number(quantityKg);
  if (!Number.isFinite(num)) return quantityKg;
  return Number.isInteger(num) ? num.toLocaleString("en-IN") : num.toFixed(2).replace(/\.?0+$/, "");
}

/**
 * Builds the single-stop driver pickup message.
 * Commercial terms (price/kg, payout, bank details) are intentionally never included.
 */
export function buildSingleStopMessage(
  stop: DriverStopInfo,
  options: {
    businessDate?: string;
    instructions?: string | null;
    adminPhoneNumber?: string | null;
    slipUrl?: string | null;
  } = {},
): string {
  const place = [stop.farmerVillage, stop.farmerMandal].filter(Boolean).join(", ");
  const maps = resolveMapsLink(stop);
  const lines: string[] = [
    `FARMBRIDGE PICKUP (${shortDealRef(stop.dealId)})`,
    `Date: ${formatPickupDateForDriver(stop.pickupScheduledOn, options.businessDate)}`,
    "",
    `Farmer: ${stop.farmerName ?? "Farmer"}`,
    `Phone: ${formatPhoneForMessage(stop.farmerPhoneNumber)}`,
    `Qty to pick up: ${stop.quantityQuintals} qtl (${formatKgClean(stop.quantityKg)} kg)`,
    "",
  ];
  if (place) lines.push(`Village/Mandal: ${place}`);
  lines.push(`Address: ${stop.pickupLocation ?? "Call farmer for directions"}`);
  if (maps) {
    lines.push(`${maps.exact ? "Maps" : "Maps (approx)"}: ${maps.url}`);
  }
  if (options.instructions?.trim()) {
    lines.push("", `Note: ${options.instructions.trim()}`);
  }
  if (options.slipUrl) {
    lines.push("", `Pickup slip (call, navigate & mark picked up): ${options.slipUrl}`);
  }
  if (options.adminPhoneNumber) {
    lines.push("", `Admin contact: ${formatPhoneForMessage(options.adminPhoneNumber)}`);
  }
  return lines.join("\n");
}

/**
 * Builds a single combined multi-stop route message for one driver run.
 * Commercial terms (price/kg, payout, bank details) are intentionally never included.
 */
export function buildMultiStopMessage(
  stops: DriverStopInfo[],
  options: {
    businessDate?: string;
    instructions?: string | null;
    adminPhoneNumber?: string | null;
    slipUrl?: string | null;
  } = {},
): string {
  const totalKg = stops.reduce((sum, s) => sum + (Number(s.quantityKg) || 0), 0);
  const totalQtl = (totalKg / 100).toFixed(2).replace(/\.?0+$/, "");
  const uniqueDates = Array.from(new Set(stops.map((s) => s.pickupScheduledOn).filter(Boolean)));
  const headerDate =
    uniqueDates.length === 1
      ? formatPickupDateForDriver(uniqueDates[0]!, options.businessDate)
      : options.businessDate
        ? formatPickupDateForDriver(options.businessDate, options.businessDate)
        : "Scheduled";

  const lines: string[] = [
    `FARMBRIDGE PICKUP ROUTE — ${headerDate}`,
    `${stops.length} ${stops.length === 1 ? "stop" : "stops"} · Total: ${totalQtl} qtl (${formatKgClean(totalKg.toFixed(3))} kg)`,
    "",
  ];

  for (const [idx, stop] of stops.entries()) {
    const place = [stop.farmerVillage, stop.farmerMandal].filter(Boolean).join(", ");
    const maps = resolveMapsLink(stop);
    lines.push(
      `${idx + 1}. ${stop.farmerName ?? "Farmer"} (${shortDealRef(stop.dealId)}) · ${stop.quantityQuintals} qtl (${formatKgClean(stop.quantityKg)} kg)`,
    );
    lines.push(`   Phone: ${formatPhoneForMessage(stop.farmerPhoneNumber)}`);
    if (uniqueDates.length > 1 && stop.pickupScheduledOn) {
      lines.push(`   Date: ${formatPickupDateForDriver(stop.pickupScheduledOn, options.businessDate)}`);
    }
    const addrParts = [place, stop.pickupLocation].filter(Boolean);
    lines.push(`   Location: ${addrParts.join(" — ") || "Call farmer for directions"}`);
    if (maps) {
      lines.push(`   ${maps.exact ? "Maps" : "Maps (approx)"}: ${maps.url}`);
    }
    lines.push("");
  }

  if (options.instructions?.trim()) {
    lines.push(`Note: ${options.instructions.trim()}`);
  }
  if (options.slipUrl) {
    lines.push(`Pickup slip (call, navigate & mark stops picked up): ${options.slipUrl}`);
  }
  if (options.adminPhoneNumber) {
    lines.push(`Admin contact: ${formatPhoneForMessage(options.adminPhoneNumber)}`);
  }

  return lines.join("\n").trimEnd();
}

/** Builds a click-to-chat wa.me URL for the given driver phone and message. */
export function buildWhatsAppUrl(driverPhoneNumber: string, message: string): string {
  const digits = phoneForWhatsApp(driverPhoneNumber);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

// ---------- Pickup slip tokens & scale photo storage ----------

const SLIP_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,80}$/;
const UUID_SEGMENT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PHOTO_FILENAME_SEGMENT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

/** Generates a random 4-digit pickup handoff code ("1000"–"9999") using unbiased rejection sampling. */
export function generateHandoffOtp(): string {
  const buf = new Uint32Array(1);
  const limit = 0x1_0000_0000 - (0x1_0000_0000 % 9000);
  let value = 0;
  do {
    crypto.getRandomValues(buf);
    value = buf[0]!;
  } while (value >= limit);
  return String(1000 + (value % 9000));
}

export function isValidHandoffOtp(value: string): boolean {
  return /^\d{4}$/.test(value);
}

/** Constant-time equality for short verification codes. */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** Generates a 32-byte cryptographically random URL-safe pickup slip token. */
export function generateSlipToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function isValidSlipTokenFormat(token: string): boolean {
  return SLIP_TOKEN_PATTERN.test(token);
}

/** SHA-256 hex digest stored in Postgres instead of the raw pickup slip token. */
export async function hashSlipToken(token: string): Promise<string> {
  const data = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Expires 72 hours after the latest pickup date (end of IST day) or 72 hours from now. */
export function computeSlipExpiry(pickupDates: Array<string | null>, now = new Date()): Date {
  let anchorMs = now.getTime();
  for (const iso of pickupDates) {
    if (!iso) continue;
    const endOfDayMs = Date.parse(`${iso}T23:59:59+05:30`);
    if (!Number.isNaN(endOfDayMs) && endOfDayMs > anchorMs) {
      anchorMs = endOfDayMs;
    }
  }
  return new Date(anchorMs + 72 * 60 * 60 * 1000);
}

/** Resolves the web origin used to build driver pickup slip links. */
export function resolvePublicWebOrigin(
  env: CloudflareBindings,
  requestOrigin: string | undefined,
): string {
  const configured = (env as unknown as { PUBLIC_WEB_URL?: string }).PUBLIC_WEB_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (requestOrigin && /^https?:\/\//i.test(requestOrigin)) {
    return requestOrigin.replace(/\/+$/, "");
  }
  return "http://localhost:5173";
}

export function buildPickupSlipUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}/p/${token}`;
}

export function buildPickupPhotoKey(dispatchId: string, ext: AvatarImageType["ext"]): string {
  if (!UUID_SEGMENT.test(dispatchId)) {
    throw new Error("Invalid dispatch ID for pickup photo storage.");
  }
  return `pickup-slips/${dispatchId}/${crypto.randomUUID()}.${ext}`;
}

export function parseMediaPickupPhotoParams(dispatchId: string, filename: string): string | null {
  if (!UUID_SEGMENT.test(dispatchId) || !PHOTO_FILENAME_SEGMENT.test(filename)) {
    return null;
  }
  return `pickup-slips/${dispatchId}/${filename}`;
}

export function resolvePickupPhotoUrl(
  env: CloudflareBindings | undefined,
  key: string | null | undefined,
): string | null {
  if (!key) return null;
  const publicBase = (env as unknown as { R2_PUBLIC_URL?: string } | undefined)?.R2_PUBLIC_URL?.trim();
  if (publicBase) {
    return `${publicBase.replace(/\/+$/, "")}/${key}`;
  }
  return `/api/media/${key}`;
}

function kgToQuintals(value: string): string {
  const [whole, fraction = ""] = value.split(".");
  const milliKilograms = BigInt(whole) * 1_000n + BigInt(fraction.padEnd(3, "0"));
  const wholeQuintals = milliKilograms / 100_000n;
  const fractionQuintals = (milliKilograms % 100_000n)
    .toString()
    .padStart(5, "0")
    .replace(/0+$/, "");
  return fractionQuintals ? `${wholeQuintals}.${fractionQuintals}` : wholeQuintals.toString();
}

export function toDriverPickupReport(
  dispatch: Pick<
    typeof dealDispatches.$inferSelect,
    | "driverReportedWeightKg"
    | "driverReportedUnit"
    | "driverReportedNote"
    | "driverReportedPhotoKey"
    | "driverReportedAt"
    | "handoffOtpVerifiedAt"
  >,
  env?: CloudflareBindings,
): DriverPickupReport | null {
  if (!dispatch.driverReportedWeightKg || !dispatch.driverReportedAt) return null;
  return {
    weightKg: dispatch.driverReportedWeightKg,
    weightQuintals: kgToQuintals(dispatch.driverReportedWeightKg),
    unit: dispatch.driverReportedUnit ?? "quintal",
    note: dispatch.driverReportedNote,
    photoUrl: resolvePickupPhotoUrl(env, dispatch.driverReportedPhotoKey),
    reportedAt: dispatch.driverReportedAt.toISOString(),
    otpVerified: Boolean(dispatch.handoffOtpVerifiedAt),
  };
}

/** Computes whether an active dispatch is stale compared to the deal's current pickup details. */
export function computeDispatchStaleness(
  dispatch: {
    sentPickupDate: string | null;
    sentPickupLocation: string | null;
    sentMapsUrl: string | null;
  },
  deal: {
    pickupScheduledOn: string | null;
    pickupLocation: string | null;
    pickupLatitude: string | null;
    pickupLongitude: string | null;
    pickupMapsUrl: string | null;
  },
): Array<"pickup_date" | "pickup_location" | "maps_url"> {
  const reasons: Array<"pickup_date" | "pickup_location" | "maps_url"> = [];
  if ((dispatch.sentPickupDate ?? null) !== (deal.pickupScheduledOn ?? null)) {
    reasons.push("pickup_date");
  }
  if ((dispatch.sentPickupLocation ?? null) !== (deal.pickupLocation ?? null)) {
    reasons.push("pickup_location");
  }
  const currentMaps =
    deal.pickupLatitude && deal.pickupLongitude
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          `${deal.pickupLatitude},${deal.pickupLongitude}`,
        )}`
      : (deal.pickupMapsUrl?.trim() ?? null);
  if ((dispatch.sentMapsUrl ?? null) !== currentMaps) {
    reasons.push("maps_url");
  }
  return reasons;
}

/** Resolves the canonical exact Maps URL string stored in sentMapsUrl for staleness comparison. */
export function exactMapsUrlForDeal(deal: {
  pickupLatitude: string | null;
  pickupLongitude: string | null;
  pickupMapsUrl: string | null;
}): string | null {
  if (deal.pickupLatitude && deal.pickupLongitude) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${deal.pickupLatitude},${deal.pickupLongitude}`,
    )}`;
  }
  return deal.pickupMapsUrl?.trim() || null;
}

/** Fetches active dispatches keyed by dealId for a batch of deals. */
export async function activeDispatchesByDeal(db: DbLike, dealIds: string[]) {
  if (dealIds.length === 0) return new Map<string, typeof dealDispatches.$inferSelect>();
  const rows = await db
    .select()
    .from(dealDispatches)
    .where(and(inArray(dealDispatches.dealId, dealIds), eq(dealDispatches.status, "active")));
  return new Map(rows.map((row) => [row.dealId, row]));
}

export function toAdminDispatchSummary(
  dispatch: typeof dealDispatches.$inferSelect | undefined,
  deal: {
    pickupScheduledOn: string | null;
    pickupLocation: string | null;
    pickupLatitude: string | null;
    pickupLongitude: string | null;
    pickupMapsUrl: string | null;
  },
  env?: CloudflareBindings,
): ActiveDispatchSummary | null {
  if (!dispatch) return null;
  const staleReasons = computeDispatchStaleness(dispatch, deal);
  return {
    id: dispatch.id,
    batchId: dispatch.batchId,
    stopOrder: dispatch.stopOrder,
    driverId: dispatch.driverId,
    driverName: dispatch.driverName,
    driverPhoneNumber: dispatch.driverPhoneNumber,
    vehicleNumber: dispatch.vehicleNumber,
    channel: dispatch.channel,
    instructions: dispatch.instructions,
    dispatchedAt: dispatch.dispatchedAt.toISOString(),
    lastResentAt: dispatch.lastResentAt ? dispatch.lastResentAt.toISOString() : null,
    slipTokenExpiresAt: dispatch.slipTokenExpiresAt
      ? dispatch.slipTokenExpiresAt.toISOString()
      : null,
    otpLocked:
      !dispatch.handoffOtpVerifiedAt &&
      dispatch.handoffOtpAttempts >= MAX_HANDOFF_OTP_ATTEMPTS,
    driverReport: toDriverPickupReport(dispatch, env),
    isStale: staleReasons.length > 0,
    staleReasons,
  };
}

export function toFarmerDispatchSummary(
  dispatch: typeof dealDispatches.$inferSelect | undefined,
): FarmerDispatchSummary | null {
  if (!dispatch) return null;
  return {
    driverName: dispatch.driverName,
    driverPhoneNumber: dispatch.driverPhoneNumber,
    vehicleNumber: dispatch.vehicleNumber,
    dispatchedAt: dispatch.dispatchedAt.toISOString(),
    handoffOtp: dispatch.handoffOtp,
    handoffVerified: Boolean(dispatch.handoffOtpVerifiedAt),
  };
}
