import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { and, desc, eq, inArray, isNull, lte, sql } from "drizzle-orm";

import type { createDb } from "../db/client";
import {
  commodities,
  dailyPrices,
  dealPayments,
  deals,
  farmerAddresses,
  farmerBankDetails,
  farmerProfile,
  offerEvents,
  offers,
  pickupRescheduleRequests,
} from "../db/schema";
import { activePaidPaise, paidTotalsByDeal, paymentSummary } from "../lib/deal-payments";
import { activeDispatchesByDeal, toFarmerDispatchSummary } from "../lib/driver-dispatch";
import { latestRescheduleRequestsByDeal, toRescheduleSummary } from "../lib/pickup-reschedule";
import {
  type BankDetailsKey,
  createFarmerBankAccount,
  withBranchNames,
  findActiveBankAccount,
  loadBankDetailsKey,
} from "../lib/farmer-bank-details";
import { MAX_BANK_ACCOUNTS_PER_FARMER } from "../validation/bank-details";
import { createFarmerAddress, ensureFarmerProfileId } from "../lib/farmer-addresses";
import {
  MAX_ADDRESSES_PER_FARMER,
  optionalLatitudeSchema,
  optionalLongitudeSchema,
  optionalMapsUrlSchema,
} from "../validation/farmer-address";
import { getBusinessDate } from "../lib/business-date";
import { type ApiContext, withVerifiedActor } from "../lib/with-verified-actor";
import {
  decimalString,
  errorResponse,
  errorSchema,
  isoDate,
  jsonBody,
  jsonResponse,
  orNull,
  timestamp,
  validationHook,
  verifiedActorErrors,
} from "../openapi/common";
import {
  decimalToTenThousandths,
  quantityToKilograms,
  submitOfferSchema,
} from "../validation/quotes";

const routes = new OpenAPIHono<{ Bindings: CloudflareBindings }>();

type Database = ReturnType<typeof createDb>["db"];
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type OfferInput = z.infer<typeof submitOfferSchema>;

function endOfBusinessDay(businessDate: string) {
  const start = new Date(`${businessDate}T00:00:00+05:30`);
  return new Date(start.getTime() + 24 * 60 * 60 * 1000);
}

function postgresCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  return typeof error.code === "string" ? error.code : undefined;
}

function kilogramsToQuintals(value: string) {
  const [whole, fraction = ""] = value.split(".");
  const milliKilograms = BigInt(whole) * 1_000n + BigInt(fraction.padEnd(3, "0"));
  const wholeQuintals = milliKilograms / 100_000n;
  const fractionQuintals = (milliKilograms % 100_000n)
    .toString()
    .padStart(5, "0")
    .replace(/0+$/, "");
  return fractionQuintals ? `${wholeQuintals}.${fractionQuintals}` : wholeQuintals.toString();
}

// ---------- Schemas ----------

const offerStatusSchema = z
  .enum(["pending", "invalid_needs_revision", "accepted", "rejected", "withdrawn", "expired"])
  .openapi("OfferStatus");

const dealStatusSchema = z.enum(["open", "completed", "cancelled"]).openapi("DealStatus");

