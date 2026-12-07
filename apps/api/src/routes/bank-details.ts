import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { and, asc, desc, eq } from "drizzle-orm";

import { farmerBankDetailEvents, farmerBankDetails, farmerProfile, user } from "../db/schema";
import { decryptAccountNumber, encryptAccountNumber } from "../lib/bank-details-crypto";
import {
  activeBankAccount,
  bankAccountInUse,
  createFarmerBankAccount,
  fillMissingBranchNames,
  loadBankDetailsKey,
  maskedBankColumns,
  promoteNewestBankAccount,
  withBranchNames,
} from "../lib/farmer-bank-details";
import { ensureFarmerProfileId } from "../lib/farmer-addresses";
import { rateLimit } from "../lib/rate-limit";
import { type ApiContext, withVerifiedActor } from "../lib/with-verified-actor";
import {
  errorResponse,
  jsonBody,
  jsonResponse,
  timestamp,
  validationHook,
  verifiedActorErrors,
} from "../openapi/common";
import {
  createBankDetailsSchema,
  MAX_BANK_ACCOUNTS_PER_FARMER,
  saveBankDetailsSchema,
} from "../validation/bank-details";

// All access to farmer bank details lives in this file. Request bodies here
// carry full account numbers, so nothing in this file logs a body or a
// decrypted value.

const routes = new OpenAPIHono<{ Bindings: CloudflareBindings }>();

const keyMissingResponse = (c: ApiContext) =>
  c.json({ error: "Bank details are not available right now." }, 503);

// ---------- Farmer: their own accounts ----------

export const maskedBankAccountSchema = z
  .object({
    id: z.uuid(),
    label: z.string(),
    isDefault: z.boolean(),
    accountHolderName: z.string(),
    accountNumberLast4: z.string().length(4),
    ifsc: z.string().length(11),
    bankName: z.string().nullable(),
    branchName: z.string().nullable(),
    upiId: z.string().nullable(),
    updatedAt: timestamp,
  })
  .openapi("MaskedBankAccount", {
    description: "A saved bank account without the full account number, which is never sent back.",
  });

const bankAccountIdParams = z.object({
  bankDetailId: z
    .uuid({ error: "Invalid bank account ID." })
    .openapi({ param: { name: "bankDetailId", in: "path" } }),
});

const accountNotFound = errorResponse("Bank account not found.");

const listBankAccountsRoute = createRoute({
  method: "get",
  path: "/api/farmer/bank-details",
  tags: ["Farmer"],
  summary: "The farmer's saved bank accounts, masked",
  description: "Default first, then oldest first. Removed accounts are left out.",
  responses: {
    200: jsonResponse("Saved accounts.", z.object({ accounts: z.array(maskedBankAccountSchema) })),
    ...verifiedActorErrors,
  },
});

routes.openapi(listBankAccountsRoute, (c) =>
  withVerifiedActor(c, ["farmer"], async (db, actor) => {
    const accounts = await db
      .select(maskedBankColumns)
      .from(farmerBankDetails)
      .innerJoin(farmerProfile, eq(farmerBankDetails.farmerId, farmerProfile.id))
      .where(and(eq(farmerProfile.authUserId, actor.id), activeBankAccount))
      .orderBy(desc(farmerBankDetails.isDefault), asc(farmerBankDetails.createdAt));
    return c.json({ accounts: await fillMissingBranchNames(db, accounts) }, 200);
  }),
);

const createBankAccountRoute = createRoute({
  method: "post",
  path: "/api/farmer/bank-details",
  tags: ["Farmer"],
  summary: "Save a new bank account",
  description: `The account number is stored encrypted; spaces and dashes in it are removed. The first account becomes the default. Up to ${MAX_BANK_ACCOUNTS_PER_FARMER} accounts.`,
  request: { body: jsonBody(createBankDetailsSchema) },
  responses: {
    201: jsonResponse("The saved account, masked.", z.object({ account: maskedBankAccountSchema })),
    400: errorResponse("Invalid bank details."),
    409: errorResponse("The farmer already has the maximum number of accounts."),
    503: errorResponse("Bank details are not available right now."),
    ...verifiedActorErrors,
  },
});

routes.openapi(
  createBankAccountRoute,
  (c) =>
    withVerifiedActor(c, ["farmer"], async (db, actor) => {
      const key = await loadBankDetailsKey(c);
      if (!key) return keyMissingResponse(c);
      const input = await withBranchNames(c.req.valid("json"));

      const account = await db.transaction(async (tx) => {
        const farmerId = await ensureFarmerProfileId(tx, actor.id);
        return createFarmerBankAccount(tx, key, farmerId, actor.id, input);
      });
      if (!account) {
        return c.json(
          { error: `You can save up to ${MAX_BANK_ACCOUNTS_PER_FARMER} bank accounts. Remove one first.` },
          409,
        );
      }
      return c.json({ account }, 201);
    }),
  validationHook(),
);

