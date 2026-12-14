import {
  dealStage,
  formatDateForIndia,
  formatQuantity,
  formatRupeeAmount,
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

/** True once some of the collected cocoa was turned down at inspection. */
export function partlyAccepted(deal: FarmerDeal) {
  return (
    deal.acceptedWeightKg !== null &&
    deal.collectedWeightKg !== null &&
    Number(deal.acceptedWeightKg) < Number(deal.collectedWeightKg)
  );
}

/**
 * What the cocoa is worth at the agreed price. Once inspected it is the exact amount owed
 * (accepted weight × price); before that it is an estimate from the scale weight, or from the
 * quoted quantity before collection. Null for a cancelled deal.
 */
export function dealTotal(deal: FarmerDeal): { label: string; value: string } | null {
  if (deal.dealStatus === "cancelled") return null;
  if (deal.payableAmount) return { label: "Total price", value: formatRupeeAmount(deal.payableAmount) };
  const weighed = deal.collectedOn !== null && deal.collectedWeightKg !== null;
  const total = Number(deal.dealOfferedPricePerKg) * Number(weighed ? deal.collectedWeightKg : deal.dealQuantityKg);
  if (!Number.isFinite(total) || total <= 0) return null;
  return { label: "Estimated total", value: formatRupees(total) };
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
      if (deal.dispatch) {
        return {
          label: "DRIVER ASSIGNED",
          headline: `${deal.dispatch.driverName} is assigned for pickup`,
          message: "You can call the driver below if needed.",
          highlighted: true,
        };
      }
      return {
        label: "ACCEPTED",
        headline: "Waiting for a pickup date",
        message: "The buying team accepted your quote. They will set a pickup date soon.",
        highlighted: false,
      };
    case "pickup_scheduled": {
      const date = deal.pickupScheduledOn!;
      const today = todayInIndia();
      const driver = deal.dispatch;
      // ISO dates compare correctly as strings.
      if (date < today) {
        return {
          label: "PICKUP DUE",
          headline: driver
            ? `Pickup with ${driver.driverName} was due on ${formatDateForIndia(date)}`
            : `Pickup was due on ${formatDateForIndia(date)}`,
          message: driver
            ? "The collection has not been recorded yet. You can call the driver below for an update."
            : "The collection has not been recorded yet. If the driver has not come, keep your cocoa ready.",
          highlighted: true,
        };
      }
      if (driver) {
        return {
          label: "DRIVER ASSIGNED",
          headline:
            date === today
              ? `${driver.driverName} is coming today`
              : `Pickup on ${formatDateForIndia(date)}`,
          message: "You can call the driver below if needed.",
          highlighted: true,
        };
      }
      return {
        label: "PICKUP SCHEDULED",
        headline: date === today ? "Driver comes today" : `Pickup on ${formatDateForIndia(date)}`,
        message: "",
        highlighted: true,
      };
    }
    case "collected":
      switch (deal.paymentStatus) {
        case "not_inspected": {
          const collectedDate = deal.collectedOn ? formatDateForIndia(deal.collectedOn) : "recently";
          return {
            label: "COLLECTED",
            headline: "Your cocoa was collected",
            message: `${
              deal.collectedWeightQuintals && deal.collectedWeightKg
                ? `The driver collected ${formatQuantity(deal.collectedWeightQuintals, deal.collectedWeightKg)} on ${collectedDate}.`
                : `The driver collected it on ${collectedDate}.`
            } The buying team will check it, then pay you.`,
            highlighted: true,
          };
        }
        case "unpaid":
          return {
            label: "PAYMENT DUE",
            headline: "Payment on the way",
            message: deal.payableAmount
              ? `${formatRupeeAmount(deal.payableAmount)} will be sent to your bank account.`
              : "Payment will be sent to your bank account.",
            highlighted: true,
          };
        case "part_paid":
          return {
            label: "PART PAID",
            headline: deal.outstandingAmount
              ? `${formatRupeeAmount(deal.paidAmount)} paid, ${formatRupeeAmount(deal.outstandingAmount)} to go`
              : `${formatRupeeAmount(deal.paidAmount)} paid`,
            message: "The rest will be sent to your bank account.",
            highlighted: true,
          };
        case "paid":
          return {
            label: "PAID",
            headline: "Fully paid",
            message: `You received ${formatRupeeAmount(deal.paidAmount)} for this cocoa.`,
            highlighted: false,
          };
      }
  }
}

/** "UPI" or "Bank transfer", for a payment line. */
export function paymentMethodLabel(method: FarmerDeal["payments"][number]["method"]) {
  return method === "upi" ? "UPI" : "Bank transfer";
}

export type DealStep = {
  title: string;
  detail: string | null;
  state: "done" | "current" | "upcoming";
};

/** The deal's steps in order, ending with payment. */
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
    const driver = !collected ? deal.dispatch : null;
    const detailParts: string[] = [];
    if (driver) {
      detailParts.push(driver.driverName);
      if (driver.vehicleNumber) detailParts.push(driver.vehicleNumber);
    }
    if (deal.pickupScheduledOn) {
      detailParts.push(formatDateForIndia(deal.pickupScheduledOn));
    }
    steps.push({
      title: driver
        ? "Driver assigned"
        : deal.pickupScheduledOn
          ? "Pickup scheduled"
          : "Pickup date",
      detail:
        detailParts.length > 0
          ? detailParts.join(" · ")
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
  const lastPayment = deal.payments[0];
  steps.push({
    title: deal.paymentStatus === "paid" ? "Paid" : "Payment",
    detail:
      deal.paymentStatus === "paid"
        ? `${formatRupeeAmount(deal.paidAmount)}${lastPayment ? ` · ${formatDateForIndia(lastPayment.paidOn)}` : ""}`
        : deal.paymentStatus === "part_paid"
          ? deal.payableAmount
            ? `${formatRupeeAmount(deal.paidAmount)} of ${formatRupeeAmount(deal.payableAmount)} paid`
            : `${formatRupeeAmount(deal.paidAmount)} paid`
          : deal.paymentStatus === "unpaid"
            ? deal.payableAmount
              ? `${formatRupeeAmount(deal.payableAmount)} on the way`
              : "Payment on the way"
            : collected
              ? "After the buying team checks your cocoa"
              : null,
    state: deal.paymentStatus === "paid" ? "done" : collected ? "current" : "upcoming",
  });
  return steps;
}
