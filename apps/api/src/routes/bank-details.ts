import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { Context } from "hono";
import { z } from "zod";

import {
  farmerBankDetailEvents,
  farmerBankDetails,
  farmerProfile,
  user,
} from "../db/schema";
import {
  BankDetailsKeyError,
  decryptAccountNumber,
  encryptAccountNumber,
  importBankDetailsKey,
} from "../lib/bank-details-crypto";
import { ensureFarmerProfileId } from "../lib/farmer-addresses";
import { withVerifiedActor } from "../lib/with-verified-actor";
import { saveBankDetailsSchema } from "../validation/bank-details";

// All access to farmer bank details lives in this file. Request bodies here
// carry full account numbers, so nothing in this file logs a body or a
// decrypted value.

const routes = new Hono<{ Bindings: CloudflareBindings }>();
type ApiContext = Context<{ Bindings: CloudflareBindings }>;

/** Everything except the full account number. */
const maskedColumns = {
  accountHolderName: farmerBankDetails.accountHolderName,
  accountNumberLast4: farmerBankDetails.accountNumberLast4,
  ifsc: farmerBankDetails.ifsc,
  bankName: farmerBankDetails.bankName,
  branchName: farmerBankDetails.branchName,
  upiId: farmerBankDetails.upiId,
  updatedAt: farmerBankDetails.updatedAt,
};

const userIdSchema = z.string().min(1).max(100);

async function loadKey(c: ApiContext) {
  try {
    return await importBankDetailsKey(c.env.BANK_DETAILS_ENCRYPTION_KEY);
  } catch (error) {
    if (error instanceof BankDetailsKeyError) {
      console.error("Bank details are unavailable:", error.message);
      return null;
    }
    throw error;
  }
}

const keyMissingResponse = (c: ApiContext) =>
  c.json({ error: "Bank details are not available right now." }, 503);

// ---------- Farmer: their own details ----------

routes.get("/api/farmer/bank-details", (c) =>
  withVerifiedActor(c, ["farmer"], async (db, actor) => {
    const [bankDetails] = await db
      .select(maskedColumns)
      .from(farmerBankDetails)
      .innerJoin(farmerProfile, eq(farmerBankDetails.farmerId, farmerProfile.id))
      .where(eq(farmerProfile.authUserId, actor.id))
      .limit(1);

    return c.json({ bankDetails: bankDetails ?? null });
  }),
);

// Saves or replaces the farmer's bank details. The full account number is
// never sent back; the farmer sees only the last four digits afterwards.
routes.post("/api/farmer/bank-details", (c) =>
  withVerifiedActor(c, ["farmer"], async (db, actor) => {
    const parsed = saveBankDetailsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        {
          error: parsed.error.issues[0]?.message ?? "Check the bank details.",
          fields: parsed.error.flatten().fieldErrors,
        },
        400,
      );
    }

    const key = await loadKey(c);
    if (!key) return keyMissingResponse(c);

    const { accountNumber, ...rest } = parsed.data;
    const last4 = accountNumber.slice(-4);

    const bankDetails = await db.transaction(async (tx) => {
      const farmerId = await ensureFarmerProfileId(tx, actor.id);
      const encrypted = await encryptAccountNumber(key, farmerId, accountNumber);

      const [existing] = await tx
        .select({ last4: farmerBankDetails.accountNumberLast4 })
        .from(farmerBankDetails)
        .where(eq(farmerBankDetails.farmerId, farmerId))
        .for("update")
        .limit(1);

      const values = {
        ...rest,
        accountNumberEncrypted: encrypted,
        accountNumberLast4: last4,
      };

      const [saved] = await tx
        .insert(farmerBankDetails)
        .values({ farmerId, ...values })
        .onConflictDoUpdate({
          target: farmerBankDetails.farmerId,
          set: { ...values, updatedAt: new Date() },
        })
        .returning(maskedColumns);

      await tx.insert(farmerBankDetailEvents).values({
        farmerId,
        eventType: existing ? "updated" : "created",
        previousAccountNumberLast4: existing?.last4 ?? null,
        actorType: "farmer",
        actorId: actor.id,
      });

      return saved;
    });

    return c.json({ bankDetails });
  }),
);

// ---------- Admin: view masked, reveal on request ----------

async function findFarmerProfileId(
  db: Parameters<Parameters<typeof withVerifiedActor>[2]>[0],
  userId: string,
) {
  const [row] = await db
    .select({ profileId: farmerProfile.id })
    .from(user)
    .leftJoin(farmerProfile, eq(farmerProfile.authUserId, user.id))
    .where(and(eq(user.id, userId), eq(user.role, "farmer")))
    .limit(1);
  return row;
}

routes.get("/api/admin/farmers/:userId/bank-details", (c) =>
  withVerifiedActor(c, ["admin"], async (db) => {
    const userId = userIdSchema.safeParse(c.req.param("userId"));
    if (!userId.success) return c.json({ error: "Invalid farmer ID." }, 400);

    const farmer = await findFarmerProfileId(db, userId.data);
    if (!farmer) return c.json({ error: "Farmer not found." }, 404);
    if (!farmer.profileId) return c.json({ bankDetails: null, lastChange: null });

    const [[bankDetails], [lastChange]] = await Promise.all([
      db
        .select(maskedColumns)
        .from(farmerBankDetails)
        .where(eq(farmerBankDetails.farmerId, farmer.profileId))
        .limit(1),
      // The most recent time the farmer changed an account they had already
      // saved, so the admin can double-check before paying.
      db
        .select({
          changedAt: farmerBankDetailEvents.createdAt,
          previousAccountNumberLast4: farmerBankDetailEvents.previousAccountNumberLast4,
        })
        .from(farmerBankDetailEvents)
        .where(
          and(
            eq(farmerBankDetailEvents.farmerId, farmer.profileId),
            eq(farmerBankDetailEvents.eventType, "updated"),
          ),
        )
        .orderBy(desc(farmerBankDetailEvents.createdAt))
        .limit(1),
    ]);

    return c.json({ bankDetails: bankDetails ?? null, lastChange: lastChange ?? null });
  }),
);

// Returns the full account number for making a payment. Every call is
// recorded. POST (not GET) so it is never cached or prefetched.
routes.post("/api/admin/farmers/:userId/bank-details/reveal", (c) =>
  withVerifiedActor(c, ["admin"], async (db, actor) => {
    const userId = userIdSchema.safeParse(c.req.param("userId"));
    if (!userId.success) return c.json({ error: "Invalid farmer ID." }, 400);

    const farmer = await findFarmerProfileId(db, userId.data);
    if (!farmer) return c.json({ error: "Farmer not found." }, 404);
    if (!farmer.profileId) {
      return c.json({ error: "This farmer has not added bank details." }, 404);
    }

    const [row] = await db
      .select({ encrypted: farmerBankDetails.accountNumberEncrypted })
      .from(farmerBankDetails)
      .where(eq(farmerBankDetails.farmerId, farmer.profileId))
      .limit(1);
    if (!row) return c.json({ error: "This farmer has not added bank details." }, 404);

    const key = await loadKey(c);
    if (!key) return keyMissingResponse(c);

    const accountNumber = await decryptAccountNumber(key, farmer.profileId, row.encrypted);

    await db.insert(farmerBankDetailEvents).values({
      farmerId: farmer.profileId,
      eventType: "revealed",
      actorType: "admin",
      actorId: actor.id,
    });

    c.header("Cache-Control", "no-store");
    return c.json({ accountNumber });
  }),
);

export default routes;
