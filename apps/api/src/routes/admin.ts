import { and, asc, count, desc, eq, gte, gt, ilike, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import {
  dailyPrices,
  deals,
  farmerAddresses,
  farmerProfile,
  offerEvents,
  offers,
  user,
} from "../db/schema";
import { getBusinessDate } from "../lib/business-date";
import { withVerifiedActor } from "../lib/with-verified-actor";
import { quantityToKilograms, recordCollectionSchema } from "../validation/quotes";

const routes = new Hono<{ Bindings: CloudflareBindings }>();

const calendarDateQuery = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
  });

const offerQuerySchema = z.object({
  status: z.enum(["open", "pending", "invalid_needs_revision"]).default("open"),
  minOfferedPricePerKg: z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/).optional(),
  maxOfferedPricePerKg: z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/).optional(),
  minQuantityQuintals: z.string().regex(/^\d{1,7}(?:\.\d{1,5})?$/).optional(),
  maxQuantityQuintals: z.string().regex(/^\d{1,7}(?:\.\d{1,5})?$/).optional(),
  minMoisturePercent: z.string().regex(/^\d{1,3}(?:\.\d{1,4})?$/).optional(),
  maxMoisturePercent: z.string().regex(/^\d{1,3}(?:\.\d{1,4})?$/).optional(),
  minBeanCountPer100g: z.string().regex(/^\d{1,6}(?:\.\d{1,4})?$/).optional(),
  maxBeanCountPer100g: z.string().regex(/^\d{1,6}(?:\.\d{1,4})?$/).optional(),
  readyFrom: calendarDateQuery.optional(),
  readyTo: calendarDateQuery.optional(),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(["submitted", "price", "quantity", "ready"]).default("submitted"),
  order: z.enum(["asc", "desc"]).default("desc"),
});

const offerSortColumns = {
  submitted: offers.submittedAt,
  price: offers.offeredPricePerKg,
  quantity: offers.quantityKg,
  ready: offers.readyOn,
};

/** Matches a farmer's name, village, mandal or phone number (typed with or without spaces). */
function farmerSearchCondition(search: string) {
  const contains = (value: string) => `%${value.replace(/[\\%_]/g, "\\$&")}%`;
  const isPhone = /^[\d\s+()-]*\d[\d\s+()-]*$/.test(search);
  return or(
    ilike(farmerProfile.aadhaarName, contains(search)),
    ilike(farmerProfile.village, contains(search)),
    ilike(farmerProfile.mandal, contains(search)),
    isPhone ? ilike(user.phoneNumber, contains(search.replace(/\D/g, ""))) : undefined,
  );
}

function normalizePhoneNumber(value: string) {
  return value.replace(/[^\d+]/g, "");
}

function kilogramsToQuintals(value: string) {
  const [whole, fraction = ""] = value.split(".");
  const milliKilograms =
    BigInt(whole) * 1_000n + BigInt(fraction.padEnd(3, "0"));
  const wholeQuintals = milliKilograms / 100_000n;
  const fractionQuintals = (milliKilograms % 100_000n)
    .toString()
    .padStart(5, "0")
    .replace(/0+$/, "");

  return fractionQuintals
    ? `${wholeQuintals}.${fractionQuintals}`
    : wholeQuintals.toString();
}

function quintalsToKilograms(value: string) {
  const [whole, fraction = ""] = value.split(".");
  const milliKilograms =
    BigInt(whole) * 100_000n + BigInt(fraction.padEnd(5, "0"));
  const kilograms = milliKilograms / 1_000n;
  const remainder = (milliKilograms % 1_000n).toString().padStart(3, "0");
  return `${kilograms}.${remainder}`;
}

