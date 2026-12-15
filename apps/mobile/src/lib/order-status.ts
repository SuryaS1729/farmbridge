import { dealTotal, isDeal, type FarmerDeal } from "@/lib/deals";
import {
  dealStage,
  findActiveDeals,
  findOpenQuote,
  formatDateForIndia,
  formatDateInWords,
  formatDateShort,
  formatPricePerKg,
  formatQuantity,
  formatRupeeAmount,
  todayInIndia,
  type FarmerOffer,
} from "@/lib/farmbridge-api";

/** Where a farmer's order is, as Home shows it. One picture and one step per stage. */
export type OrderStage =
  | "reviewing"
  | "needs_revision"
  | "expired"
  | "accepted"
  | "needs_address"
  | "scheduled"
  | "pickup_today"
  | "pickup_overdue"
  | "collected"
  | "payment_due"
  | "part_paid"
  | "paid"
  | "cancelled";

/** The steps on the card's progress bar. A fully paid deal has passed all of them. */
export const ORDER_STEPS = ["Review", "Accepted", "Date set", "Pickup", "Paid"] as const;

const STEP: Record<OrderStage, number> = {
  reviewing: 1,
  needs_revision: 1,
  expired: 0,
  accepted: 2,
  needs_address: 2,
  scheduled: 3,
  pickup_today: 4,
  pickup_overdue: 4,
  // Collected: pickup is done, and payment is what happens next.
  collected: 5,
  payment_due: 5,
  part_paid: 5,
  paid: ORDER_STEPS.length + 1,
  // Off the steps altogether: the card shows no progress bar.
  cancelled: 0,
};

// Most urgent first, so the card the farmer must act on today sits on top.
const PRIORITY: Record<OrderStage, number> = {
  pickup_today: 0,
  pickup_overdue: 1,
  needs_address: 2,
  needs_revision: 3,
  part_paid: 4,
  payment_due: 5,
  scheduled: 6,
  accepted: 7,
  reviewing: 8,
  expired: 9,
  collected: 10,
  paid: 11,
  cancelled: 12,
};

export type OrderAction =
  | { kind: "edit_quote"; label: string; offerId: string; primary: boolean }
  | { kind: "new_quote"; label: string; primary: boolean }
  | { kind: "open_deal"; label: string; dealId: string; primary: boolean };

export type OrderPickupHandoff = {
  driverName: string;
  driverPhoneNumber: string;
  vehicleNumber: string | null;
  code: string | null;
  verified: boolean;
};

export type OrderStatus = {
  key: string;
  stage: OrderStage;
  /** 1–5 for the step in progress; 6 once fully paid; 0 if cancelled. */
  step: number;
  eyebrow: string;
  headline: string;
  /** Quantity and price, in one line. */
  terms: string | null;
  /** A deal's worth at the agreed price: estimated until the cocoa is weighed. Null for a quote or a cancelled deal. */
  total: { label: string; value: string } | null;
  message: string;
  /** A short date shown as a pill under the headline (e.g. the pickup date). */
  datePill?: string | null;
  /** Active driver dispatch + 4-digit farmer handoff code shown right on the Home card. */
  pickupHandoff?: OrderPickupHandoff | null;
  /** Set for a deal: tapping the card opens its status screen. */
  dealId: string | null;
  action: OrderAction | null;
};

function terms(quintals: string | null, kg: string | null, pricePerKg: string | null) {
  if (!quintals || !kg || !pricePerKg) return null;
  return `${formatPricePerKg(kg)} kg × ₹${formatPricePerKg(pricePerKg)}/kg`;
}