// Replaces a saved account's details. The farmer types the full number again,
// because the phone never receives it.
const updateBankAccountRoute = createRoute({
  method: "patch",
  path: "/api/farmer/bank-details/{bankDetailId}",
  tags: ["Farmer"],
  summary: "Replace a saved bank account's details",
  request: { params: bankAccountIdParams, body: jsonBody(saveBankDetailsSchema) },
  responses: {
    200: jsonResponse("The updated account, masked.", z.object({ account: maskedBankAccountSchema })),
    400: errorResponse("Invalid bank details."),
    404: accountNotFound,
    503: errorResponse("Bank details are not available right now."),
    ...verifiedActorErrors,
  },
});

routes.openapi(
  updateBankAccountRoute,
  (c) =>
    withVerifiedActor(c, ["farmer"], async (db, actor) => {
      const key = await loadBankDetailsKey(c);
      if (!key) return keyMissingResponse(c);
      const { bankDetailId } = c.req.valid("param");
      const { accountNumber, ...rest } = await withBranchNames(c.req.valid("json"));

      const account = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select({
            id: farmerBankDetails.id,
            farmerId: farmerBankDetails.farmerId,
            last4: farmerBankDetails.accountNumberLast4,
          })
          .from(farmerBankDetails)
          .innerJoin(farmerProfile, eq(farmerBankDetails.farmerId, farmerProfile.id))
          .where(and(
            eq(farmerBankDetails.id, bankDetailId),
            eq(farmerProfile.authUserId, actor.id),
            activeBankAccount,
          ))
          .for("update", { of: farmerBankDetails });
        if (!existing) return null;

        const [saved] = await tx
          .update(farmerBankDetails)
          .set({
            ...rest,
            accountNumberEncrypted: await encryptAccountNumber(key, existing.farmerId, accountNumber),
            accountNumberLast4: accountNumber.slice(-4),
            updatedAt: new Date(),
          })
          .where(eq(farmerBankDetails.id, existing.id))
          .returning(maskedBankColumns);

        // The admin is warned about recent changes before paying into this account.
        await tx.insert(farmerBankDetailEvents).values({
          farmerId: existing.farmerId,
          bankDetailId: existing.id,
          eventType: "updated",
          previousAccountNumberLast4: existing.last4,
          actorType: "farmer",
          actorId: actor.id,
        });
        return saved;
      });

      if (!account) return c.json({ error: "Bank account not found." }, 404);
      return c.json({ account }, 200);
    }),
  validationHook(),
);

const setDefaultBankAccountRoute = createRoute({
  method: "post",
  path: "/api/farmer/bank-details/{bankDetailId}/default",
  tags: ["Farmer"],
  summary: "Make a saved bank account the default",
  description: "The default is chosen first on a new quote.",
  request: { params: bankAccountIdParams },
  responses: {
    200: jsonResponse("The account is now the default.", z.object({ id: z.uuid(), isDefault: z.boolean() })),
    400: errorResponse("Invalid bank account ID."),
    404: accountNotFound,
    ...verifiedActorErrors,
  },
});

routes.openapi(
  setDefaultBankAccountRoute,
  (c) =>
    withVerifiedActor(c, ["farmer"], async (db, actor) => {
      const { bankDetailId } = c.req.valid("param");
      const found = await db.transaction(async (tx) => {
        const [target] = await tx
          .select({ id: farmerBankDetails.id, farmerId: farmerBankDetails.farmerId })
          .from(farmerBankDetails)
          .innerJoin(farmerProfile, eq(farmerBankDetails.farmerId, farmerProfile.id))
          .where(and(
            eq(farmerBankDetails.id, bankDetailId),
            eq(farmerProfile.authUserId, actor.id),
            activeBankAccount,
          ))
          .for("update", { of: farmerBankDetails });
        if (!target) return false;
        await tx
          .update(farmerBankDetails)
          .set({ isDefault: false })
          .where(and(eq(farmerBankDetails.farmerId, target.farmerId), eq(farmerBankDetails.isDefault, true)));
        await tx.update(farmerBankDetails).set({ isDefault: true }).where(eq(farmerBankDetails.id, target.id));
        return true;
      });
      if (!found) return c.json({ error: "Bank account not found." }, 404);
      return c.json({ id: bankDetailId, isDefault: true }, 200);
    }),
  validationHook(),
);