routes.post("/api/admin/claim", (c) =>
  withVerifiedActor(c, ["farmer", "admin"], async (db, actor) => {
    const configuredPhone = c.env.ADMIN_PHONE_NUMBER;
    if (!configuredPhone) {
      return c.json({ error: "Admin phone authorization is not configured." }, 503);
    }

    if (
      !actor.phoneNumber ||
      normalizePhoneNumber(actor.phoneNumber) !== normalizePhoneNumber(configuredPhone)
    ) {
      return c.json({ error: "This verified phone number is not authorized for admin access." }, 403);
    }

    await db
      .update(user)
      .set({ role: "admin" })
      .where(eq(user.id, actor.id));

    return c.json({ role: "admin" });
  }),
);

routes.get("/api/admin/offers", async (c) => {
  const query = Object.fromEntries(new URL(c.req.url).searchParams.entries());
  const parsed = offerQuerySchema.safeParse(query);
  if (!parsed.success) {
    return c.json({ error: "Invalid quote filters.", fields: parsed.error.flatten().fieldErrors }, 400);
  }

  const filters = parsed.data;
  const statusesByFilter = {
    open: ["pending", "invalid_needs_revision"] as const,
    pending: ["pending"] as const,
    invalid_needs_revision: ["invalid_needs_revision"] as const,
  };

  const statuses =
    statusesByFilter[filters.status];

  return await withVerifiedActor(c, ["admin"], async (db) => {
    const now = new Date();
    const conditions = [
      inArray(offers.status, statuses),
      gt(offers.expiresAt, now),
      filters.q ? farmerSearchCondition(filters.q) : undefined,
    ];
    if (filters.minOfferedPricePerKg) {
      conditions.push(gte(offers.offeredPricePerKg, filters.minOfferedPricePerKg));
    }
    if (filters.maxOfferedPricePerKg) {
      conditions.push(lte(offers.offeredPricePerKg, filters.maxOfferedPricePerKg));
    }
    if (filters.minQuantityQuintals) {
      conditions.push(gte(offers.quantityKg, quintalsToKilograms(filters.minQuantityQuintals)));
    }
    if (filters.maxQuantityQuintals) {
      conditions.push(lte(offers.quantityKg, quintalsToKilograms(filters.maxQuantityQuintals)));
    }
    if (filters.minMoisturePercent) {
      conditions.push(gte(offers.moisturePercent, filters.minMoisturePercent));
    }
    if (filters.maxMoisturePercent) {
      conditions.push(lte(offers.moisturePercent, filters.maxMoisturePercent));
    }
    if (filters.minBeanCountPer100g) {
      conditions.push(gte(offers.beanCountPer100g, filters.minBeanCountPer100g));
    }
    if (filters.maxBeanCountPer100g) {
      conditions.push(lte(offers.beanCountPer100g, filters.maxBeanCountPer100g));
    }
    if (filters.readyFrom) {
      conditions.push(gte(offers.readyOn, filters.readyFrom));
    }
    if (filters.readyTo) {
      conditions.push(lte(offers.readyOn, filters.readyTo));
    }

    const direction = filters.order === "asc" ? asc : desc;
    const rows = await db
      .select({
        id: offers.id,
        farmerUserId: user.id,
        farmerPhoneNumber: user.phoneNumber,
        farmerName: farmerProfile.aadhaarName,
        farmerVillage: farmerProfile.village,
        farmerMandal: farmerProfile.mandal,
        farmerFarmSizeAcres: farmerProfile.farmSizeAcres,
        farmerCocoaTreeCount: farmerProfile.cocoaTreeCount,
        offeredPricePerKg: offers.offeredPricePerKg,
        basePricePerKg: dailyPrices.basePricePerKg,
        quantityKg: offers.quantityKg,
        moisturePercent: offers.moisturePercent,
        beanCountPer100g: offers.beanCountPer100g,
        readyOn: offers.readyOn,
        pickupLocation: offers.pickupLocation,
        status: offers.status,
        submittedAt: offers.submittedAt,
        expiresAt: offers.expiresAt,
        // Sent back with Accept, so a quote the farmer revised in the meantime is refused.
        updatedAt: offers.updatedAt,
        // Every matching quote, counted before the limit applies.
        matchingTotal: sql<number>`count(*) over()`.mapWith(Number),
      })
      .from(offers)
      .innerJoin(farmerProfile, eq(offers.farmerId, farmerProfile.id))
      .innerJoin(user, eq(farmerProfile.authUserId, user.id))
      .innerJoin(dailyPrices, eq(offers.dailyPriceId, dailyPrices.id))
      .where(and(...conditions))
      .orderBy(direction(offerSortColumns[filters.sort]), desc(offers.submittedAt), offers.id)
      .limit(100);

    // Open quotes per status regardless of search and filters, for the tabs and the menu.
    const statusCounts = await db
      .select({ status: offers.status, count: count() })
      .from(offers)
      .where(and(inArray(offers.status, statusesByFilter.open), gt(offers.expiresAt, now)))
      .groupBy(offers.status);
    const countFor = (status: (typeof statusesByFilter.open)[number]) =>
      statusCounts.find((row) => row.status === status)?.count ?? 0;

    return c.json({
      status: filters.status,
      limit: 100,
      total: rows[0]?.matchingTotal ?? 0,
      counts: {
        pending: countFor("pending"),
        invalid_needs_revision: countFor("invalid_needs_revision"),
      },
      offers: rows.map(({ matchingTotal, ...offer }) => ({
        ...offer,
        quantityQuintals: kilogramsToQuintals(offer.quantityKg),
      })),
    });
  });
});