/** A quote as stored, sent back after submitting or revising it. */
const offerSchema = z
  .object({
    id: z.uuid(),
    farmerId: z.uuid(),
    dailyPriceId: z.uuid(),
    offeredPricePerKg: decimalString,
    quantityKg: decimalString,
    moisturePercent: decimalString,
    beanCountPer100g: decimalString,
    readyOn: isoDate,
    pickupLocation: z.string().nullable(),
    pickupLatitude: decimalString.nullable(),
    pickupLongitude: decimalString.nullable(),
    pickupMapsUrl: z.string().nullable(),
    bankDetailId: z.uuid().nullable().openapi({ description: "The account the farmer chose to be paid into." }),
    status: offerStatusSchema,
    rejectionReason: z.string().nullable(),
    submittedAt: timestamp,
    expiresAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .openapi("Offer");

const paymentStatusSchema = z
  .enum(["not_inspected", "unpaid", "part_paid", "paid"])
  .openapi("PaymentStatus", {
    description: "not_inspected until the buying team records the accepted weight; then unpaid, part_paid or paid.",
  });

/** A payment the buying team sent the farmer. Voided payments are left out. */
const farmerPaymentSchema = z
  .object({
    id: z.uuid(),
    amount: decimalString,
    paidOn: isoDate,
    method: z.enum(["upi", "bank_transfer"]).openapi("PaymentMethod"),
    reference: z.string().nullable().openapi({ description: "UTR or UPI transaction ID." }),
  })
  .openapi("FarmerPayment");

/** Enough of an account to recognise it: never the full number. */
const bankAccountSummarySchema = z
  .object({
    id: z.uuid(),
    label: z.string(),
    accountNumberLast4: z.string().length(4),
    upiId: z.string().nullable(),
    removed: z.boolean().openapi({ description: "The farmer has since removed it from their saved accounts." }),
  })
  .openapi("BankAccountSummary");

const farmerDispatchSchema = z
  .object({
    driverName: z.string(),
    driverPhoneNumber: z.string(),
    vehicleNumber: z.string().nullable(),
    dispatchedAt: timestamp,
    handoffOtp: z
      .string()
      .nullable()
      .openapi({ description: "4-digit pickup code the farmer shares with the driver after weighing." }),
    handoffVerified: z.boolean().openapi({
      description: "True once the driver verified the pickup code on their pickup slip.",
    }),
  })
  .openapi("FarmerDispatch", {
    description: "The driver currently assigned by the buying team to collect this deal.",
  });

const pickupRescheduleRequestSchema = z
  .object({
    id: z.uuid(),
    currentPickupDate: isoDate,
    requestedPickupDate: isoDate,
    approvedPickupDate: isoDate.nullable(),
    reason: z.string().nullable(),
    status: z.enum(["pending", "approved", "declined", "withdrawn", "cancelled"]),
    requestedAt: timestamp,
    decidedAt: timestamp.nullable(),
    adminNote: z.string().nullable(),
  })
  .openapi("PickupRescheduleRequest");

/** A quote in the farmer's list, with its deal's details once accepted. */
const farmerOfferSchema = z
  .object({
    id: z.uuid(),
    offeredPricePerKg: decimalString,
    quantityKg: decimalString,
    quantityQuintals: decimalString,
    moisturePercent: decimalString,
    beanCountPer100g: decimalString,
    readyOn: isoDate,
    offerPickupLocation: z.string().nullable(),
    status: offerStatusSchema,
    rejectionReason: z.string().nullable(),
    submittedAt: timestamp,
    expiresAt: timestamp,
    dealId: z.uuid().nullable(),
    dealStatus: orNull(dealStatusSchema),
    acceptedAt: timestamp.nullable(),
    dealOfferedPricePerKg: decimalString.nullable(),
    dealQuantityKg: decimalString.nullable(),
    dealQuantityQuintals: decimalString.nullable(),
    dealMoisturePercent: decimalString.nullable(),
    dealBeanCountPer100g: decimalString.nullable(),
    dealReadyOn: isoDate.nullable(),
    pickupLocation: z.string().nullable().openapi({ description: "The deal's pickup location." }),
    pickupLatitude: decimalString.nullable(),
    pickupLongitude: decimalString.nullable(),
    pickupMapsUrl: z.string().nullable(),
    pickupScheduledOn: isoDate.nullable(),
    dispatch: orNull(farmerDispatchSchema),
    rescheduleRequest: orNull(pickupRescheduleRequestSchema),
    collectedOn: isoDate.nullable(),
    collectedWeightKg: decimalString.nullable(),
    collectedWeightQuintals: decimalString.nullable(),
    acceptedWeightKg: decimalString.nullable().openapi({ description: "How much of the collected cocoa was accepted at inspection." }),
    acceptedWeightQuintals: decimalString.nullable(),
    inspectionNotes: z.string().nullable().openapi({
      description: "The buying team's notes, only when part of the collected cocoa was not accepted.",
    }),
    payableAmount: decimalString.nullable().openapi({ description: "Rupees owed: accepted kg × agreed price. Null until inspection." }),
    paidAmount: decimalString,
    outstandingAmount: decimalString.nullable(),
    paymentStatus: paymentStatusSchema,
    payments: z.array(farmerPaymentSchema).openapi({ description: "Newest first." }),
    bankAccount: orNull(bankAccountSummarySchema).openapi({
      description: "Where the money goes: the deal's account once accepted, otherwise the quote's.",
    }),
  })
  .openapi("FarmerOffer");

const belowBasePriceSchema = errorSchema
  .extend({ basePricePerKg: decimalString })
  .openapi("BelowBasePriceError");

/** The replies the shared quote checks can send. */
const quoteProblemResponses = {
  400: errorResponse("Invalid quote details, no single pickup address, or a ready date in the past."),
  409: errorResponse(
    "No price published today, an active quote already exists, the saved address or bank account is gone, or a saved-items limit is reached.",
  ),
  422: jsonResponse("The offer price is below today's base price.", belowBasePriceSchema),
  503: errorResponse("A new bank account was sent but bank details can't be saved right now."),
};

// ---------- My quotes ----------

const listMyOffersRoute = createRoute({
  method: "get",
  path: "/api/offers/mine",
  tags: ["Offers"],
  summary: "The farmer's quotes and deals, newest first",
  description: "Marks open quotes past their expiry as expired first. At most 100.",
  responses: {
    200: jsonResponse("The farmer's quotes.", z.object({ offers: z.array(farmerOfferSchema) })),
    ...verifiedActorErrors,
  },
});

routes.openapi(listMyOffersRoute, async (c) =>
  withVerifiedActor(c, ["farmer"], async (db, actor) => {
    const now = new Date();
    return db.transaction(async (tx) => {
      const [profile] = await tx
        .select({ id: farmerProfile.id })
        .from(farmerProfile)
        .where(eq(farmerProfile.authUserId, actor.id))
        .limit(1);
      if (!profile) return c.json({ offers: [] }, 200);

      const expired = await tx
        .select({ id: offers.id, status: offers.status })
        .from(offers)
        .where(
          and(
            eq(offers.farmerId, profile.id),
            inArray(offers.status, ["pending", "invalid_needs_revision"]),
            lte(offers.expiresAt, now),
          ),
        )
        .for("update");
      if (expired.length > 0) {
        const expiredIds = expired.map(({ id }) => id);
        await tx
          .update(offers)
          .set({ status: "expired", updatedAt: now })
          .where(inArray(offers.id, expiredIds));
        await tx.insert(offerEvents).values(
          expired.map(({ id, status }) => ({
            offerId: id,
            eventType: "expired",
            oldValues: { status },
            newValues: { status: "expired" },
            reason: "Offer expired at the end of the business day.",
            actorType: "system",
          })),
        );
      }

      const rows = await tx
        .select({
          id: offers.id,
          offeredPricePerKg: offers.offeredPricePerKg,
          quantityKg: offers.quantityKg,
          moisturePercent: offers.moisturePercent,
          beanCountPer100g: offers.beanCountPer100g,
          readyOn: offers.readyOn,
          offerPickupLocation: offers.pickupLocation,
          status: offers.status,
          rejectionReason: offers.rejectionReason,
          submittedAt: offers.submittedAt,
          expiresAt: offers.expiresAt,
          dealId: deals.id,
          dealStatus: deals.status,
          acceptedAt: deals.acceptedAt,
          dealOfferedPricePerKg: deals.offeredPricePerKg,
          dealQuantityKg: deals.quantityKg,
          dealMoisturePercent: deals.moisturePercent,
          dealBeanCountPer100g: deals.beanCountPer100g,
          dealReadyOn: deals.readyOn,
          pickupLocation: deals.pickupLocation,
          pickupLatitude: deals.pickupLatitude,
          pickupLongitude: deals.pickupLongitude,
          pickupMapsUrl: deals.pickupMapsUrl,
          pickupScheduledOn: deals.pickupScheduledOn,
          collectedOn: deals.collectedOn,
          collectedWeightKg: deals.collectedWeightKg,
          acceptedWeightKg: deals.acceptedWeightKg,
          inspectionNotes: deals.inspectionNotes,
          bankAccountId: farmerBankDetails.id,
          bankAccountLabel: farmerBankDetails.label,
          bankAccountLast4: farmerBankDetails.accountNumberLast4,
          bankAccountUpiId: farmerBankDetails.upiId,
          bankAccountRemovedAt: farmerBankDetails.removedAt,
        })
        .from(offers)
        .leftJoin(deals, eq(deals.offerId, offers.id))
        .leftJoin(
          farmerBankDetails,
          eq(farmerBankDetails.id, sql`coalesce(${deals.bankDetailId}, ${offers.bankDetailId})`),
        )
        .where(eq(offers.farmerId, profile.id))
        .orderBy(desc(offers.submittedAt))
        .limit(100);

      const dealIds = rows.flatMap((row) => (row.dealId ? [row.dealId] : []));
      const [paidTotals, paymentRows, dispatchesByDeal, reschedulesByDeal] = await Promise.all([
        paidTotalsByDeal(tx, dealIds),
        dealIds.length === 0
          ? Promise.resolve([])
          : tx
              .select({
                id: dealPayments.id,
                dealId: dealPayments.dealId,
                amount: dealPayments.amount,
                paidOn: dealPayments.paidOn,
                method: dealPayments.method,
                reference: dealPayments.reference,
              })
              .from(dealPayments)
              .where(and(inArray(dealPayments.dealId, dealIds), isNull(dealPayments.voidedAt)))
              .orderBy(desc(dealPayments.paidOn), desc(dealPayments.recordedAt)),
        activeDispatchesByDeal(tx, dealIds),
        latestRescheduleRequestsByDeal(tx, dealIds),
      ]);
      const paymentsByDeal = new Map<string, Omit<(typeof paymentRows)[number], "dealId">[]>();
      for (const { dealId, ...payment } of paymentRows) {
        let list = paymentsByDeal.get(dealId);
        if (!list) {
          list = [];
          paymentsByDeal.set(dealId, list);
        }
        list.push(payment);
      }

      return c.json({
        offers: rows.map(({
          inspectionNotes,
          bankAccountId,
          bankAccountLabel,
          bankAccountLast4,
          bankAccountUpiId,
          bankAccountRemovedAt,
          ...offer
        }) => ({
          ...offer,
          dispatch: offer.dealId ? toFarmerDispatchSummary(dispatchesByDeal.get(offer.dealId)) : null,
          rescheduleRequest: offer.dealId ? toRescheduleSummary(reschedulesByDeal.get(offer.dealId)) : null,
          bankAccount:
            bankAccountId && bankAccountLabel && bankAccountLast4
              ? {
                  id: bankAccountId,
                  label: bankAccountLabel,
                  accountNumberLast4: bankAccountLast4,
                  upiId: bankAccountUpiId,
                  removed: bankAccountRemovedAt !== null,
                }
              : null,
          ...paymentSummary(
            { acceptedWeightKg: offer.acceptedWeightKg, offeredPricePerKg: offer.dealOfferedPricePerKg ?? "0" },
            offer.dealId ? paidTotals.get(offer.dealId) : null,
          ),
          payments: offer.dealId ? (paymentsByDeal.get(offer.dealId) ?? []) : [],
          acceptedWeightQuintals: offer.acceptedWeightKg
            ? kilogramsToQuintals(offer.acceptedWeightKg)
            : null,
          // Notes explain a shortfall; when everything was accepted the farmer doesn't need them.
          inspectionNotes:
            offer.acceptedWeightKg &&
            offer.collectedWeightKg &&
            Number(offer.acceptedWeightKg) < Number(offer.collectedWeightKg)
              ? inspectionNotes
              : null,
          quantityQuintals: kilogramsToQuintals(offer.quantityKg),
          dealQuantityQuintals: offer.dealQuantityKg
            ? kilogramsToQuintals(offer.dealQuantityKg)
            : null,
          collectedWeightQuintals: offer.collectedWeightKg
            ? kilogramsToQuintals(offer.collectedWeightKg)
            : null,
        })),
      }, 200);
    });
  }),
);

// ---------- Deal pickup location ----------

const savePickupLocationRoute = createRoute({
  method: "post",
  path: "/api/deals/{dealId}/pickup-location",
  tags: ["Offers"],
  summary: "Set or change where an open deal's cocoa is collected",
  request: {
    params: z.object({
      dealId: z.uuid({ error: "Invalid deal ID." }).openapi({ param: { name: "dealId", in: "path" } }),
    }),
    body: jsonBody(
      z
        .object({
          pickupLocation: z.string().trim().min(5).max(500),
          pickupLatitude: optionalLatitudeSchema,
          pickupLongitude: optionalLongitudeSchema,
          pickupMapsUrl: optionalMapsUrlSchema,
        })
        .refine(
          (data) => (data.pickupLatitude == null) === (data.pickupLongitude == null),
          { message: "Provide both latitude and longitude together.", path: ["pickupLatitude"] },
        ),
    ),
  },
  responses: {
    200: jsonResponse(
      "The saved pickup location.",
      z.object({
        pickupLocation: z.string(),
        pickupLatitude: decimalString.nullable(),
        pickupLongitude: decimalString.nullable(),
        pickupMapsUrl: z.string().nullable(),
      }),
    ),
    400: errorResponse("Invalid deal ID or pickup location."),
    404: errorResponse("Deal not found."),
    409: errorResponse("The deal is closed or the cocoa has already been collected."),
    ...verifiedActorErrors,
  },
});

routes.openapi(
  savePickupLocationRoute,
  async (c) => {
  const { dealId } = c.req.valid("param");
  const { pickupLocation, pickupLatitude, pickupLongitude, pickupMapsUrl } = c.req.valid("json");

  return withVerifiedActor(c, ["farmer"], async (db, actor) => {
    const result = await db.transaction(async (tx) => {
      const [deal] = await tx
        .select({
          id: deals.id,
          offerId: deals.offerId,
          status: deals.status,
          pickupLocation: deals.pickupLocation,
          pickupLatitude: deals.pickupLatitude,
          pickupLongitude: deals.pickupLongitude,
          pickupMapsUrl: deals.pickupMapsUrl,
          collectedOn: deals.collectedOn,
        })
        .from(deals)
        .innerJoin(farmerProfile, eq(deals.farmerId, farmerProfile.id))
        .where(and(
          eq(deals.id, dealId),
          eq(farmerProfile.authUserId, actor.id),
        ))
        .for("update");
      if (!deal) return { kind: "missing" as const };
      if (deal.status !== "open") return { kind: "closed" as const };
      // The driver has already been there; changing directions now would only mislead the admin.
      if (deal.collectedOn) return { kind: "collected" as const };

      const nextLatitude = pickupLatitude !== undefined ? pickupLatitude : deal.pickupLatitude;
      const nextLongitude = pickupLongitude !== undefined ? pickupLongitude : deal.pickupLongitude;
      const nextMapsUrl = pickupMapsUrl !== undefined ? pickupMapsUrl : deal.pickupMapsUrl;

      await tx
        .update(deals)
        .set({
          pickupLocation,
          pickupLatitude: nextLatitude,
          pickupLongitude: nextLongitude,
          pickupMapsUrl: nextMapsUrl,
        })
        .where(eq(deals.id, deal.id));
      await tx.insert(offerEvents).values({
        offerId: deal.offerId,
        eventType: deal.pickupLocation ? "pickup_location_updated" : "pickup_location_provided",
        oldValues: { pickupLocationProvided: Boolean(deal.pickupLocation) },
        newValues: { pickupLocationProvided: true },
        actorType: "farmer",
        actorId: actor.id,
      });
      return {
        kind: "saved" as const,
        pickupLatitude: nextLatitude,
        pickupLongitude: nextLongitude,
        pickupMapsUrl: nextMapsUrl,
      };
    });

    if (result.kind === "missing") return c.json({ error: "Deal not found." }, 404);
    if (result.kind === "closed") return c.json({ error: "Pickup location can only be updated for an open deal." }, 409);
    if (result.kind === "collected") {
      return c.json({ error: "Your cocoa has already been collected, so the pickup location can no longer be changed." }, 409);
    }
    return c.json(
      {
        pickupLocation,
        pickupLatitude: result.pickupLatitude,
        pickupLongitude: result.pickupLongitude,
        pickupMapsUrl: result.pickupMapsUrl,
      },
      200,
    );
  });
  },
  validationHook({ message: "Enter a pickup location between 5 and 500 characters.", fields: false }),
);

// ---------- Deal pickup reschedule request ----------

const calendarIsoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid pickup date (YYYY-MM-DD).")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
  }, "Choose a valid pickup date.");

