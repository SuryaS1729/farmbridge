import { desc, inArray } from "drizzle-orm";

import type { createDb } from "../db/client";
import { pickupRescheduleRequests } from "../db/schema";

type Database = ReturnType<typeof createDb>["db"];
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type DbLike = Database | Transaction;

export type PickupRescheduleSummary = {
  id: string;
  currentPickupDate: string;
  requestedPickupDate: string;
  approvedPickupDate: string | null;
  reason: string | null;
  status: "pending" | "approved" | "declined" | "withdrawn" | "cancelled";
  requestedAt: string;
  decidedAt: string | null;
  adminNote: string | null;
};

export function toRescheduleSummary(
  row: typeof pickupRescheduleRequests.$inferSelect | undefined,
): PickupRescheduleSummary | null {
  if (!row) return null;
  return {
    id: row.id,
    currentPickupDate: row.currentPickupDate,
    requestedPickupDate: row.requestedPickupDate,
    approvedPickupDate: row.approvedPickupDate,
    reason: row.reason,
    status: row.status,
    requestedAt: row.requestedAt.toISOString(),
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    adminNote: row.adminNote,
  };
}

/**
 * Returns the latest active/decided reschedule request per deal.
 * Prefers a `pending` request; otherwise returns the most recent `approved` or `declined` decision
 * so both farmer and admin can see the latest outcome without withdrawn/cancelled clutter.
 */
export async function latestRescheduleRequestsByDeal(db: DbLike, dealIds: string[]) {
  const result = new Map<string, typeof pickupRescheduleRequests.$inferSelect>();
  if (dealIds.length === 0) return result;

  const rows = await db
    .select()
    .from(pickupRescheduleRequests)
    .where(inArray(pickupRescheduleRequests.dealId, dealIds))
    .orderBy(desc(pickupRescheduleRequests.requestedAt));

  for (const row of rows) {
    if (row.status === "withdrawn" || row.status === "cancelled") continue;
    const existing = result.get(row.dealId);
    if (!existing || (existing.status !== "pending" && row.status === "pending")) {
      result.set(row.dealId, row);
    }
  }
  return result;
}