const rejectOfferSchema = z.object({
  reason: z.string().trim().min(1).max(500),
});

// The admin sends the quote's updatedAt as they saw it. Farmers can revise an open
// quote, so a mismatch means the details changed after the admin looked, and
// accepting would lock in terms they never saw.
const acceptOfferSchema = z.object({
  expectedUpdatedAt: z.string().datetime({ offset: true }),
  // Optional: the admin may accept before knowing when a driver is free.
  pickupScheduledOn: calendarDateQuery.optional(),
});

routes.post("/api/admin/offers/:offerId/accept", async (c) => {
  const offerId = z.string().uuid().safeParse(c.req.param("offerId"));
  if (!offerId.success) return c.json({ error: "Invalid quote ID." }, 400);
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Request body must be valid JSON." }, 400);
  }
  const parsed = acceptOfferSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Reload the quotes and try again." }, 400);
  }
  const expectedUpdatedAt = new Date(parsed.data.expectedUpdatedAt).getTime();
  const { pickupScheduledOn } = parsed.data;
  // ISO dates compare correctly as strings, so this is a plain calendar comparison.
  if (pickupScheduledOn && pickupScheduledOn < getBusinessDate()) {
    return c.json({ error: "The pickup date cannot be in the past." }, 400);
  }

  return withVerifiedActor(c, ["admin"], async (db, actor) => {
    const result = await db.transaction(async (tx) => {
      const [offer] = await tx
        .select()
        .from(offers)
        .where(eq(offers.id, offerId.data))
        .for("update");
      if (!offer) return { kind: "missing" as const };
      if (offer.status !== "pending") return { kind: "not_pending" as const };
      if (offer.expiresAt <= new Date()) {
        await tx.update(offers).set({ status: "expired" }).where(eq(offers.id, offer.id));
        await tx.insert(offerEvents).values({
          offerId: offer.id,
          eventType: "expired",
          oldValues: { status: offer.status },
          newValues: { status: "expired" },
          actorType: "system",
        });
        return { kind: "expired" as const };
      }
      // Compared in milliseconds: that is the precision the admin page received.
      if (offer.updatedAt.getTime() !== expectedUpdatedAt) {
        return { kind: "changed" as const };
      }
      if (pickupScheduledOn && !offer.pickupLocation) {
        return { kind: "location_missing" as const };
      }

      const now = new Date();
      const [deal] = await tx
        .insert(deals)
        .values({
          offerId: offer.id,
          farmerId: offer.farmerId,
          acceptedBy: actor.id,
          offeredPricePerKg: offer.offeredPricePerKg,
          quantityKg: offer.quantityKg,
          moisturePercent: offer.moisturePercent,
          beanCountPer100g: offer.beanCountPer100g,
          readyOn: offer.readyOn,
          // The address sent with the quote becomes the deal's pickup location.
          pickupLocation: offer.pickupLocation,
          ...(pickupScheduledOn
            ? { pickupScheduledOn, pickupScheduledAt: now, pickupScheduledBy: actor.id }
            : {}),
        })
        .returning();
      await tx.update(offers).set({ status: "accepted" }).where(eq(offers.id, offer.id));
      await tx.insert(offerEvents).values({
        offerId: offer.id,
        eventType: "accepted",
        oldValues: { status: offer.status },
        newValues: { status: "accepted", dealId: deal.id },
        actorType: "admin",
        actorId: actor.id,
      });
      if (pickupScheduledOn) {
        await tx.insert(offerEvents).values({
          offerId: offer.id,
          eventType: "pickup_date_scheduled",
          oldValues: { pickupScheduledOn: null },
          newValues: { pickupScheduledOn },
          actorType: "admin",
          actorId: actor.id,
        });
      }
      return { kind: "accepted" as const, deal };
    });

    if (result.kind === "missing") return c.json({ error: "Quote not found." }, 404);
    if (result.kind === "not_pending") {
      return c.json({ error: "Only pending quotes can be accepted." }, 409);
    }
    if (result.kind === "expired") return c.json({ error: "This quote has expired." }, 410);
    if (result.kind === "location_missing") {
      return c.json({ error: "This quote has no pickup address, so accept it without a pickup date." }, 409);
    }
    if (result.kind === "changed") {
      return c.json(
        {
          error: "The farmer changed this quote after you opened it. Review the new details before accepting.",
          code: "offer_changed",
        },
        409,
      );
    }
    return c.json({ deal: result.deal }, 201);
  });
});