const requestRescheduleRoute = createRoute({
  method: "post",
  path: "/api/deals/{dealId}/reschedule-request",
  tags: ["Offers"],
  summary: "Ask the buying team to move a scheduled pickup to another date",
  request: {
    params: z.object({
      dealId: z.uuid({ error: "Invalid deal ID." }).openapi({ param: { name: "dealId", in: "path" } }),
    }),
    body: jsonBody(
      z.object({
        requestedPickupDate: calendarIsoDate,
        reason: z
          .string()
          .trim()
          .max(500, "Keep the reason under 500 characters.")
          .optional()
          .nullable()
          .transform((value) => (value ? value : null)),
      }),
    ),
  },
  responses: {
    201: jsonResponse(
      "The reschedule request was submitted.",
      z.object({ rescheduleRequest: pickupRescheduleRequestSchema }),
    ),
    400: errorResponse("Invalid deal ID, past date, or same date as currently scheduled."),
    404: errorResponse("Deal not found."),
    409: errorResponse("The deal is closed, collected, unscheduled, or already has a pending request."),
    ...verifiedActorErrors,
  },
});

routes.openapi(
  requestRescheduleRoute,
  async (c) => {
    const { dealId } = c.req.valid("param");
    const { requestedPickupDate, reason } = c.req.valid("json");
    const today = getBusinessDate();
    if (requestedPickupDate < today) {
      return c.json({ error: "Choose today or a later date for pickup." }, 400);
    }

    return withVerifiedActor(c, ["farmer"], async (db, actor) => {
      try {
        const result = await db.transaction(async (tx) => {
          const [deal] = await tx
            .select({
              id: deals.id,
              offerId: deals.offerId,
              status: deals.status,
              pickupScheduledOn: deals.pickupScheduledOn,
              collectedOn: deals.collectedOn,
            })
            .from(deals)
            .innerJoin(farmerProfile, eq(deals.farmerId, farmerProfile.id))
            .where(and(eq(deals.id, dealId), eq(farmerProfile.authUserId, actor.id)))
            .for("update", { of: deals });

          if (!deal) return { kind: "missing" as const };
          if (deal.status !== "open") return { kind: "closed" as const };
          if (deal.collectedOn) return { kind: "collected" as const };
          if (!deal.pickupScheduledOn) return { kind: "unscheduled" as const };
          if (deal.pickupScheduledOn === requestedPickupDate) return { kind: "same_date" as const };

          const [created] = await tx
            .insert(pickupRescheduleRequests)
            .values({
              dealId: deal.id,
              currentPickupDate: deal.pickupScheduledOn,
              requestedPickupDate,
              reason: reason ?? null,
              status: "pending",
              requestedBy: actor.id,
            })
            .returning();

          await tx.insert(offerEvents).values({
            offerId: deal.offerId,
            eventType: "pickup_reschedule_requested",
            oldValues: { pickupScheduledOn: deal.pickupScheduledOn },
            newValues: {
              requestId: created.id,
              requestedPickupDate,
            },
            reason: reason ?? null,
            actorType: "farmer",
            actorId: actor.id,
          });

          return { kind: "created" as const, request: toRescheduleSummary(created)! };
        });

        if (result.kind === "missing") return c.json({ error: "Deal not found." }, 404);
        if (result.kind === "closed") {
          return c.json({ error: "Pickup rescheduling is only available for open deals." }, 409);
        }
        if (result.kind === "collected") {
          return c.json({ error: "Your cocoa has already been collected." }, 409);
        }
        if (result.kind === "unscheduled") {
          return c.json({ error: "A pickup date has not been set yet." }, 409);
        }
        if (result.kind === "same_date") {
          return c.json({ error: "That is already your scheduled pickup date. Pick a different date." }, 400);
        }
        return c.json({ rescheduleRequest: result.request }, 201);
      } catch (error) {
        if (postgresCode(error) === "23505") {
          return c.json(
            { error: "You already have a pending reschedule request for this deal. Withdraw it first to pick a different date." },
            409,
          );
        }
        throw error;
      }
    });
  },
  validationHook({ fields: false }),
);