/** Whole days from one ISO date to another. */
function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function quoteStatus(quote: FarmerOffer): OrderStatus {
  const revise = quote.status === "invalid_needs_revision";
  return {
    key: `quote-${quote.id}`,
    stage: revise ? "needs_revision" : "reviewing",
    step: STEP.reviewing,
    eyebrow: "YOUR QUOTE",
    headline: revise ? "Raise your price" : "Reviewing your quote",
    terms: terms(quote.quantityQuintals, quote.quantityKg, quote.offeredPricePerKg),
    total: null,
    message: revise
      ? "Today's price went above your offer. Revise it so the buying team can accept. It expires at the end of today."
      : "",
    dealId: null,
    action: {
      kind: "edit_quote",
      label: revise ? "Revise my price  →" : "Change my quote",
      offerId: quote.id,
      primary: revise,
    },
  };
}

/** How long a recently expired quote stays on Home so the farmer sees it the next day. */
const EXPIRED_QUOTE_HOME_DAYS = 3;

function isExpiredQuote(quote: FarmerOffer) {
  return (
    quote.status === "expired" ||
    ((quote.status === "pending" || quote.status === "invalid_needs_revision") &&
      new Date(quote.expiresAt).getTime() <= Date.now())
  );
}

function findRecentExpiredQuote(quotes: FarmerOffer[] | undefined): FarmerOffer | null {
  if (!quotes || quotes.length === 0) return null;
  const latest = [...quotes].sort(
    (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
  )[0];
  if (!latest || !isExpiredQuote(latest)) return null;
  const daysAgo = daysBetween(todayInIndia(new Date(latest.submittedAt)), todayInIndia());
  if (!Number.isFinite(daysAgo) || daysAgo < 0 || daysAgo > EXPIRED_QUOTE_HOME_DAYS) return null;
  return latest;
}

function expiredQuoteStatus(quote: FarmerOffer): OrderStatus {
  return {
    key: `quote-${quote.id}`,
    stage: "expired",
    step: STEP.expired,
    eyebrow: "YOUR QUOTE",
    headline: "Quote expired",
    terms: terms(quote.quantityQuintals, quote.quantityKg, quote.offeredPricePerKg),
    total: null,
    message: "Raise a new quote with today's price.",
    dealId: null,
    action: {
      kind: "new_quote",
      label: "Raise a new quote  →",
      primary: true,
    },
  };
}

/** A deal's card, for Home and the Deals tab. */
export function dealOrderStatus(deal: FarmerDeal): OrderStatus {
  const base = {
    key: `deal-${deal.dealId}`,
    eyebrow: "YOUR DEAL",
    terms: terms(deal.dealQuantityQuintals, deal.dealQuantityKg, deal.dealOfferedPricePerKg),
    total: dealTotal(deal),
    dealId: deal.dealId,
    action: null,
  };
  const make = (stage: OrderStage, headline: string, message: string, action: OrderAction | null = null) => ({
    ...base,
    stage,
    step: STEP[stage],
    headline,
    message,
    action,
  });

  const pickupHandoff: OrderPickupHandoff | null =
    deal.dealStatus === "open" && !deal.collectedOn && deal.dispatch
      ? {
          driverName: deal.dispatch.driverName,
          driverPhoneNumber: deal.dispatch.driverPhoneNumber,
          vehicleNumber: deal.dispatch.vehicleNumber,
          code: deal.dispatch.handoffOtp,
          verified: deal.dispatch.handoffVerified,
        }
      : null;

  if (deal.dealStatus === "cancelled") {
    return make("cancelled", "Deal cancelled", "No driver will come for this cocoa.");
  }

  switch (dealStage(deal)) {
    case "needs_address":
      return make(
        "needs_address",
        "Quote accepted",
        "Choose a pickup address so the buying team can send a driver.",
        { kind: "open_deal", label: "Choose pickup address  →", dealId: deal.dealId, primary: true },
      );
    case "awaiting_schedule":
      if (pickupHandoff) {
        return {
          ...make("pickup_today", "Driver assigned", ""),
          terms: null,
          total: null,
          pickupHandoff,
        };
      }
      return make("accepted", "Quote accepted", "The buying team will set a pickup date soon.");
    case "pickup_scheduled": {
      const date = deal.pickupScheduledOn!;
      const days = daysBetween(todayInIndia(), date);
      if (days === 0) {
        return {
          ...make("pickup_today", "Pickup today", ""),
          terms: null,
          total: null,
          datePill: formatDateShort(date),
          pickupHandoff,
        };
      }
      if (days < 0) {
        return {
          ...make(
            "pickup_overdue",
            `Pickup was due ${formatDateForIndia(date)}`,
            pickupHandoff
              ? ""
              : "The collection hasn't been recorded yet. If the driver hasn't come, keep your cocoa ready.",
          ),
          pickupHandoff,
        };
      }
      return {
        ...make(
          "scheduled",
          days === 1 ? "Pickup tomorrow" : `Pickup on ${formatDateInWords(date, false)}`,
          "",
        ),
        step: pickupHandoff ? STEP.pickup_today : STEP.scheduled,
        terms: null,
        total: null,
        datePill: formatDateShort(date),
        pickupHandoff,
      };
    }
    case "collected": {
      // "5 quintals (500 kg) of 5.2 quintals (520 kg) accepted", when some was turned down.
      const accepted =
        deal.acceptedWeightQuintals && deal.acceptedWeightKg
          ? formatQuantity(deal.acceptedWeightQuintals, deal.acceptedWeightKg)
          : null;
      const acceptedNote =
        accepted && deal.collectedWeightQuintals && deal.collectedWeightKg && Number(deal.acceptedWeightKg) < Number(deal.collectedWeightKg)
          ? ` ${accepted} of ${formatQuantity(deal.collectedWeightQuintals, deal.collectedWeightKg)} was accepted.`
          : "";
      switch (deal.paymentStatus) {
        case "not_inspected": {
          const collectedDate = deal.collectedOn ? formatDateForIndia(deal.collectedOn) : "recently";
          return make(
            "collected",
            "Cocoa collected",
            `${
              deal.collectedWeightQuintals && deal.collectedWeightKg
                ? `The driver collected ${formatQuantity(deal.collectedWeightQuintals, deal.collectedWeightKg)} on ${collectedDate}.`
                : `The driver collected it on ${collectedDate}.`
            } The buying team will check it, then pay you.`,
          );
        }
        case "unpaid":
          return make(
            "payment_due",
            "Payment on the way",
            deal.payableAmount
              ? `${formatRupeeAmount(deal.payableAmount)} will be sent to your bank account.${acceptedNote}`
              : `Payment will be sent to your bank account.${acceptedNote}`,
          );
        case "part_paid":
          return make(
            "part_paid",
            deal.outstandingAmount
              ? `${formatRupeeAmount(deal.paidAmount)} paid, ${formatRupeeAmount(deal.outstandingAmount)} to go`
              : `${formatRupeeAmount(deal.paidAmount)} paid`,
            `The rest will be sent to your bank account.${acceptedNote}`,
          );
        case "paid": {
          const last = deal.payments[0];
          return make(
            "paid",
            "Fully paid",
            last ? formatDateForIndia(last.paidOn) : "",
          );
        }
      }
    }
  }
}

/** Sort order statuses most urgent first, so a dispatched pickup with a code sits right on top. */
export function compareOrderStatuses(a: OrderStatus, b: OrderStatus) {
  const aActiveCode = Boolean(a.pickupHandoff && !a.pickupHandoff.verified);
  const bActiveCode = Boolean(b.pickupHandoff && !b.pickupHandoff.verified);
  if (aActiveCode !== bActiveCode) return aActiveCode ? -1 : 1;
  return PRIORITY[a.stage] - PRIORITY[b.stage];
}

/** The open quote (or a recently expired one) and every active deal, most urgent first. */
export function findOrderStatuses(quotes: FarmerOffer[] | undefined): OrderStatus[] {
  const open = findOpenQuote(quotes);
  const statuses = findActiveDeals(quotes).filter(isDeal).map(dealOrderStatus);
  if (open) {
    statuses.push(quoteStatus(open));
  } else {
    const expired = findRecentExpiredQuote(quotes);
    if (expired) statuses.push(expiredQuoteStatus(expired));
  }
  return statuses.sort(compareOrderStatuses);
}