routes.post("/api/admin/offers/:offerId/reject", async (c) => {
  const offerId = z.string().uuid().safeParse(c.req.param("offerId"));
  if (!offerId.success) return c.json({ error: "Invalid quote ID." }, 400);
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Request body must be valid JSON." }, 400);
  }
  const parsed = rejectOfferSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Enter a rejection reason (up to 500 characters)." }, 400);
  }

  return withVerifiedActor(c, ["admin"], async (db, actor) => {
    const result = await db.transaction(async (tx) => {
      const [offer] = await tx
        .select()
        .from(offers)
        .where(eq(offers.id, offerId.data))
        .for("update");
      if (!offer) return { kind: "missing" as const };
      if (!["pending", "invalid_needs_revision"].includes(offer.status)) {
        return { kind: "not_open" as const };
      }
      if (offer.expiresAt <= new Date()) {
        await tx.update(offers).set({ status: "expired" }).where(eq(offers.id, offer.id));
        await tx.insert(offerEvents).values({
          offerId: offer.id,
          eventType: "expired",
          oldValues: { status: offer.status },
          newValues: { status: "expired" },
          actorType: "system",
        });
        return { kind: "expired" as const };
      }

      await tx.update(offers).set({
        status: "rejected",
        rejectionReason: parsed.data.reason,
      }).where(eq(offers.id, offer.id));
      await tx.insert(offerEvents).values({
        offerId: offer.id,
        eventType: "rejected",
        oldValues: { status: offer.status },
        newValues: { status: "rejected" },
        reason: parsed.data.reason,
        actorType: "admin",
        actorId: actor.id,
      });
      return { kind: "rejected" as const };
    });
    if (result.kind === "missing") return c.json({ error: "Quote not found." }, 404);
    if (result.kind === "not_open") return c.json({ error: "This quote is no longer open." }, 409);
    if (result.kind === "expired") return c.json({ error: "This quote has expired." }, 410);
    return c.json({ status: "rejected" });
  });
});