const withdrawRescheduleRoute = createRoute({
  method: "delete",
  path: "/api/deals/{dealId}/reschedule-request",
  tags: ["Offers"],
  summary: "Withdraw a pending pickup reschedule request",
  request: {
    params: z.object({
      dealId: z.uuid({ error: "Invalid deal ID." }).openapi({ param: { name: "dealId", in: "path" } }),
    }),
  },
  responses: {
    200: jsonResponse("The pending reschedule request was withdrawn.", z.object({ withdrawn: z.boolean() })),
    400: errorResponse("Invalid deal ID."),
    404: errorResponse("Deal or pending request not found."),
    ...verifiedActorErrors,
  },
});

routes.openapi(
  withdrawRescheduleRoute,
  async (c) => {
    const { dealId } = c.req.valid("param");

    return withVerifiedActor(c, ["farmer"], async (db, actor) => {
      const result = await db.transaction(async (tx) => {
        const [deal] = await tx
          .select({ id: deals.id, offerId: deals.offerId })
          .from(deals)
          .innerJoin(farmerProfile, eq(deals.farmerId, farmerProfile.id))
          .where(and(eq(deals.id, dealId), eq(farmerProfile.authUserId, actor.id)))
          .for("update", { of: deals });
        if (!deal) return { kind: "missing" as const };

        const now = new Date();
        const [withdrawn] = await tx
          .update(pickupRescheduleRequests)
          .set({
            status: "withdrawn",
            decidedBy: actor.id,
            decidedAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(pickupRescheduleRequests.dealId, deal.id),
              eq(pickupRescheduleRequests.status, "pending"),
            ),
          )
          .returning();

        if (!withdrawn) return { kind: "no_pending" as const };

        await tx.insert(offerEvents).values({
          offerId: deal.offerId,
          eventType: "pickup_reschedule_withdrawn",
          oldValues: {
            requestId: withdrawn.id,
            requestedPickupDate: withdrawn.requestedPickupDate,
          },
          actorType: "farmer",
          actorId: actor.id,
        });

        return { kind: "withdrawn" as const };
      });

      if (result.kind === "missing") return c.json({ error: "Deal not found." }, 404);
      if (result.kind === "no_pending") {
        return c.json({ error: "No pending reschedule request found for this deal." }, 404);
      }
      return c.json({ withdrawn: true }, 200);
    });
  },
  validationHook({ fields: false }),
);