// Removing hides the account from the farmer and from new quotes. The row stays,
// so deals already paid into it keep a record of where the money went.
const removeBankAccountRoute = createRoute({
  method: "delete",
  path: "/api/farmer/bank-details/{bankDetailId}",
  tags: ["Farmer"],
  summary: "Remove a saved bank account",
  description:
    "Refused while an open quote or an open deal is set to be paid into it. Removing the default makes the newest remaining account the default.",
  request: { params: bankAccountIdParams },
  responses: {
    200: jsonResponse("The account was removed.", z.object({ id: z.uuid(), removed: z.boolean() })),
    400: errorResponse("Invalid bank account ID."),
    404: accountNotFound,
    409: errorResponse("An open quote or deal is set to be paid into this account."),
    ...verifiedActorErrors,
  },
});

routes.openapi(
  removeBankAccountRoute,
  (c) =>
    withVerifiedActor(c, ["farmer"], async (db, actor) => {
      const { bankDetailId } = c.req.valid("param");
      const result = await db.transaction(async (tx) => {
        const [target] = await tx
          .select({
            id: farmerBankDetails.id,
            farmerId: farmerBankDetails.farmerId,
            isDefault: farmerBankDetails.isDefault,
          })
          .from(farmerBankDetails)
          .innerJoin(farmerProfile, eq(farmerBankDetails.farmerId, farmerProfile.id))
          .where(and(
            eq(farmerBankDetails.id, bankDetailId),
            eq(farmerProfile.authUserId, actor.id),
            activeBankAccount,
          ))
          .for("update", { of: farmerBankDetails });
        if (!target) return "missing" as const;
        if (await bankAccountInUse(tx, target.id)) return "in_use" as const;

        await tx
          .update(farmerBankDetails)
          .set({ removedAt: new Date(), isDefault: false })
          .where(eq(farmerBankDetails.id, target.id));
        await tx.insert(farmerBankDetailEvents).values({
          farmerId: target.farmerId,
          bankDetailId: target.id,
          eventType: "removed",
          actorType: "farmer",
          actorId: actor.id,
        });
        if (target.isDefault) await promoteNewestBankAccount(tx, target.farmerId);
        return "removed" as const;
      });

      if (result === "missing") return c.json({ error: "Bank account not found." }, 404);
      if (result === "in_use") {
        return c.json(
          { error: "A quote or deal is set to be paid into this account. Switch it to another account first." },
          409,
        );
      }
      return c.json({ id: bankDetailId, removed: true }, 200);
    }),
  validationHook(),
);

// Shows the farmer the full number of one of their own accounts, so they can check
// it. Every call is recorded, like the admin's. POST so it is never cached or prefetched.
const revealBankAccountRoute = createRoute({
  method: "post",
  path: "/api/farmer/bank-details/{bankDetailId}/reveal",
  tags: ["Farmer"],
  summary: "Show the full number of a saved bank account",
  description: "Only for the farmer's own active accounts. Each reveal is recorded.",
  request: { params: bankAccountIdParams },
  responses: {
    200: jsonResponse("The full account number.", z.object({ accountNumber: z.string() })),
    400: errorResponse("Invalid bank account ID."),
    404: accountNotFound,
    503: errorResponse("Bank details are not available right now."),
    ...verifiedActorErrors,
  },
});

routes.use(
  "/api/farmer/bank-details/:bankDetailId/reveal",
  rateLimit({ keyPrefix: "farmer-bank-reveal", maxRequests: 15, windowMs: 60_000 }),
);

routes.openapi(
  revealBankAccountRoute,
  (c) =>
    withVerifiedActor(c, ["farmer"], async (db, actor) => {
      const { bankDetailId } = c.req.valid("param");
      const [row] = await db
        .select({
          farmerId: farmerBankDetails.farmerId,
          encrypted: farmerBankDetails.accountNumberEncrypted,
        })
        .from(farmerBankDetails)
        .innerJoin(farmerProfile, eq(farmerBankDetails.farmerId, farmerProfile.id))
        .where(and(
          eq(farmerBankDetails.id, bankDetailId),
          eq(farmerProfile.authUserId, actor.id),
          activeBankAccount,
        ))
        .limit(1);
      if (!row) return c.json({ error: "Bank account not found." }, 404);

      const key = await loadBankDetailsKey(c);
      if (!key) return keyMissingResponse(c);
      const accountNumber = await decryptAccountNumber(key, row.farmerId, row.encrypted);

      await db.insert(farmerBankDetailEvents).values({
        farmerId: row.farmerId,
        bankDetailId,
        eventType: "revealed",
        actorType: "farmer",
        actorId: actor.id,
      });

      c.header("Cache-Control", "no-store");
      return c.json({ accountNumber }, 200);
    }),
  validationHook(),
);