// Every farmer account, including ones that have not finished onboarding,
// so the buying team can see who has signed up.
routes.get("/api/admin/farmers", (c) =>
  withVerifiedActor(c, ["admin"], async (db) => {
    const rows = await db
      .select({
        userId: user.id,
        phoneNumber: user.phoneNumber,
        signedUpAt: user.createdAt,
        aadhaarName: farmerProfile.aadhaarName,
        village: farmerProfile.village,
        mandal: farmerProfile.mandal,
        farmSizeAcres: farmerProfile.farmSizeAcres,
        cocoaTreeCount: farmerProfile.cocoaTreeCount,
        onboardedAt: farmerProfile.onboardedAt,
        defaultAddressLabel: farmerAddresses.label,
        defaultAddress: farmerAddresses.address,
        addressCount: sql<number>`(
          select count(*) from ${farmerAddresses} fa
          where fa.farmer_id = ${farmerProfile.id}
        )::int`,
        quoteCount: sql<number>`(
          select count(*) from ${offers} o
          where o.farmer_id = ${farmerProfile.id}
        )::int`,
        dealCount: sql<number>`(
          select count(*) from ${deals} d
          where d.farmer_id = ${farmerProfile.id}
        )::int`,
        lastQuoteAt: sql<string | null>`(
          select max(o.submitted_at) from ${offers} o
          where o.farmer_id = ${farmerProfile.id}
        )`,
      })
      .from(user)
      .leftJoin(farmerProfile, eq(farmerProfile.authUserId, user.id))
      .leftJoin(
        farmerAddresses,
        and(eq(farmerAddresses.farmerId, farmerProfile.id), eq(farmerAddresses.isDefault, true)),
      )
      .where(eq(user.role, "farmer"))
      .orderBy(desc(user.createdAt))
      .limit(500);

    return c.json({ limit: 500, farmers: rows });
  }),
);

// One farmer's profile, saved addresses and full quote/deal history.
// Keyed by user id so farmers who never finished onboarding can be opened too.
routes.get("/api/admin/farmers/:userId", (c) =>
  withVerifiedActor(c, ["admin"], async (db) => {
    const userId = z.string().min(1).max(100).safeParse(c.req.param("userId"));
    if (!userId.success) return c.json({ error: "Invalid farmer ID." }, 400);

    const [farmer] = await db
      .select({
        userId: user.id,
        phoneNumber: user.phoneNumber,
        signedUpAt: user.createdAt,
        profileId: farmerProfile.id,
        aadhaarName: farmerProfile.aadhaarName,
        village: farmerProfile.village,
        mandal: farmerProfile.mandal,
        farmSizeAcres: farmerProfile.farmSizeAcres,
        cocoaTreeCount: farmerProfile.cocoaTreeCount,
        onboardedAt: farmerProfile.onboardedAt,
      })
      .from(user)
      .leftJoin(farmerProfile, eq(farmerProfile.authUserId, user.id))
      .where(and(eq(user.id, userId.data), eq(user.role, "farmer")))
      .limit(1);

    if (!farmer) return c.json({ error: "Farmer not found." }, 404);

    const { profileId, ...profile } = farmer;
    if (!profileId) {
      return c.json({ farmer: profile, addresses: [], quotes: [] });
    }

    const [addresses, rows] = await Promise.all([
      db
        .select({
          id: farmerAddresses.id,
          label: farmerAddresses.label,
          address: farmerAddresses.address,
          isDefault: farmerAddresses.isDefault,
          createdAt: farmerAddresses.createdAt,
        })
        .from(farmerAddresses)
        .where(eq(farmerAddresses.farmerId, profileId))
        .orderBy(desc(farmerAddresses.isDefault), asc(farmerAddresses.createdAt)),
      db
        .select({
          id: offers.id,
          offeredPricePerKg: offers.offeredPricePerKg,
          basePricePerKg: dailyPrices.basePricePerKg,
          quantityKg: offers.quantityKg,
          moisturePercent: offers.moisturePercent,
          beanCountPer100g: offers.beanCountPer100g,
          readyOn: offers.readyOn,
          pickupLocation: offers.pickupLocation,
          status: offers.status,
          rejectionReason: offers.rejectionReason,
          submittedAt: offers.submittedAt,
          expiresAt: offers.expiresAt,
          dealId: deals.id,
          dealStatus: deals.status,
          acceptedAt: deals.acceptedAt,
          dealPickupLocation: deals.pickupLocation,
          pickupScheduledOn: deals.pickupScheduledOn,
          collectedOn: deals.collectedOn,
          collectedWeightKg: deals.collectedWeightKg,
        })
        .from(offers)
        .innerJoin(dailyPrices, eq(offers.dailyPriceId, dailyPrices.id))
        .leftJoin(deals, eq(deals.offerId, offers.id))
        .where(eq(offers.farmerId, profileId))
        .orderBy(desc(offers.submittedAt))
        .limit(200),
    ]);

    // Open quotes are only marked expired in the database when the farmer or
    // the queue next touches them, so report overdue ones as expired here.
    const now = new Date();
    return c.json({
      farmer: profile,
      addresses,
      quotes: rows.map((row) => ({
        ...row,
        status:
          (row.status === "pending" || row.status === "invalid_needs_revision") &&
          row.expiresAt <= now
            ? ("expired" as const)
            : row.status,
        quantityQuintals: kilogramsToQuintals(row.quantityKg),
        collectedWeightQuintals: row.collectedWeightKg
          ? kilogramsToQuintals(row.collectedWeightKg)
          : null,
      })),
    });
  }),
);

