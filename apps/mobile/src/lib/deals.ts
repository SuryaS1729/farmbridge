import {
  dealStage,
  formatDateForIndia,
  formatQuantity,
  formatRupees,
  todayInIndia,
  type FarmerOffer,
} from "@/lib/farmbridge-api";

/** A quote the buying team accepted, which is what makes it a deal. */
export type FarmerDeal = FarmerOffer & { dealId: string };

export function isDeal(quote: FarmerOffer): quote is FarmerDeal {
  return quote.status === "accepted" && quote.dealId !== null;
}

/** Calendar date in India for an API timestamp, as DD-MM-YYYY. */
export function formatTimestampDate(value: string) {
  return formatDateForIndia(todayInIndia(new Date(value)));
}

/**
 * What the cocoa is worth at the agreed price. It is an estimate from the agreed
 * quantity until the driver's scale weight is recorded. Null for a cancelled deal.
 */
export function dealTotal(deal: FarmerDeal): { label: string; value: string } | null {
  if (deal.dealStatus === "cancelled") return null;
  const weighed = deal.collectedOn !== null && deal.collectedWeightKg !== null;
  const total = Number(deal.dealOfferedPricePerKg) * Number(weighed ? deal.collectedWeightKg : deal.dealQuantityKg);
  if (!Number.isFinite(total) || total <= 0) return null;
  return { label: weighed ? "Total price" : "Estimated total", value: formatRupees(total) };
}

export type DealSummary = {
  /** Short stage name for a pill. */
  label: string;
  /** What is happening now, in a few words. */
  headline: string;
  /** What the farmer should do or expect next. */
  message: string;
  /** The buying team has just done something the farmer must know about, or needs an answer. */
  highlighted: boolean;
};

/** One wording for a deal's stage, shared by Home, the Deals tab and the status screen. */
export function describeDeal(deal: FarmerDeal): DealSummary {
  if (deal.dealStatus === "cancelled") {
    return {
      label: "CANCELLED",
      headline: "This deal was cancelled",
      message: "No driver will come for this cocoa.",
      highlighted: false,
    };
  }

  switch (dealStage(deal)) {
    case "needs_address":
      return {
        label: "ADDRESS NEEDED",
        headline: "Choose your pickup address",
        message: "The buying team accepted your quote. They need an address before they can send a driver.",
        highlighted: true,
      };
    case "awaiting_schedule":
      return {
        label: "ACCEPTED",
        headline: "Waiting for a pickup date",
        message: "The buying team accepted your quote. They will set a pickup date soon.",
        highlighted: false,
      };
    case "pickup_scheduled": {
      const date = deal.pickupScheduledOn!;
      const today = todayInIndia();
      // ISO dates compare correctly as strings.
      if (date < today) {
        return {
          label: "PICKUP DUE",
          headline: `Pickup was due on ${formatDateForIndia(date)}`,
          message: "The collection has not been recorded yet. If the driver has not come, keep your cocoa ready.",
          highlighted: true,
        };
      }
      return {
        label: "PICKUP SCHEDULED",
        headline: date === today ? "Driver comes today" : `Driver comes on ${formatDateForIndia(date)}`,
        message: "Keep your cocoa ready at your pickup address.",
        highlighted: true,
      };
    }
    case "collected":
      return {
        label: "COLLECTED",
        headline: "Your cocoa was collected",
        message:
          deal.collectedWeightQuintals && deal.collectedWeightKg
            ? `The driver collected ${formatQuantity(deal.collectedWeightQuintals, deal.collectedWeightKg)} on ${formatDateForIndia(deal.collectedOn!)}.`
            : `The driver collected it on ${formatDateForIndia(deal.collectedOn!)}.`,
        highlighted: true,
      };
  }
}

export type DealStep = {
  title: string;
  detail: string | null;
  state: "done" | "current" | "upcoming";
};

/** The deal's steps in order. Payment is left out until the buying team can record it. */
export function dealSteps(deal: FarmerDeal): DealStep[] {
  const collected = deal.collectedOn !== null;
  const steps: DealStep[] = [
    {
      title: "Quote accepted",
      detail: deal.acceptedAt ? formatTimestampDate(deal.acceptedAt) : null,
      state: "done",
    },
  ];
  // A cancelled deal goes no further, so don't show steps that will never happen.
  if (deal.dealStatus === "cancelled") return steps;

  // The team can record a collection without ever scheduling it; skip the step then.
  if (!collected || deal.pickupScheduledOn) {
    steps.push({
      title: deal.pickupScheduledOn ? "Pickup scheduled" : "Pickup date",
      detail: deal.pickupScheduledOn
        ? formatDateForIndia(deal.pickupScheduledOn)
        : deal.pickupLocation
          ? "Not set yet"
          : "Needs your address first",
      state: collected ? "done" : "current",
    });
  }
  steps.push({
    title: "Cocoa collected",
    detail: deal.collectedOn ? formatDateForIndia(deal.collectedOn) : null,
    state: collected ? "done" : "upcoming",
  });
  return steps;
}