// ---------- Deal bank account ----------

const saveDealBankAccountRoute = createRoute({
  method: "post",
  path: "/api/deals/{dealId}/bank-details",
  tags: ["Offers"],
  summary: "Switch which saved bank account an open deal is paid into",
  description: "Allowed until the buying team records the first payment.",
  request: {
    params: z.object({
      dealId: z.uuid({ error: "Invalid deal ID." }).openapi({ param: { name: "dealId", in: "path" } }),
    }),
    body: jsonBody(z.object({ bankDetailId: z.uuid({ error: "Choose a saved bank account." }) })),
  },
  responses: {
    200: jsonResponse("The deal's account was changed.", z.object({ bankDetailId: z.uuid() })),
    400: errorResponse("Invalid deal or bank account ID."),
    404: errorResponse("Deal or bank account not found."),
    409: errorResponse("The deal is closed or a payment has already been recorded."),
    ...verifiedActorErrors,
  },
});

routes.openapi(
  saveDealBankAccountRoute,
  async (c) => {
    const { dealId } = c.req.valid("param");
    const { bankDetailId } = c.req.valid("json");

    return withVerifiedActor(c, ["farmer"], async (db, actor) => {
      const result = await db.transaction(async (tx) => {
        // Locking the deal makes this and an admin recording a payment take turns.
        const [deal] = await tx
          .select({
            id: deals.id,
            offerId: deals.offerId,
            farmerId: deals.farmerId,
            status: deals.status,
            bankDetailId: deals.bankDetailId,
          })
          .from(deals)
          .innerJoin(farmerProfile, eq(deals.farmerId, farmerProfile.id))
          .where(and(eq(deals.id, dealId), eq(farmerProfile.authUserId, actor.id)))
          .for("update", { of: deals });
        if (!deal) return { kind: "missing" as const };
        if (deal.status !== "open") return { kind: "closed" as const };
        // Money already sent went to the old account; it stays the deal's record.
        if ((await activePaidPaise(tx, deal.id)) > 0n) return { kind: "paid" as const };

        const account = await findActiveBankAccount(tx, deal.farmerId, bankDetailId);
        if (!account) return { kind: "account_missing" as const };

        await tx.update(deals).set({ bankDetailId: account.id, updatedAt: new Date() }).where(eq(deals.id, deal.id));
        await tx.insert(offerEvents).values({
          offerId: deal.offerId,
          eventType: "bank_account_changed",
          oldValues: { bankDetailId: deal.bankDetailId },
          newValues: { bankDetailId: account.id, accountNumberLast4: account.accountNumberLast4 },
          actorType: "farmer",
          actorId: actor.id,
        });
        return { kind: "saved" as const };
      });

      if (result.kind === "missing") return c.json({ error: "Deal not found." }, 404);
      if (result.kind === "account_missing") return c.json({ error: "That bank account is no longer saved." }, 404);
      if (result.kind === "closed") return c.json({ error: "The bank account can only be changed on an open deal." }, 409);
      if (result.kind === "paid") {
        return c.json({ error: "A payment has already been sent to your current account, so it can't be changed now." }, 409);
      }
      return c.json({ bankDetailId }, 200);
    });
  },
  validationHook({ fields: false }),
);