const dealQuerySchema = z.object({
  stage: z
    .enum(["needs_location", "to_schedule", "awaiting_collection", "collected", "all"])
    .default("all"),
  q: z.string().trim().max(100).optional(),
});

const awaitingPickup = and(eq(deals.status, "open"), isNull(deals.collectedOn));

// Where a deal is between acceptance and collection. Keep in step with dealStage below.
const dealStageConditions = {
  needs_location: and(awaitingPickup, isNull(deals.pickupLocation)),
  to_schedule: and(awaitingPickup, isNotNull(deals.pickupLocation), isNull(deals.pickupScheduledOn)),
  awaiting_collection: and(
    awaitingPickup,
    isNotNull(deals.pickupLocation),
    isNotNull(deals.pickupScheduledOn),
  ),
  collected: and(ne(deals.status, "cancelled"), isNotNull(deals.collectedOn)),
  all: undefined,
};

// Most urgent first: whoever has waited longest, or is due soonest.
const dealStageOrder = {
  needs_location: [asc(deals.acceptedAt)],
  to_schedule: [asc(deals.readyOn), asc(deals.acceptedAt)],
  awaiting_collection: [asc(deals.pickupScheduledOn), asc(deals.acceptedAt)],
  collected: [desc(deals.collectedOn), desc(deals.acceptedAt)],
  all: [desc(deals.acceptedAt)],
};

function dealStage(
  deal: Pick<
    typeof deals.$inferSelect,
    "status" | "pickupLocation" | "pickupScheduledOn" | "collectedOn"
  >,
) {
  if (deal.status !== "cancelled" && deal.collectedOn) return "collected" as const;
  if (deal.status !== "open") return "closed" as const;
  if (!deal.pickupLocation) return "needs_location" as const;
  return deal.pickupScheduledOn ? ("awaiting_collection" as const) : ("to_schedule" as const);
}

function countDealsWhere(condition: ReturnType<typeof and>) {
  return sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
}