// ---------- Admin: view masked, reveal on request ----------

const userIdSchema = z.string().min(1).max(100);
const bankDetailIdSchema = z.string().uuid();

type Db = Parameters<Parameters<typeof withVerifiedActor>[2]>[0];

/** The last time the farmer replaced details of one account, so the admin can double-check before paying. */
async function lastAccountChange(db: Db, bankDetailId: string) {
  const [change] = await db
    .select({
      changedAt: farmerBankDetailEvents.createdAt,
      previousAccountNumberLast4: farmerBankDetailEvents.previousAccountNumberLast4,
    })
    .from(farmerBankDetailEvents)
    .where(and(
      eq(farmerBankDetailEvents.bankDetailId, bankDetailId),
      eq(farmerBankDetailEvents.eventType, "updated"),
    ))
    .orderBy(desc(farmerBankDetailEvents.createdAt))
    .limit(1);
  return change ?? null;
}

// Every account a farmer has saved and not removed, for the farmer page.
routes.get("/api/admin/farmers/:userId/bank-details", (c) =>
  withVerifiedActor(c, ["admin"], async (db) => {
    const userId = userIdSchema.safeParse(c.req.param("userId"));
    if (!userId.success) return c.json({ error: "Invalid farmer ID." }, 400);

    const [farmer] = await db
      .select({ profileId: farmerProfile.id })
      .from(user)
      .leftJoin(farmerProfile, eq(farmerProfile.authUserId, user.id))
      .where(and(eq(user.id, userId.data), eq(user.role, "farmer")))
      .limit(1);
    if (!farmer) return c.json({ error: "Farmer not found." }, 404);
    if (!farmer.profileId) return c.json({ accounts: [] });

    const accounts = await db
      .select(maskedBankColumns)
      .from(farmerBankDetails)
      .where(and(eq(farmerBankDetails.farmerId, farmer.profileId), activeBankAccount))
      .orderBy(desc(farmerBankDetails.isDefault), asc(farmerBankDetails.createdAt));
    return c.json({ accounts: await fillMissingBranchNames(db, accounts) });
  }),
);

// One account, masked, with its last change: what the Pay farmer dialog shows.
// Removed accounts are still returned, because a deal may point at one.
routes.get("/api/admin/bank-details/:bankDetailId", (c) =>
  withVerifiedActor(c, ["admin"], async (db) => {
    const bankDetailId = bankDetailIdSchema.safeParse(c.req.param("bankDetailId"));
    if (!bankDetailId.success) return c.json({ error: "Invalid bank account ID." }, 400);

    const [found] = await db
      .select({ ...maskedBankColumns, removedAt: farmerBankDetails.removedAt })
      .from(farmerBankDetails)
      .where(eq(farmerBankDetails.id, bankDetailId.data))
      .limit(1);
    if (!found) return c.json({ error: "Bank account not found." }, 404);
    const [bankDetails] = await fillMissingBranchNames(db, [found]);

    return c.json({ bankDetails, lastChange: await lastAccountChange(db, bankDetails.id) });
  }),
);

// Returns one account's full number for making a payment. Every call is
// recorded. POST (not GET) so it is never cached or prefetched.
routes.post(
  "/api/admin/bank-details/:bankDetailId/reveal",
  rateLimit({ keyPrefix: "admin-bank-reveal", maxRequests: 20, windowMs: 60_000 }),
  (c) =>
  withVerifiedActor(c, ["admin"], async (db, actor) => {
    const bankDetailId = bankDetailIdSchema.safeParse(c.req.param("bankDetailId"));
    if (!bankDetailId.success) return c.json({ error: "Invalid bank account ID." }, 400);

    const [row] = await db
      .select({
        farmerId: farmerBankDetails.farmerId,
        encrypted: farmerBankDetails.accountNumberEncrypted,
      })
      .from(farmerBankDetails)
      .where(eq(farmerBankDetails.id, bankDetailId.data))
      .limit(1);
    if (!row) return c.json({ error: "Bank account not found." }, 404);

    const key = await loadBankDetailsKey(c);
    if (!key) return keyMissingResponse(c);
    const accountNumber = await decryptAccountNumber(key, row.farmerId, row.encrypted);

    await db.insert(farmerBankDetailEvents).values({
      farmerId: row.farmerId,
      bankDetailId: bankDetailId.data,
      eventType: "revealed",
      actorType: "admin",
      actorId: actor.id,
    });

    c.header("Cache-Control", "no-store");
    return c.json({ accountNumber });
  }),
);

export default routes;