/**
 * Today's published cocoa price, row-locked so a price republish can't slip
 * between the base-price check and the write.
 */
async function lockTodaysPrice(tx: Transaction, businessDate: string) {
  const [cocoa] = await tx
    .select({ id: commodities.id })
    .from(commodities)
    .where(and(eq(commodities.name, "Cocoa"), eq(commodities.isActive, true)))
    .limit(1);
  if (!cocoa) return { kind: "cocoa_missing" as const };

  const [price] = await tx
    .select()
    .from(dailyPrices)
    .where(
      and(
        eq(dailyPrices.commodityId, cocoa.id),
        eq(dailyPrices.businessDate, businessDate),
        eq(dailyPrices.status, "published"),
      ),
    )
    .for("update");
  if (!price) return { kind: "price_missing" as const };

  return { kind: "ok" as const, price };
}

/** The address text and optional pin to copy onto the quote: a saved address, or a new one saved now. */
async function resolvePickupLocation(tx: Transaction, profileId: string, input: OfferInput) {
  if (input.pickupAddressId) {
    const [saved] = await tx
      .select({
        address: farmerAddresses.address,
        latitude: farmerAddresses.latitude,
        longitude: farmerAddresses.longitude,
        mapsUrl: farmerAddresses.mapsUrl,
      })
      .from(farmerAddresses)
      .where(
        and(
          eq(farmerAddresses.id, input.pickupAddressId),
          eq(farmerAddresses.farmerId, profileId),
        ),
      )
      .limit(1);
    if (!saved) return { kind: "address_missing" as const };
    return {
      kind: "ok" as const,
      pickupLocation: saved.address,
      pickupLatitude: saved.latitude,
      pickupLongitude: saved.longitude,
      pickupMapsUrl: saved.mapsUrl,
    };
  }

  // A new address typed into the quote form is saved for next time.
  const created = await createFarmerAddress(tx, profileId, input.newPickupAddress!);
  if (!created) return { kind: "address_limit" as const };
  return {
    kind: "ok" as const,
    pickupLocation: created.address,
    pickupLatitude: created.latitude,
    pickupLongitude: created.longitude,
    pickupMapsUrl: created.mapsUrl,
  };
}

/** The account to pay into: a saved one, or a new one saved now (which needs the encryption key). */
async function resolveBankAccount(
  tx: Transaction,
  profileId: string,
  actorId: string,
  input: OfferInput,
  key: BankDetailsKey | null,
) {
  if (input.bankDetailId) {
    const saved = await findActiveBankAccount(tx, profileId, input.bankDetailId);
    if (!saved) return { kind: "bank_account_missing" as const };
    return { kind: "ok" as const, bankDetailId: saved.id };
  }
  if (!key) return { kind: "bank_key_missing" as const };
  const created = await createFarmerBankAccount(tx, key, profileId, actorId, input.newBankDetails!);
  if (!created) return { kind: "bank_account_limit" as const };
  return { kind: "ok" as const, bankDetailId: created.id };
}

type QuoteProblem =
  | { kind: "cocoa_missing" }
  | { kind: "price_missing" }
  | { kind: "below_base_price"; basePricePerKg: string }
  | { kind: "address_missing" }
  | { kind: "address_limit" }
  | { kind: "bank_account_missing" }
  | { kind: "bank_account_limit" }
  | { kind: "bank_key_missing" }
  | { kind: "ready_in_past" };

/** The shared checks for a new or revised quote: today's price, the base price, the pickup address, the bank account. */
async function checkQuote(
  tx: Transaction,
  profileId: string,
  actorId: string,
  input: OfferInput,
  businessDate: string,
  key: BankDetailsKey | null,
) {
  // Both are ISO YYYY-MM-DD, so string order is date order.
  if (input.readyOn < businessDate) return { kind: "ready_in_past" as const };

  const priceResult = await lockTodaysPrice(tx, businessDate);
  if (priceResult.kind !== "ok") return priceResult;
  const { price } = priceResult;

  if (decimalToTenThousandths(input.offeredPricePerKg) < decimalToTenThousandths(price.basePricePerKg)) {
    return { kind: "below_base_price" as const, basePricePerKg: price.basePricePerKg };
  }

  const pickup = await resolvePickupLocation(tx, profileId, input);
  if (pickup.kind !== "ok") return pickup;

  const bank = await resolveBankAccount(tx, profileId, actorId, input, key);
  if (bank.kind !== "ok") return bank;

  return {
    kind: "ok" as const,
    price,
    pickupLocation: pickup.pickupLocation,
    pickupLatitude: pickup.pickupLatitude,
    pickupLongitude: pickup.pickupLongitude,
    pickupMapsUrl: pickup.pickupMapsUrl,
    bankDetailId: bank.bankDetailId,
  };
}