routes.get("/api/admin/deals", async (c) => {
  const parsed = dealQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return c.json({ error: "Invalid deal filters." }, 400);
  const { stage, q } = parsed.data;

  return withVerifiedActor(c, ["admin"], async (db) => {
    const rows = await db
      .select({
        id: deals.id,
        offerId: deals.offerId,
        farmerUserId: user.id,
        farmerPhoneNumber: user.phoneNumber,
        farmerName: farmerProfile.aadhaarName,
        farmerVillage: farmerProfile.village,
        farmerMandal: farmerProfile.mandal,
        farmerFarmSizeAcres: farmerProfile.farmSizeAcres,
        farmerCocoaTreeCount: farmerProfile.cocoaTreeCount,
        offeredPricePerKg: deals.offeredPricePerKg,
        quantityKg: deals.quantityKg,
        moisturePercent: deals.moisturePercent,
        beanCountPer100g: deals.beanCountPer100g,
        readyOn: deals.readyOn,
        pickupLocation: deals.pickupLocation,
        pickupScheduledOn: deals.pickupScheduledOn,
        collectedOn: deals.collectedOn,
        collectedWeightKg: deals.collectedWeightKg,
        status: deals.status,
        acceptedAt: deals.acceptedAt,
        // Every matching deal, counted before the limit applies.
        matchingTotal: sql<number>`count(*) over()`.mapWith(Number),
      })
      .from(deals)
      .innerJoin(farmerProfile, eq(deals.farmerId, farmerProfile.id))
      .innerJoin(user, eq(farmerProfile.authUserId, user.id))
      .where(and(dealStageConditions[stage], q ? farmerSearchCondition(q) : undefined))
      .orderBy(...dealStageOrder[stage], deals.id)
      .limit(100);

    // Every deal per stage regardless of search, for the tabs, and pickups due for the Today page.
    const businessDate = getBusinessDate();
    const { awaiting_collection: awaitingCollection } = dealStageConditions;
    const [{ pickupsOverdue, pickupsToday, ...counts }] = await db
      .select({
        needs_location: countDealsWhere(dealStageConditions.needs_location),
        to_schedule: countDealsWhere(dealStageConditions.to_schedule),
        awaiting_collection: countDealsWhere(dealStageConditions.awaiting_collection),
        collected: countDealsWhere(dealStageConditions.collected),
        all: count(),
        pickupsOverdue: countDealsWhere(and(awaitingCollection, lt(deals.pickupScheduledOn, businessDate))),
        pickupsToday: countDealsWhere(and(awaitingCollection, eq(deals.pickupScheduledOn, businessDate))),
      })
      .from(deals);

    return c.json({
      limit: 100,
      total: rows[0]?.matchingTotal ?? 0,
      counts,
      pickupsDue: { overdue: pickupsOverdue, today: pickupsToday },
      // Lets the admin page mark overdue pickups by India's date, not the computer's.
      businessDate,
      deals: rows.map(({ matchingTotal, ...deal }) => ({
        ...deal,
        stage: dealStage(deal),
        quantityQuintals: kilogramsToQuintals(deal.quantityKg),
        collectedWeightQuintals: deal.collectedWeightKg
          ? kilogramsToQuintals(deal.collectedWeightKg)
          : null,
      })),
    });
  });
});

routes.post("/api/admin/deals/:dealId/pickup-date", async (c) => {
  const dealId = z.string().uuid().safeParse(c.req.param("dealId"));
  if (!dealId.success) return c.json({ error: "Invalid deal ID." }, 400);

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Request body must be valid JSON." }, 400);
  }
  const parsed = z.object({ pickupScheduledOn: calendarDateQuery }).safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Enter a valid pickup date in DD-MM-YYYY format." }, 400);
  }

  return withVerifiedActor(c, ["admin"], async (db, actor) => {
    const result = await db.transaction(async (tx) => {
      const [deal] = await tx
        .select({
          id: deals.id,
          offerId: deals.offerId,
          status: deals.status,
          pickupLocation: deals.pickupLocation,
          pickupScheduledOn: deals.pickupScheduledOn,
        })
        .from(deals)
        .where(eq(deals.id, dealId.data))
        .for("update");
      if (!deal) return { kind: "missing" as const };
      if (deal.status !== "open") return { kind: "closed" as const };
      if (!deal.pickupLocation) return { kind: "location_missing" as const };

      const now = new Date();
      await tx.update(deals).set({
        pickupScheduledOn: parsed.data.pickupScheduledOn,
        pickupScheduledAt: now,
        pickupScheduledBy: actor.id,
        updatedAt: now,
      }).where(eq(deals.id, deal.id));
      await tx.insert(offerEvents).values({
        offerId: deal.offerId,
        eventType: deal.pickupScheduledOn ? "pickup_date_updated" : "pickup_date_scheduled",
        oldValues: { pickupScheduledOn: deal.pickupScheduledOn },
        newValues: { pickupScheduledOn: parsed.data.pickupScheduledOn },
        actorType: "admin",
        actorId: actor.id,
      });
      return { kind: "saved" as const };
    });

    if (result.kind === "missing") return c.json({ error: "Deal not found." }, 404);
    if (result.kind === "closed") return c.json({ error: "Pickup dates can only be changed for open deals." }, 409);
    if (result.kind === "location_missing") {
      return c.json({ error: "Ask the farmer to provide a pickup location before scheduling the driver." }, 409);
    }
    return c.json({ pickupScheduledOn: parsed.data.pickupScheduledOn });
  });
});

