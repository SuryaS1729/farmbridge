import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import type { createDb } from "../db/client";
import { dealPayments } from "../db/schema";

type Database = ReturnType<typeof createDb>["db"];
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Paise (hundredths of a rupee) from a decimal string with up to two decimals. */
export function toPaise(value: string | null | undefined): bigint {
  if (!value) return 0n;
  const trimmed = value.trim();
  if (!trimmed) return 0n;
  const negative = trimmed.startsWith("-");
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [whole, fraction = ""] = unsigned.split(".");
  const paise = BigInt(whole || "0") * 100n + BigInt(fraction.slice(0, 2).padEnd(2, "0"));
  return negative ? -paise : paise;
}

/** Paise back to a rupee string with two decimals, e.g. 12345n → "123.45". */
export function fromPaise(paise: bigint): string {
  const sign = paise < 0n ? "-" : "";
  const abs = paise < 0n ? -paise : paise;
  return `${sign}${abs / 100n}.${(abs % 100n).toString().padStart(2, "0")}`;
}

/**
 * What the buying team owes for a deal: accepted kg × agreed price per kg, rounded
 * half up to the paisa. Weights have three decimals and prices two, so this is exact
 * integer arithmetic until the final rounding.
 */
export function payablePaise(acceptedWeightKg: string, pricePerKg: string): bigint {
  const [whole, fraction = ""] = acceptedWeightKg.split(".");
  const milliKilograms = BigInt(whole) * 1_000n + BigInt(fraction.slice(0, 3).padEnd(3, "0"));
  return (milliKilograms * toPaise(pricePerKg) + 500n) / 1_000n;
}

export type PaymentStatus = "not_inspected" | "unpaid" | "part_paid" | "paid";

/** Owed, paid and still to pay for a deal, as rupee strings. Owed is null until inspection. */
export function paymentSummary(
  deal: { acceptedWeightKg: string | null; offeredPricePerKg: string },
  paidAmount: string | null | undefined,
) {
  const paid = toPaise(paidAmount);
  if (!deal.acceptedWeightKg) {
    return {
      payableAmount: null,
      paidAmount: fromPaise(paid),
      outstandingAmount: null,
      paymentStatus: "not_inspected" as PaymentStatus,
    };
  }
  const payable = payablePaise(deal.acceptedWeightKg, deal.offeredPricePerKg);
  const status: PaymentStatus = paid === 0n ? "unpaid" : paid >= payable ? "paid" : "part_paid";
  return {
    payableAmount: fromPaise(payable),
    paidAmount: fromPaise(paid),
    outstandingAmount: fromPaise(payable > paid ? payable - paid : 0n),
    paymentStatus: status,
  };
}

/** Sum of a deal's payments that haven't been voided, in paise. */
export async function activePaidPaise(tx: Transaction, dealId: string): Promise<bigint> {
  const [row] = await tx
    .select({ total: sql<string | null>`sum(${dealPayments.amount})` })
    .from(dealPayments)
    .where(and(eq(dealPayments.dealId, dealId), isNull(dealPayments.voidedAt)));
  return toPaise(row?.total);
}

/** Paid totals (voided payments left out) for several deals at once, keyed by deal ID. */
export async function paidTotalsByDeal(db: Database | Transaction, dealIds: string[]) {
  if (dealIds.length === 0) return new Map<string, string>();
  const rows = await db
    .select({
      dealId: dealPayments.dealId,
      total: sql<string>`sum(${dealPayments.amount})`,
    })
    .from(dealPayments)
    .where(and(inArray(dealPayments.dealId, dealIds), isNull(dealPayments.voidedAt)))
    .groupBy(dealPayments.dealId);
  return new Map(rows.map((row) => [row.dealId, row.total]));
}