function quoteProblemResponse(c: ApiContext, problem: QuoteProblem) {
  switch (problem.kind) {
    case "cocoa_missing":
      return c.json({ error: "The Cocoa commodity has not been seeded." }, 500);
    case "price_missing":
      return c.json({ error: "No cocoa price has been published for today." }, 409);
    case "below_base_price":
      return c.json(
        {
          error: "Offer price must meet or exceed today's cocoa base price.",
          basePricePerKg: problem.basePricePerKg,
        },
        422,
      );
    case "address_missing":
      return c.json({ error: "That saved address no longer exists. Choose another one." }, 409);
    case "ready_in_past":
      return c.json({ error: "The ready date can't be before today. Choose today or a later date." }, 400);
    case "bank_account_missing":
      return c.json({ error: "That bank account is no longer saved. Choose another one." }, 409);
    case "bank_account_limit":
      return c.json(
        {
          error: `You already have ${MAX_BANK_ACCOUNTS_PER_FARMER} saved bank accounts. Pick one of them or remove one in Profile → Payment methods.`,
        },
        409,
      );
    case "bank_key_missing":
      return c.json({ error: "Bank details can't be saved right now. Choose a saved account or try again later." }, 503);
    case "address_limit":
      return c.json(
        {
          error: `You already have ${MAX_ADDRESSES_PER_FARMER} saved addresses. Pick one of them or delete one in Profile → Addresses.`,
        },
        409,
      );
  }
}

/** A quote names exactly one pickup address: a saved one or a new one. */
function hasOnePickupAddress(input: OfferInput) {
  return Boolean(input.pickupAddressId) !== Boolean(input.newPickupAddress);
}

/** And exactly one account to be paid into: a saved one or a new one. */
function hasOneBankAccount(input: OfferInput) {
  return Boolean(input.bankDetailId) !== Boolean(input.newBankDetails);
}

/** The key is only needed when the quote saves a new account. */
async function keyForQuote(c: ApiContext, input: OfferInput) {
  return input.newBankDetails ? loadBankDetailsKey(c) : null;
}

const quoteValidationHook = validationHook({ message: "Quote details are invalid." });

/** The quote fields as stored in the audit trail. */
function quoteEventValues(input: OfferInput, quantityKg: string, pickupLocation: string, bankDetailId: string) {
  return {
    offeredPricePerKg: input.offeredPricePerKg,
    quantity: input.quantity,
    quantityUnit: input.quantityUnit,
    quantityKg,
    moisturePercent: input.moisturePercent,
    beanCountPer100g: input.beanCountPer100g,
    readyOn: input.readyOn,
    pickupLocation,
    bankDetailId,
  };
}

// ---------- Submit and revise ----------

const submitOfferRoute = createRoute({
  method: "post",
  path: "/api/offers",
  tags: ["Offers"],
  summary: "Submit a cocoa quote at or above today's base price",
  description:
    "Give exactly one of pickupAddressId or newPickupAddress, and exactly one of bankDetailId or newBankDetails. A new address or bank account is also saved for next time. The quote expires at the end of the business day.",
  request: { body: jsonBody(submitOfferSchema) },
  responses: {
    201: jsonResponse("The submitted quote.", z.object({ offer: offerSchema })),
    ...quoteProblemResponses,
    ...verifiedActorErrors,
  },
});

routes.openapi(
  submitOfferRoute,
  async (c) => {
  const body = c.req.valid("json");
  // A new bank account gets its bank and branch from the IFSC if the phone didn't send them.
  const input = body.newBankDetails ? { ...body, newBankDetails: await withBranchNames(body.newBankDetails) } : body;
  if (!hasOnePickupAddress(input)) {
    return c.json({ error: "Choose one pickup address for this quote." }, 400);
  }
  if (!hasOneBankAccount(input)) {
    return c.json({ error: "Choose one bank account to be paid into." }, 400);
  }

  return withVerifiedActor(c, ["farmer"], async (db, actor) => {
    const businessDate = getBusinessDate();
    const now = new Date();
    const quantityKg = quantityToKilograms(input.quantity, input.quantityUnit);
    const key = await keyForQuote(c, input);

    try {
      const result = await db.transaction(async (tx) => {
        const profile = { id: await ensureFarmerProfileId(tx, actor.id) };

        const checked = await checkQuote(tx, profile.id, actor.id, input, businessDate, key);
        if (checked.kind !== "ok") return checked;
        const {
          price,
          pickupLocation,
          pickupLatitude,
          pickupLongitude,
          pickupMapsUrl,
          bankDetailId,
        } = checked;

        const expiredOffers = await tx
          .select({ id: offers.id })
          .from(offers)
          .where(
            and(
              eq(offers.farmerId, profile.id),
              inArray(offers.status, ["pending", "invalid_needs_revision"]),
              lte(offers.expiresAt, now),
            ),
          )
          .for("update");

        if (expiredOffers.length > 0) {
          const expiredIds = expiredOffers.map(({ id }) => id);
          await tx
            .update(offers)
            .set({ status: "expired", updatedAt: now })
            .where(inArray(offers.id, expiredIds));
          await tx.insert(offerEvents).values(
            expiredIds.map((offerId) => ({
              offerId,
              eventType: "expired",
              reason: "Offer expired at the end of the business day.",
              actorType: "system",
            })),
          );
        }

        const [offer] = await tx
          .insert(offers)
          .values({
            farmerId: profile.id,
            dailyPriceId: price.id,
            offeredPricePerKg: input.offeredPricePerKg,
            quantityKg,
            moisturePercent: input.moisturePercent.toString(),
            beanCountPer100g: input.beanCountPer100g.toString(),
            readyOn: input.readyOn,
            pickupLocation,
            pickupLatitude,
            pickupLongitude,
            pickupMapsUrl,
            bankDetailId,
            submittedAt: now,
            expiresAt: endOfBusinessDay(businessDate),
          })
          .returning();

        await tx.insert(offerEvents).values({
          offerId: offer.id,
          eventType: "submitted",
          newValues: quoteEventValues(input, quantityKg, pickupLocation, bankDetailId),
          actorType: "farmer",
          actorId: actor.id,
        });

        return { kind: "submitted" as const, offer };
      });

      if (result.kind !== "submitted") return quoteProblemResponse(c, result);
      return c.json({ offer: result.offer }, 201);
    } catch (error) {
      if (postgresCode(error) === "23505") {
        return c.json({ error: "You already have an active cocoa quote." }, 409);
      }
      throw error;
    }
  });
  },
  quoteValidationHook,
);