routes.post("/api/admin/deals/:dealId/collection", async (c) => {
  const dealId = z.string().uuid().safeParse(c.req.param("dealId"));
  if (!dealId.success) return c.json({ error: "Invalid deal ID." }, 400);

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Request body must be valid JSON." }, 400);
  }
  const parsed = recordCollectionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Enter a valid collection date and weight." },
      400,
    );
  }
  // ISO dates compare correctly as strings, so this is a plain calendar comparison.
  if (parsed.data.collectedOn > getBusinessDate()) {
    return c.json({ error: "The collection date cannot be in the future." }, 400);
  }
  const collectedWeightKg = quantityToKilograms(parsed.data.quantity, parsed.data.quantityUnit);

  return withVerifiedActor(c, ["admin"], async (db, actor) => {
    const result = await db.transaction(async (tx) => {
      const [deal] = await tx
        .select({
          id: deals.id,
          offerId: deals.offerId,
          status: deals.status,
          pickupLocation: deals.pickupLocation,
          collectedOn: deals.collectedOn,
          collectedWeightKg: deals.collectedWeightKg,
        })
        .from(deals)
        .where(eq(deals.id, dealId.data))
        .for("update");
      if (!deal) return { kind: "missing" as const };
      if (deal.status !== "open") return { kind: "closed" as const };
      if (!deal.pickupLocation) return { kind: "location_missing" as const };

      const now = new Date();
      // Status stays "open": inspection, partial acceptance, and payment come after collection.
      await tx.update(deals).set({
        collectedOn: parsed.data.collectedOn,
        collectedWeightKg,
        collectionRecordedAt: now,
        collectionRecordedBy: actor.id,
        updatedAt: now,
      }).where(eq(deals.id, deal.id));
      await tx.insert(offerEvents).values({
        offerId: deal.offerId,
        eventType: deal.collectedOn ? "pickup_collection_updated" : "pickup_collected",
        oldValues: {
          collectedOn: deal.collectedOn,
          collectedWeightKg: deal.collectedWeightKg,
        },
        newValues: {
          collectedOn: parsed.data.collectedOn,
          collectedWeightKg,
          enteredQuantity: parsed.data.quantity,
          enteredUnit: parsed.data.quantityUnit,
        },
        actorType: "admin",
        actorId: actor.id,
      });
      return { kind: "saved" as const };
    });

    if (result.kind === "missing") return c.json({ error: "Deal not found." }, 404);
    if (result.kind === "closed") {
      return c.json({ error: "Collections can only be recorded for open deals." }, 409);
    }
    if (result.kind === "location_missing") {
      return c.json({ error: "This deal has no pickup location yet, so a collection cannot be recorded." }, 409);
    }
    return c.json({
      collectedOn: parsed.data.collectedOn,
      collectedWeightKg,
      collectedWeightQuintals: kilogramsToQuintals(collectedWeightKg),
    });
  });
});

export default routes;