// The farmer can change any detail of their open quote until the buying team decides.
// A revised quote goes back to "pending", which is how a quote flagged by a price
// increase gets unstuck. It keeps its original expiry (end of the business day).
const reviseOfferRoute = createRoute({
  method: "post",
  path: "/api/offers/{offerId}/revise",
  tags: ["Offers"],
  summary: "Change an open quote",
  description:
    "Allowed until the buying team decides. The revised quote goes back to pending and keeps its original expiry.",
  request: {
    params: z.object({
      offerId: z.uuid({ error: "Invalid quote ID." }).openapi({ param: { name: "offerId", in: "path" } }),
    }),
    body: jsonBody(submitOfferSchema),
  },
  responses: {
    200: jsonResponse("The revised quote.", z.object({ offer: offerSchema })),
    ...quoteProblemResponses,
    404: errorResponse("Quote not found."),
    409: errorResponse(
      "The quote has already been decided, no price is published today, the saved address or bank account is gone, or a saved-items limit is reached.",
    ),
    410: errorResponse("The quote expired at the end of the day."),
    ...verifiedActorErrors,
  },
});

routes.openapi(
  reviseOfferRoute,
  async (c) => {
  const { offerId } = c.req.valid("param");
  const body = c.req.valid("json");
  // A new bank account gets its bank and branch from the IFSC if the phone didn't send them.
  const input = body.newBankDetails ? { ...body, newBankDetails: await withBranchNames(body.newBankDetails) } : body;
  if (!hasOnePickupAddress(input)) {
    return c.json({ error: "Choose one pickup address for this quote." }, 400);
  }
  if (!hasOneBankAccount(input)) {
    return c.json({ error: "Choose one bank account to be paid into." }, 400);
  }

  return withVerifiedActor(c, ["farmer"], async (db, actor) => {
    const businessDate = getBusinessDate();
    const now = new Date();
    const quantityKg = quantityToKilograms(input.quantity, input.quantityUnit);
    const key = await keyForQuote(c, input);

    const result = await db.transaction(async (tx) => {
      // Locking the quote makes a revise and an admin accept/reject take turns.
      const [offer] = await tx
        .select({
          id: offers.id,
          farmerId: offers.farmerId,
          status: offers.status,
          expiresAt: offers.expiresAt,
          offeredPricePerKg: offers.offeredPricePerKg,
          quantityKg: offers.quantityKg,
          moisturePercent: offers.moisturePercent,
          beanCountPer100g: offers.beanCountPer100g,
          readyOn: offers.readyOn,
          pickupLocation: offers.pickupLocation,
        })
        .from(offers)
        .innerJoin(farmerProfile, eq(offers.farmerId, farmerProfile.id))
        .where(and(eq(offers.id, offerId), eq(farmerProfile.authUserId, actor.id)))
        .for("update", { of: offers });
      if (!offer) return { kind: "missing" as const };
      if (offer.status !== "pending" && offer.status !== "invalid_needs_revision") {
        return { kind: "not_open" as const };
      }
      if (offer.expiresAt <= now) {
        await tx.update(offers).set({ status: "expired" }).where(eq(offers.id, offer.id));
        await tx.insert(offerEvents).values({
          offerId: offer.id,
          eventType: "expired",
          oldValues: { status: offer.status },
          newValues: { status: "expired" },
          reason: "Offer expired at the end of the business day.",
          actorType: "system",
        });
        return { kind: "expired" as const };
      }

      const checked = await checkQuote(tx, offer.farmerId, actor.id, input, businessDate, key);
      if (checked.kind !== "ok") return checked;
      const {
        price,
        pickupLocation,
        pickupLatitude,
        pickupLongitude,
        pickupMapsUrl,
        bankDetailId,
      } = checked;

      const [revised] = await tx
        .update(offers)
        .set({
          dailyPriceId: price.id,
          offeredPricePerKg: input.offeredPricePerKg,
          quantityKg,
          moisturePercent: input.moisturePercent.toString(),
          beanCountPer100g: input.beanCountPer100g.toString(),
          readyOn: input.readyOn,
          pickupLocation,
          pickupLatitude,
          pickupLongitude,
          pickupMapsUrl,
          bankDetailId,
          status: "pending",
        })
        .where(eq(offers.id, offer.id))
        .returning();

      await tx.insert(offerEvents).values({
        offerId: offer.id,
        eventType: "revised",
        oldValues: {
          status: offer.status,
          offeredPricePerKg: offer.offeredPricePerKg,
          quantityKg: offer.quantityKg,
          moisturePercent: offer.moisturePercent,
          beanCountPer100g: offer.beanCountPer100g,
          readyOn: offer.readyOn,
          pickupLocation: offer.pickupLocation,
        },
        newValues: { status: "pending", ...quoteEventValues(input, quantityKg, pickupLocation, bankDetailId) },
        actorType: "farmer",
        actorId: actor.id,
      });

      return { kind: "revised" as const, offer: revised };
    });

    if (result.kind === "missing") return c.json({ error: "Quote not found." }, 404);
    if (result.kind === "not_open") {
      return c.json(
        { error: "The buying team has already decided on this quote, so it can no longer be changed." },
        409,
      );
    }
    if (result.kind === "expired") {
      return c.json({ error: "This quote expired at the end of the day. Make a new offer instead." }, 410);
    }
    if (result.kind !== "revised") return quoteProblemResponse(c, result);
    return c.json({ offer: result.offer }, 200);
  });
  },
  quoteValidationHook,
);

export default routes;
