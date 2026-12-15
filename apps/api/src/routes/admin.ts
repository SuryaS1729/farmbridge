import { and, asc, count, desc, eq, gte, gt, ilike, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import {
  dailyPrices,
  dealDispatches,
  dealPayments,
  deals,
  farmerBankDetailEvents,
  farmerBankDetails,
  farmerAddresses,
  farmerProfile,
  offerEvents,
  offers,
  pickupRescheduleRequests,
  priceRevisions,
  user,
} from "../db/schema";
import { resolveAvatarUrl } from "../lib/avatars";
import { getBusinessDate } from "../lib/business-date";
import { activePaidPaise, fromPaise, paidTotalsByDeal, payablePaise, paymentSummary, toPaise } from "../lib/deal-payments";
import { activeDispatchesByDeal, toAdminDispatchSummary } from "../lib/driver-dispatch";
import { latestRescheduleRequestsByDeal, toRescheduleSummary } from "../lib/pickup-reschedule";
import { rateLimit } from "../lib/rate-limit";
import { withVerifiedActor } from "../lib/with-verified-actor";
import { recordInspectionSchema, recordPaymentSchema, voidPaymentSchema } from "../validation/payments";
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
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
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

routes.post(
  "/api/admin/claim",
  rateLimit({ keyPrefix: "admin-claim", maxRequests: 10, windowMs: 60_000 }),
  (c) =>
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
        farmerImage: user.image,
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
      .limit(filters.limit)
      .offset(filters.offset);

    // Open quotes per status regardless of search and filters, for the tabs and the menu.
    const statusCounts = await db
      .select({ status: offers.status, count: count() })
      .from(offers)
      .where(and(inArray(offers.status, statusesByFilter.open), gt(offers.expiresAt, now)))
      .groupBy(offers.status);
    const countFor = (status: (typeof statusesByFilter.open)[number]) =>
      statusCounts.find((row) => row.status === status)?.count ?? 0;

    const total = rows[0]?.matchingTotal ?? 0;

    return c.json({
      status: filters.status,
      limit: filters.limit,
      offset: filters.offset,
      total,
      hasMore: filters.offset + rows.length < total,
      counts: {
        pending: countFor("pending"),
        invalid_needs_revision: countFor("invalid_needs_revision"),
      },
      offers: rows.map(({ matchingTotal, farmerImage, ...offer }) => ({
        ...offer,
        farmerAvatarUrl: resolveAvatarUrl(c.env, farmerImage),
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
          pickupLatitude: offer.pickupLatitude,
          pickupLongitude: offer.pickupLongitude,
          pickupMapsUrl: offer.pickupMapsUrl,
          bankDetailId: offer.bankDetailId,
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

const farmersQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  onboarding: z.enum(["all", "completed", "pending"]).default("all"),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

// Every farmer account, including ones that have not finished onboarding,
// so the buying team can see who has signed up.
routes.get("/api/admin/farmers", async (c) => {
  const parsed = farmersQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return c.json({ error: "Invalid farmer filters." }, 400);
  const { q, onboarding, limit, offset } = parsed.data;

  return withVerifiedActor(c, ["admin"], async (db) => {
    const conditions = [
      eq(user.role, "farmer"),
      q ? farmerSearchCondition(q) : undefined,
      onboarding === "completed"
        ? isNotNull(farmerProfile.onboardedAt)
        : onboarding === "pending"
          ? isNull(farmerProfile.onboardedAt)
          : undefined,
    ];

    const rows = await db
      .select({
        userId: user.id,
        phoneNumber: user.phoneNumber,
        image: user.image,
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
        matchingTotal: sql<number>`count(*) over()`.mapWith(Number),
      })
      .from(user)
      .leftJoin(farmerProfile, eq(farmerProfile.authUserId, user.id))
      .leftJoin(
        farmerAddresses,
        and(eq(farmerAddresses.farmerId, farmerProfile.id), eq(farmerAddresses.isDefault, true)),
      )
      .where(and(...conditions))
      .orderBy(desc(user.createdAt), user.id)
      .limit(limit)
      .offset(offset);

    const total = rows[0]?.matchingTotal ?? 0;

    return c.json({
      limit,
      offset,
      total,
      hasMore: offset + rows.length < total,
      farmers: rows.map(({ matchingTotal, image, ...farmer }) => ({
        ...farmer,
        avatarUrl: resolveAvatarUrl(c.env, image),
      })),
    });
  });
});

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
        image: user.image,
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

    const { profileId, image, ...rest } = farmer;
    const profile = { ...rest, avatarUrl: resolveAvatarUrl(c.env, image) };
    if (!profileId) {
      return c.json({ farmer: profile, addresses: [], quotes: [] });
    }

    const [addresses, rows] = await Promise.all([
      db
        .select({
          id: farmerAddresses.id,
          label: farmerAddresses.label,
          address: farmerAddresses.address,
          latitude: farmerAddresses.latitude,
          longitude: farmerAddresses.longitude,
          mapsUrl: farmerAddresses.mapsUrl,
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
          acceptedWeightKg: deals.acceptedWeightKg,
        })
        .from(offers)
        .innerJoin(dailyPrices, eq(offers.dailyPriceId, dailyPrices.id))
        .leftJoin(deals, eq(deals.offerId, offers.id))
        .where(eq(offers.farmerId, profileId))
        .orderBy(desc(offers.submittedAt))
        .limit(200),
    ]);

    const dealIds = rows.map((row) => row.dealId).filter((id): id is string => Boolean(id));
    const paidTotals = await paidTotalsByDeal(db, dealIds);

    // Open quotes are only marked expired in the database when the farmer or
    // the queue next touches them, so report overdue ones as expired here.
    const now = new Date();
    return c.json({
      farmer: profile,
      addresses,
      quotes: rows.map((row) => {
        const pay = row.dealId
          ? paymentSummary(
              { acceptedWeightKg: row.acceptedWeightKg, offeredPricePerKg: row.offeredPricePerKg },
              paidTotals.get(row.dealId),
            )
          : null;
        return {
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
          acceptedWeightQuintals: row.acceptedWeightKg
            ? kilogramsToQuintals(row.acceptedWeightKg)
            : null,
          payableAmount: pay?.payableAmount ?? null,
          paidAmount: pay?.paidAmount ?? null,
          outstandingAmount: pay?.outstandingAmount ?? null,
          paymentStatus: pay?.paymentStatus ?? null,
        };
      }),
    });
  }),
);

const dealQuerySchema = z.object({
  stage: z
    .enum([
      "active",
      "prep",
      "needs_location",
      "to_schedule",
      "awaiting_collection",
      "collected",
      "to_inspect",
      "awaiting_payment",
      "completed",
      "cancelled",
      "closed",
      "all",
    ])
    .default("all"),
  due: z.enum(["overdue", "today"]).optional(),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const awaitingPickup = and(eq(deals.status, "open"), isNull(deals.collectedOn));

// Where a deal is between acceptance and collection. Keep in step with dealStage below.
const dealStageConditions = {
  active: eq(deals.status, "open"),
  prep: and(awaitingPickup, isNull(deals.pickupScheduledOn)),
  needs_location: and(awaitingPickup, isNull(deals.pickupLocation)),
  to_schedule: and(awaitingPickup, isNotNull(deals.pickupLocation), isNull(deals.pickupScheduledOn)),
  awaiting_collection: and(
    awaitingPickup,
    isNotNull(deals.pickupLocation),
    isNotNull(deals.pickupScheduledOn),
  ),
  collected: and(ne(deals.status, "cancelled"), isNotNull(deals.collectedOn)),
  // After collection: inspect, then pay until the deal completes itself.
  to_inspect: and(eq(deals.status, "open"), isNotNull(deals.collectedOn), isNull(deals.acceptedWeightKg)),
  awaiting_payment: and(eq(deals.status, "open"), isNotNull(deals.acceptedWeightKg)),
  completed: eq(deals.status, "completed"),
  cancelled: eq(deals.status, "cancelled"),
  closed: ne(deals.status, "open"),
  all: undefined,
};

// Most urgent first: whoever has waited longest, or is due soonest.
const dealStageOrder = {
  active: [asc(deals.pickupScheduledOn), asc(deals.acceptedAt)],
  prep: [asc(deals.readyOn), asc(deals.acceptedAt)],
  needs_location: [asc(deals.acceptedAt)],
  to_schedule: [asc(deals.readyOn), asc(deals.acceptedAt)],
  awaiting_collection: [asc(deals.pickupScheduledOn), asc(deals.acceptedAt)],
  collected: [desc(deals.collectedOn), desc(deals.acceptedAt)],
  to_inspect: [asc(deals.collectedOn), asc(deals.acceptedAt)],
  awaiting_payment: [asc(deals.inspectedAt), asc(deals.acceptedAt)],
  completed: [desc(deals.updatedAt), desc(deals.acceptedAt)],
  cancelled: [desc(deals.updatedAt), desc(deals.acceptedAt)],
  closed: [desc(deals.updatedAt), desc(deals.acceptedAt)],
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

const adminDealSelect = {
  id: deals.id,
  offerId: deals.offerId,
  farmerUserId: user.id,
  farmerPhoneNumber: user.phoneNumber,
  farmerImage: user.image,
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
  pickupLatitude: deals.pickupLatitude,
  pickupLongitude: deals.pickupLongitude,
  pickupMapsUrl: deals.pickupMapsUrl,
  pickupScheduledOn: deals.pickupScheduledOn,
  collectedOn: deals.collectedOn,
  collectedWeightKg: deals.collectedWeightKg,
  acceptedWeightKg: deals.acceptedWeightKg,
  inspectionNotes: deals.inspectionNotes,
  inspectedAt: deals.inspectedAt,
  // Which account the admin pays into; the full number is revealed separately.
  bankDetailId: deals.bankDetailId,
  bankAccountLabel: farmerBankDetails.label,
  bankAccountLast4: farmerBankDetails.accountNumberLast4,
  status: deals.status,
  acceptedAt: deals.acceptedAt,
};

async function attachDealPayments<
  T extends {
    id: string;
    farmerImage: string | null;
    status: "open" | "completed" | "cancelled";
    pickupLocation: string | null;
    pickupLatitude: string | null;
    pickupLongitude: string | null;
    pickupMapsUrl: string | null;
    pickupScheduledOn: string | null;
    collectedOn: string | null;
    quantityKg: string;
    collectedWeightKg: string | null;
    acceptedWeightKg: string | null;
    offeredPricePerKg: string;
  },
>(db: Parameters<typeof paidTotalsByDeal>[0], env: CloudflareBindings, rows: T[]) {
  const dealIds = rows.map((row) => row.id);
  const [paidTotals, paymentRows, dispatchesByDeal, reschedulesByDeal] = await Promise.all([
    paidTotalsByDeal(db, dealIds),
    dealIds.length === 0
      ? Promise.resolve([])
      : db
          .select({
            id: dealPayments.id,
            dealId: dealPayments.dealId,
            amount: dealPayments.amount,
            paidOn: dealPayments.paidOn,
            method: dealPayments.method,
            reference: dealPayments.reference,
            note: dealPayments.note,
            recordedAt: dealPayments.recordedAt,
            voidedAt: dealPayments.voidedAt,
            voidReason: dealPayments.voidReason,
          })
          .from(dealPayments)
          .where(inArray(dealPayments.dealId, dealIds))
          .orderBy(desc(dealPayments.paidOn), desc(dealPayments.recordedAt)),
    activeDispatchesByDeal(db, dealIds),
    latestRescheduleRequestsByDeal(db, dealIds),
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
  return rows.map(({ farmerImage, ...deal }) => ({
    ...deal,
    farmerAvatarUrl: resolveAvatarUrl(env, farmerImage),
    stage: dealStage(deal),
    quantityQuintals: kilogramsToQuintals(deal.quantityKg),
    collectedWeightQuintals: deal.collectedWeightKg
      ? kilogramsToQuintals(deal.collectedWeightKg)
      : null,
    acceptedWeightQuintals: deal.acceptedWeightKg
      ? kilogramsToQuintals(deal.acceptedWeightKg)
      : null,
    dispatch: toAdminDispatchSummary(dispatchesByDeal.get(deal.id), deal, env),
    rescheduleRequest: toRescheduleSummary(reschedulesByDeal.get(deal.id)),
    ...paymentSummary(deal, paidTotals.get(deal.id)),
    payments: paymentsByDeal.get(deal.id) ?? [],
  }));
}

routes.get("/api/admin/deals", async (c) => {
  const parsed = dealQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return c.json({ error: "Invalid deal filters." }, 400);
  const { stage, due, q, limit, offset } = parsed.data;

  return withVerifiedActor(c, ["admin"], async (db) => {
    const businessDate = getBusinessDate();
    const dueCondition =
      due === "overdue"
        ? and(dealStageConditions.awaiting_collection, lt(deals.pickupScheduledOn, businessDate))
        : due === "today"
          ? and(dealStageConditions.awaiting_collection, eq(deals.pickupScheduledOn, businessDate))
          : undefined;

    const rows = await db
      .select({
        ...adminDealSelect,
        // Every matching deal, counted before the limit applies.
        matchingTotal: sql<number>`count(*) over()`.mapWith(Number),
      })
      .from(deals)
      .innerJoin(farmerProfile, eq(deals.farmerId, farmerProfile.id))
      .innerJoin(user, eq(farmerProfile.authUserId, user.id))
      .leftJoin(farmerBankDetails, eq(farmerBankDetails.id, deals.bankDetailId))
      .where(and(dealStageConditions[stage], dueCondition, q ? farmerSearchCondition(q) : undefined))
      .orderBy(...dealStageOrder[stage], deals.id)
      .limit(limit)
      .offset(offset);

    // Every deal per stage regardless of search, for the views, and pickups due for the Today page.
    const { awaiting_collection: awaitingCollection } = dealStageConditions;
    const [{ pickupsOverdue, pickupsToday, ...counts }] = await db
      .select({
        active: countDealsWhere(dealStageConditions.active),
        prep: countDealsWhere(dealStageConditions.prep),
        needs_location: countDealsWhere(dealStageConditions.needs_location),
        to_schedule: countDealsWhere(dealStageConditions.to_schedule),
        awaiting_collection: countDealsWhere(dealStageConditions.awaiting_collection),
        collected: countDealsWhere(dealStageConditions.collected),
        to_inspect: countDealsWhere(dealStageConditions.to_inspect),
        awaiting_payment: countDealsWhere(dealStageConditions.awaiting_payment),
        completed: countDealsWhere(dealStageConditions.completed),
        cancelled: countDealsWhere(dealStageConditions.cancelled),
        closed: countDealsWhere(dealStageConditions.closed),
        all: count(),
        pickupsOverdue: countDealsWhere(and(awaitingCollection, lt(deals.pickupScheduledOn, businessDate))),
        pickupsToday: countDealsWhere(and(awaitingCollection, eq(deals.pickupScheduledOn, businessDate))),
      })
      .from(deals);

    const total = rows[0]?.matchingTotal ?? 0;
    const dealItems = await attachDealPayments(
      db,
      c.env,
      rows.map(({ matchingTotal: _matchingTotal, ...deal }) => deal),
    );

    return c.json({
      limit,
      offset,
      total,
      hasMore: offset + rows.length < total,
      counts,
      pickupsDue: { overdue: pickupsOverdue, today: pickupsToday },
      // Lets the admin page mark overdue pickups by India's date, not the computer's.
      businessDate,
      deals: dealItems,
    });
  });
});

routes.get("/api/admin/deals/:dealId", (c) =>
  withVerifiedActor(c, ["admin"], async (db) => {
    const dealId = z.string().uuid().safeParse(c.req.param("dealId"));
    if (!dealId.success) return c.json({ error: "Invalid deal ID." }, 400);

    const rows = await db
      .select(adminDealSelect)
      .from(deals)
      .innerJoin(farmerProfile, eq(deals.farmerId, farmerProfile.id))
      .innerJoin(user, eq(farmerProfile.authUserId, user.id))
      .leftJoin(farmerBankDetails, eq(farmerBankDetails.id, deals.bankDetailId))
      .where(eq(deals.id, dealId.data))
      .limit(1);

    if (rows.length === 0) return c.json({ error: "Deal not found." }, 404);
    const [deal] = await attachDealPayments(db, c.env, rows);

    return c.json({ businessDate: getBusinessDate(), deal });
  }),
);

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
    return c.json({ error: "Enter a valid pickup date (YYYY-MM-DD)." }, 400);
  }
  if (parsed.data.pickupScheduledOn < getBusinessDate()) {
    return c.json({ error: "The pickup date cannot be in the past." }, 400);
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
          collectedOn: deals.collectedOn,
        })
        .from(deals)
        .where(eq(deals.id, dealId.data))
        .for("update");
      if (!deal) return { kind: "missing" as const };
      if (deal.status !== "open") return { kind: "closed" as const };
      if (deal.collectedOn) return { kind: "collected" as const };
      if (!deal.pickupLocation) return { kind: "location_missing" as const };

      const now = new Date();
      await tx.update(deals).set({
        pickupScheduledOn: parsed.data.pickupScheduledOn,
        pickupScheduledAt: now,
        pickupScheduledBy: actor.id,
        updatedAt: now,
      }).where(eq(deals.id, deal.id));

      // Resolve any pending farmer reschedule request if the admin sets a new date directly.
      const [pendingReq] = await tx
        .select()
        .from(pickupRescheduleRequests)
        .where(
          and(
            eq(pickupRescheduleRequests.dealId, deal.id),
            eq(pickupRescheduleRequests.status, "pending"),
          ),
        )
        .limit(1);
      if (pendingReq) {
        await tx
          .update(pickupRescheduleRequests)
          .set({
            status: "approved",
            approvedPickupDate: parsed.data.pickupScheduledOn,
            adminNote:
              parsed.data.pickupScheduledOn === pendingReq.requestedPickupDate
                ? null
                : "Pickup date updated by admin.",
            decidedBy: actor.id,
            decidedAt: now,
            updatedAt: now,
          })
          .where(eq(pickupRescheduleRequests.id, pendingReq.id));
      }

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
    if (result.kind === "collected") {
      return c.json({ error: "This deal has already been collected, so the pickup date can no longer be changed." }, 409);
    }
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
          acceptedWeightKg: deals.acceptedWeightKg,
        })
        .from(deals)
        .where(eq(deals.id, dealId.data))
        .for("update");
      if (!deal) return { kind: "missing" as const };
      if (deal.status !== "open") return { kind: "closed" as const };
      if (!deal.pickupLocation) return { kind: "location_missing" as const };
      // The accepted weight and amount owed rest on the collected weight; it can't move under them.
      if (deal.acceptedWeightKg) return { kind: "inspected" as const };

      const now = new Date();
      // Status stays "open": inspection, partial acceptance, and payment come after collection.
      await tx.update(deals).set({
        collectedOn: parsed.data.collectedOn,
        collectedWeightKg,
        collectionRecordedAt: now,
        collectionRecordedBy: actor.id,
        updatedAt: now,
      }).where(eq(deals.id, deal.id));
      await tx
        .update(dealDispatches)
        .set({ status: "completed", endedAt: now, updatedAt: now })
        .where(and(eq(dealDispatches.dealId, deal.id), eq(dealDispatches.status, "active")));
      await tx
        .update(pickupRescheduleRequests)
        .set({ status: "cancelled", decidedBy: actor.id, decidedAt: now, updatedAt: now })
        .where(
          and(
            eq(pickupRescheduleRequests.dealId, deal.id),
            eq(pickupRescheduleRequests.status, "pending"),
          ),
        );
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
    if (result.kind === "inspected") {
      return c.json({ error: "This deal has already been inspected, so the collection can no longer be changed." }, 409);
    }
    return c.json({
      collectedOn: parsed.data.collectedOn,
      collectedWeightKg,
      collectedWeightQuintals: kilogramsToQuintals(collectedWeightKg),
    });
  });
});

/** Reads a JSON body, or null when it isn't valid JSON. */
async function readJson(c: { req: { json: () => Promise<unknown> } }) {
  try {
    return { ok: true as const, body: await c.req.json() };
  } catch {
    return { ok: false as const };
  }
}

routes.post("/api/admin/deals/:dealId/inspection", async (c) => {
  const dealId = z.string().uuid().safeParse(c.req.param("dealId"));
  if (!dealId.success) return c.json({ error: "Invalid deal ID." }, 400);
  const json = await readJson(c);
  if (!json.ok) return c.json({ error: "Request body must be valid JSON." }, 400);
  const parsed = recordInspectionSchema.safeParse(json.body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Enter a valid accepted weight." }, 400);
  }
  const acceptedWeightKg = quantityToKilograms(parsed.data.quantity, parsed.data.quantityUnit);
  const inspectionNotes = parsed.data.notes ?? null;

  return withVerifiedActor(c, ["admin"], async (db, actor) => {
    const result = await db.transaction(async (tx) => {
      const [deal] = await tx
        .select({
          id: deals.id,
          offerId: deals.offerId,
          status: deals.status,
          offeredPricePerKg: deals.offeredPricePerKg,
          collectedWeightKg: deals.collectedWeightKg,
          acceptedWeightKg: deals.acceptedWeightKg,
          inspectionNotes: deals.inspectionNotes,
        })
        .from(deals)
        .where(eq(deals.id, dealId.data))
        .for("update");
      if (!deal) return { kind: "missing" as const };
      if (deal.status !== "open") return { kind: "closed" as const };
      if (!deal.collectedWeightKg) return { kind: "not_collected" as const };
      // Compare in grams, exactly, not as floats.
      const grams = (kg: string) => BigInt(quantityToKilograms(kg, "kg").replace(".", ""));
      if (grams(acceptedWeightKg) > grams(deal.collectedWeightKg)) {
        return { kind: "too_much" as const, collectedWeightKg: deal.collectedWeightKg };
      }
      // Once money has gone out against the amount owed, that amount can't change under it.
      if ((await activePaidPaise(tx, deal.id)) > 0n) return { kind: "paid" as const };

      const now = new Date();
      await tx.update(deals).set({
        acceptedWeightKg,
        inspectionNotes,
        inspectedAt: now,
        inspectedBy: actor.id,
        updatedAt: now,
      }).where(eq(deals.id, deal.id));
      await tx.insert(offerEvents).values({
        offerId: deal.offerId,
        eventType: deal.acceptedWeightKg ? "inspection_updated" : "inspection_recorded",
        oldValues: { acceptedWeightKg: deal.acceptedWeightKg, inspectionNotes: deal.inspectionNotes },
        newValues: {
          acceptedWeightKg,
          inspectionNotes,
          enteredQuantity: parsed.data.quantity,
          enteredUnit: parsed.data.quantityUnit,
        },
        actorType: "admin",
        actorId: actor.id,
      });
      return { kind: "saved" as const, payable: payablePaise(acceptedWeightKg, deal.offeredPricePerKg) };
    });

    if (result.kind === "missing") return c.json({ error: "Deal not found." }, 404);
    if (result.kind === "closed") {
      return c.json({ error: "Inspections can only be recorded for open deals." }, 409);
    }
    if (result.kind === "not_collected") {
      return c.json({ error: "Record the collection before the inspection." }, 409);
    }
    if (result.kind === "too_much") {
      return c.json({
        error: `The accepted weight can't be more than the collected weight (${kilogramsToQuintals(result.collectedWeightKg)} quintals).`,
      }, 400);
    }
    if (result.kind === "paid") {
      return c.json({ error: "Payments are already recorded for this deal. Void them before changing the inspection." }, 409);
    }
    return c.json({
      acceptedWeightKg,
      acceptedWeightQuintals: kilogramsToQuintals(acceptedWeightKg),
      inspectionNotes,
      payableAmount: fromPaise(result.payable),
    });
  });
});

routes.post("/api/admin/deals/:dealId/payments", async (c) => {
  const dealId = z.string().uuid().safeParse(c.req.param("dealId"));
  if (!dealId.success) return c.json({ error: "Invalid deal ID." }, 400);
  const json = await readJson(c);
  if (!json.ok) return c.json({ error: "Request body must be valid JSON." }, 400);
  const parsed = recordPaymentSchema.safeParse(json.body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Enter valid payment details." }, 400);
  }
  const payment = parsed.data;
  // ISO dates compare correctly as strings.
  if (payment.paidOn > getBusinessDate()) {
    return c.json({ error: "The payment date cannot be in the future." }, 400);
  }

  return withVerifiedActor(c, ["admin"], async (db, actor) => {
    const result = await db.transaction(async (tx) => {
      // Locking the deal row puts payments for one deal in a queue, so two at once can't overpay it.
      const [deal] = await tx
        .select({
          id: deals.id,
          offerId: deals.offerId,
          status: deals.status,
          offeredPricePerKg: deals.offeredPricePerKg,
          collectedOn: deals.collectedOn,
          acceptedWeightKg: deals.acceptedWeightKg,
        })
        .from(deals)
        .where(eq(deals.id, dealId.data))
        .for("update");
      if (!deal) return { kind: "missing" as const };
      if (deal.status === "completed") return { kind: "fully_paid" as const };
      if (deal.status !== "open") return { kind: "closed" as const };
      if (!deal.acceptedWeightKg || !deal.collectedOn) return { kind: "not_inspected" as const };
      if (payment.paidOn < deal.collectedOn) {
        return { kind: "before_collection" as const, collectedOn: deal.collectedOn };
      }

      const payable = payablePaise(deal.acceptedWeightKg, deal.offeredPricePerKg);
      const paidBefore = await activePaidPaise(tx, deal.id);
      const amount = toPaise(payment.amount);
      const outstanding = payable - paidBefore;
      if (amount > outstanding) return { kind: "too_much" as const, outstanding };

      const [saved] = await tx
        .insert(dealPayments)
        .values({
          dealId: deal.id,
          amount: fromPaise(amount),
          paidOn: payment.paidOn,
          method: payment.method,
          reference: payment.reference ?? null,
          note: payment.note ?? null,
          recordedBy: actor.id,
        })
        .returning({
          id: dealPayments.id,
          amount: dealPayments.amount,
          paidOn: dealPayments.paidOn,
          method: dealPayments.method,
          reference: dealPayments.reference,
          note: dealPayments.note,
          recordedAt: dealPayments.recordedAt,
        });
      await tx.insert(offerEvents).values({
        offerId: deal.offerId,
        eventType: "payment_recorded",
        newValues: {
          paymentId: saved.id,
          amount: saved.amount,
          paidOn: saved.paidOn,
          method: saved.method,
          reference: saved.reference,
        },
        actorType: "admin",
        actorId: actor.id,
      });

      const paid = paidBefore + amount;
      const completed = paid === payable;
      if (completed) {
        await tx.update(deals).set({ status: "completed", updatedAt: new Date() }).where(eq(deals.id, deal.id));
        await tx.insert(offerEvents).values({
          offerId: deal.offerId,
          eventType: "deal_completed",
          oldValues: { status: "open" },
          newValues: { status: "completed" },
          reason: "Fully paid.",
          actorType: "system",
        });
      }
      return {
        kind: "saved" as const,
        payment: saved,
        dealStatus: completed ? ("completed" as const) : ("open" as const),
        summary: paymentSummary(deal, fromPaise(paid)),
      };
    });

    if (result.kind === "missing") return c.json({ error: "Deal not found." }, 404);
    if (result.kind === "fully_paid") return c.json({ error: "This deal is already fully paid." }, 409);
    if (result.kind === "closed") return c.json({ error: "Payments can only be recorded for open deals." }, 409);
    if (result.kind === "not_inspected") {
      return c.json({ error: "Record the inspection first, so the amount owed is known." }, 409);
    }
    if (result.kind === "before_collection") {
      return c.json({ error: "The payment date cannot be before the collection date." }, 400);
    }
    if (result.kind === "too_much") {
      return c.json({
        error: `That is more than the balance still owed (₹${fromPaise(result.outstanding)}).`,
        outstandingAmount: fromPaise(result.outstanding),
      }, 400);
    }
    return c.json({ payment: result.payment, dealStatus: result.dealStatus, ...result.summary }, 201);
  });
});

routes.post("/api/admin/deals/:dealId/payments/:paymentId/void", async (c) => {
  const ids = z
    .object({ dealId: z.string().uuid(), paymentId: z.string().uuid() })
    .safeParse({ dealId: c.req.param("dealId"), paymentId: c.req.param("paymentId") });
  if (!ids.success) return c.json({ error: "Invalid deal or payment ID." }, 400);
  const json = await readJson(c);
  if (!json.ok) return c.json({ error: "Request body must be valid JSON." }, 400);
  const parsed = voidPaymentSchema.safeParse(json.body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Say why this payment is being voided." }, 400);
  }
  const { reason } = parsed.data;

  return withVerifiedActor(c, ["admin"], async (db, actor) => {
    const result = await db.transaction(async (tx) => {
      const [deal] = await tx
        .select({
          id: deals.id,
          offerId: deals.offerId,
          status: deals.status,
          offeredPricePerKg: deals.offeredPricePerKg,
          acceptedWeightKg: deals.acceptedWeightKg,
        })
        .from(deals)
        .where(eq(deals.id, ids.data.dealId))
        .for("update");
      if (!deal) return { kind: "missing" as const };
      if (deal.status === "cancelled") return { kind: "closed" as const };

      const now = new Date();
      const [voided] = await tx
        .update(dealPayments)
        .set({ voidedAt: now, voidedBy: actor.id, voidReason: reason })
        .where(and(
          eq(dealPayments.id, ids.data.paymentId),
          eq(dealPayments.dealId, deal.id),
          isNull(dealPayments.voidedAt),
        ))
        .returning({ id: dealPayments.id, amount: dealPayments.amount });
      if (!voided) return { kind: "payment_missing" as const };

      await tx.insert(offerEvents).values({
        offerId: deal.offerId,
        eventType: "payment_voided",
        oldValues: { paymentId: voided.id, amount: voided.amount },
        reason,
        actorType: "admin",
        actorId: actor.id,
      });
      // Money is owed again, so the deal is no longer complete.
      if (deal.status === "completed") {
        await tx.update(deals).set({ status: "open", updatedAt: now }).where(eq(deals.id, deal.id));
        await tx.insert(offerEvents).values({
          offerId: deal.offerId,
          eventType: "deal_reopened",
          oldValues: { status: "completed" },
          newValues: { status: "open" },
          reason: "A payment was voided.",
          actorType: "system",
        });
      }
      const paid = await activePaidPaise(tx, deal.id);
      return { kind: "voided" as const, summary: paymentSummary(deal, fromPaise(paid)) };
    });

    if (result.kind === "missing") return c.json({ error: "Deal not found." }, 404);
    if (result.kind === "closed") return c.json({ error: "Payments on a cancelled deal can't be changed." }, 409);
    if (result.kind === "payment_missing") {
      return c.json({ error: "Payment not found, or it was already voided." }, 404);
    }
    return c.json({ dealStatus: "open" as const, ...result.summary });
  });
});

const cancelDealSchema = z.object({
  reason: z.string().trim().min(1, "Enter a reason for cancelling this deal.").max(500),
});

routes.post("/api/admin/deals/:dealId/cancel", async (c) => {
  const dealId = z.string().uuid().safeParse(c.req.param("dealId"));
  if (!dealId.success) return c.json({ error: "Invalid deal ID." }, 400);
  const json = await readJson(c);
  if (!json.ok) return c.json({ error: "Request body must be valid JSON." }, 400);
  const parsed = cancelDealSchema.safeParse(json.body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Enter a reason for cancelling this deal." }, 400);
  }

  return withVerifiedActor(c, ["admin"], async (db, actor) => {
    const result = await db.transaction(async (tx) => {
      const [deal] = await tx
        .select({
          id: deals.id,
          offerId: deals.offerId,
          status: deals.status,
        })
        .from(deals)
        .where(eq(deals.id, dealId.data))
        .for("update");
      if (!deal) return { kind: "missing" as const };
      if (deal.status !== "open") return { kind: "not_open" as const, status: deal.status };

      if ((await activePaidPaise(tx, deal.id)) > 0n) {
        return { kind: "has_payments" as const };
      }

      const now = new Date();
      await tx
        .update(deals)
        .set({ status: "cancelled", updatedAt: now })
        .where(eq(deals.id, deal.id));
      await tx
        .update(dealDispatches)
        .set({
          status: "cancelled",
          endedAt: now,
          endedReason: parsed.data.reason,
          updatedAt: now,
        })
        .where(and(eq(dealDispatches.dealId, deal.id), eq(dealDispatches.status, "active")));
      await tx
        .update(pickupRescheduleRequests)
        .set({ status: "cancelled", decidedBy: actor.id, decidedAt: now, updatedAt: now })
        .where(
          and(
            eq(pickupRescheduleRequests.dealId, deal.id),
            eq(pickupRescheduleRequests.status, "pending"),
          ),
        );

      await tx.insert(offerEvents).values({
        offerId: deal.offerId,
        eventType: "deal_cancelled",
        oldValues: { status: "open" },
        newValues: { status: "cancelled" },
        reason: parsed.data.reason,
        actorType: "admin",
        actorId: actor.id,
      });

      return { kind: "cancelled" as const };
    });

    if (result.kind === "missing") return c.json({ error: "Deal not found." }, 404);
    if (result.kind === "not_open") {
      return c.json(
        {
          error:
            result.status === "cancelled"
              ? "This deal is already cancelled."
              : "Completed deals cannot be cancelled. Void payments first if needed.",
        },
        409,
      );
    }
    if (result.kind === "has_payments") {
      return c.json(
        { error: "Void all recorded payments on this deal before cancelling it." },
        409,
      );
    }
    return c.json({ status: "cancelled" as const });
  });
});

const approveRescheduleSchema = z.object({
  approvedPickupDate: calendarDateQuery.optional(),
  adminNote: z
    .string()
    .trim()
    .max(500, "Keep the note under 500 characters.")
    .optional()
    .nullable()
    .transform((value) => (value ? value : null)),
});

const declineRescheduleSchema = z.object({
  adminNote: z
    .string()
    .trim()
    .max(500, "Keep the note under 500 characters.")
    .optional()
    .nullable()
    .transform((value) => (value ? value : null)),
});

routes.post("/api/admin/deals/:dealId/reschedule-request/approve", async (c) => {
  const dealId = z.string().uuid().safeParse(c.req.param("dealId"));
  if (!dealId.success) return c.json({ error: "Invalid deal ID." }, 400);
  const json = await readJson(c);
  if (!json.ok) return c.json({ error: "Request body must be valid JSON." }, 400);
  const parsed = approveRescheduleSchema.safeParse(json.body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid approval details." }, 400);
  }
  const today = getBusinessDate();
  if (parsed.data.approvedPickupDate && parsed.data.approvedPickupDate < today) {
    return c.json({ error: "The approved pickup date cannot be in the past." }, 400);
  }

  return withVerifiedActor(c, ["admin"], async (db, actor) => {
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
        .where(eq(deals.id, dealId.data))
        .for("update");
      if (!deal) return { kind: "missing" as const };
      if (deal.status !== "open" || deal.collectedOn) return { kind: "closed" as const };

      const [pending] = await tx
        .select()
        .from(pickupRescheduleRequests)
        .where(
          and(
            eq(pickupRescheduleRequests.dealId, deal.id),
            eq(pickupRescheduleRequests.status, "pending"),
          ),
        )
        .limit(1);
      if (!pending) return { kind: "no_pending" as const };

      const nextDate = parsed.data.approvedPickupDate ?? pending.requestedPickupDate;
      if (nextDate < today) return { kind: "past_date" as const };

      const now = new Date();
      await tx
        .update(deals)
        .set({
          pickupScheduledOn: nextDate,
          pickupScheduledAt: now,
          pickupScheduledBy: actor.id,
          updatedAt: now,
        })
        .where(eq(deals.id, deal.id));

      const [updated] = await tx
        .update(pickupRescheduleRequests)
        .set({
          status: "approved",
          approvedPickupDate: nextDate,
          adminNote: parsed.data.adminNote ?? null,
          decidedBy: actor.id,
          decidedAt: now,
          updatedAt: now,
        })
        .where(eq(pickupRescheduleRequests.id, pending.id))
        .returning();

      const [activeDispatch] = await tx
        .select({ id: dealDispatches.id, driverName: dealDispatches.driverName })
        .from(dealDispatches)
        .where(and(eq(dealDispatches.dealId, deal.id), eq(dealDispatches.status, "active")))
        .limit(1);

      await tx.insert(offerEvents).values({
        offerId: deal.offerId,
        eventType: "pickup_reschedule_approved",
        oldValues: { pickupScheduledOn: deal.pickupScheduledOn },
        newValues: {
          requestId: updated.id,
          pickupScheduledOn: nextDate,
          requestedPickupDate: pending.requestedPickupDate,
        },
        reason: parsed.data.adminNote ?? null,
        actorType: "admin",
        actorId: actor.id,
      });

      return {
        kind: "approved" as const,
        pickupScheduledOn: nextDate,
        rescheduleRequest: toRescheduleSummary(updated)!,
        activeDriverName: activeDispatch?.driverName ?? null,
      };
    });

    if (result.kind === "missing") return c.json({ error: "Deal not found." }, 404);
    if (result.kind === "closed") {
      return c.json({ error: "This deal is already collected or closed." }, 409);
    }
    if (result.kind === "no_pending") {
      return c.json({ error: "No pending reschedule request exists for this deal." }, 404);
    }
    if (result.kind === "past_date") {
      return c.json({ error: "The requested date is now in the past. Choose today or a future date." }, 400);
    }
    return c.json({
      pickupScheduledOn: result.pickupScheduledOn,
      rescheduleRequest: result.rescheduleRequest,
      activeDriverName: result.activeDriverName,
    });
  });
});

routes.post("/api/admin/deals/:dealId/reschedule-request/decline", async (c) => {
  const dealId = z.string().uuid().safeParse(c.req.param("dealId"));
  if (!dealId.success) return c.json({ error: "Invalid deal ID." }, 400);
  const json = await readJson(c);
  if (!json.ok) return c.json({ error: "Request body must be valid JSON." }, 400);
  const parsed = declineRescheduleSchema.safeParse(json.body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid decline details." }, 400);
  }

  return withVerifiedActor(c, ["admin"], async (db, actor) => {
    const result = await db.transaction(async (tx) => {
      const [deal] = await tx
        .select({ id: deals.id, offerId: deals.offerId, pickupScheduledOn: deals.pickupScheduledOn })
        .from(deals)
        .where(eq(deals.id, dealId.data))
        .for("update");
      if (!deal) return { kind: "missing" as const };

      const now = new Date();
      const [updated] = await tx
        .update(pickupRescheduleRequests)
        .set({
          status: "declined",
          adminNote: parsed.data.adminNote ?? null,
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

      if (!updated) return { kind: "no_pending" as const };

      await tx.insert(offerEvents).values({
        offerId: deal.offerId,
        eventType: "pickup_reschedule_declined",
        oldValues: { requestedPickupDate: updated.requestedPickupDate },
        newValues: { pickupScheduledOn: deal.pickupScheduledOn },
        reason: parsed.data.adminNote ?? null,
        actorType: "admin",
        actorId: actor.id,
      });

      return { kind: "declined" as const, rescheduleRequest: toRescheduleSummary(updated)! };
    });

    if (result.kind === "missing") return c.json({ error: "Deal not found." }, 404);
    if (result.kind === "no_pending") {
      return c.json({ error: "No pending reschedule request exists for this deal." }, 404);
    }
    return c.json({ rescheduleRequest: result.rescheduleRequest });
  });
});

routes.get("/api/admin/deals/:dealId/events", (c) =>
  withVerifiedActor(c, ["admin"], async (db) => {
    const dealId = z.string().uuid().safeParse(c.req.param("dealId"));
    if (!dealId.success) return c.json({ error: "Invalid deal ID." }, 400);

    const [deal] = await db
      .select({ id: deals.id, offerId: deals.offerId })
      .from(deals)
      .where(eq(deals.id, dealId.data))
      .limit(1);
    if (!deal) return c.json({ error: "Deal not found." }, 404);

    const events = await db
      .select({
        id: offerEvents.id,
        eventType: offerEvents.eventType,
        oldValues: offerEvents.oldValues,
        newValues: offerEvents.newValues,
        reason: offerEvents.reason,
        actorType: offerEvents.actorType,
        actorId: offerEvents.actorId,
        createdAt: offerEvents.createdAt,
      })
      .from(offerEvents)
      .where(eq(offerEvents.offerId, deal.offerId))
      .orderBy(desc(offerEvents.createdAt), desc(offerEvents.id));

    return c.json({ dealId: deal.id, offerId: deal.offerId, events });
  }),
);

const auditLogQuerySchema = z.object({
  category: z.enum(["all", "offers", "bank", "prices"]).default("all"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

type AuditEntry = {
  id: string;
  category: "offers" | "bank" | "prices";
  eventType: string;
  actorType: string;
  actorId: string | null;
  farmerUserId: string | null;
  farmerName: string | null;
  farmerPhoneNumber: string | null;
  summary: string;
  reason: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
};

routes.get("/api/admin/audit-logs", async (c) => {
  const parsed = auditLogQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return c.json({ error: "Invalid audit log filters." }, 400);
  const { category, limit, offset } = parsed.data;

  return withVerifiedActor(c, ["admin"], async (db) => {
    // Fetch enough rows from each enabled source to satisfy offset + limit after merging.
    const fetchLimit = offset + limit + 1;

    const [offerRows, bankRows, priceRows] = await Promise.all([
      category === "all" || category === "offers"
        ? db
            .select({
              id: offerEvents.id,
              eventType: offerEvents.eventType,
              actorType: offerEvents.actorType,
              actorId: offerEvents.actorId,
              reason: offerEvents.reason,
              oldValues: offerEvents.oldValues,
              newValues: offerEvents.newValues,
              createdAt: offerEvents.createdAt,
              farmerUserId: user.id,
              farmerName: farmerProfile.aadhaarName,
              farmerPhoneNumber: user.phoneNumber,
            })
            .from(offerEvents)
            .innerJoin(offers, eq(offerEvents.offerId, offers.id))
            .innerJoin(farmerProfile, eq(offers.farmerId, farmerProfile.id))
            .innerJoin(user, eq(farmerProfile.authUserId, user.id))
            .orderBy(desc(offerEvents.createdAt))
            .limit(fetchLimit)
        : Promise.resolve([]),
      category === "all" || category === "bank"
        ? db
            .select({
              id: farmerBankDetailEvents.id,
              eventType: farmerBankDetailEvents.eventType,
              actorType: farmerBankDetailEvents.actorType,
              actorId: farmerBankDetailEvents.actorId,
              previousLast4: farmerBankDetailEvents.previousAccountNumberLast4,
              createdAt: farmerBankDetailEvents.createdAt,
              accountLabel: farmerBankDetails.label,
              accountLast4: farmerBankDetails.accountNumberLast4,
              farmerUserId: user.id,
              farmerName: farmerProfile.aadhaarName,
              farmerPhoneNumber: user.phoneNumber,
            })
            .from(farmerBankDetailEvents)
            .innerJoin(farmerBankDetails, eq(farmerBankDetailEvents.bankDetailId, farmerBankDetails.id))
            .innerJoin(farmerProfile, eq(farmerBankDetailEvents.farmerId, farmerProfile.id))
            .innerJoin(user, eq(farmerProfile.authUserId, user.id))
            .orderBy(desc(farmerBankDetailEvents.createdAt))
            .limit(fetchLimit)
        : Promise.resolve([]),
      category === "all" || category === "prices"
        ? db
            .select({
              id: priceRevisions.id,
              oldPricePerKg: priceRevisions.oldPricePerKg,
              newPricePerKg: priceRevisions.newPricePerKg,
              reason: priceRevisions.reason,
              changedBy: priceRevisions.changedBy,
              createdAt: priceRevisions.createdAt,
              businessDate: dailyPrices.businessDate,
            })
            .from(priceRevisions)
            .innerJoin(dailyPrices, eq(priceRevisions.dailyPriceId, dailyPrices.id))
            .orderBy(desc(priceRevisions.createdAt))
            .limit(fetchLimit)
        : Promise.resolve([]),
    ]);

    const entries: AuditEntry[] = [
      ...offerRows.map((row) => ({
        id: `offer:${row.id}`,
        category: "offers" as const,
        eventType: row.eventType,
        actorType: row.actorType,
        actorId: row.actorId,
        farmerUserId: row.farmerUserId,
        farmerName: row.farmerName,
        farmerPhoneNumber: row.farmerPhoneNumber,
        summary: row.eventType.replace(/_/g, " "),
        reason: row.reason,
        metadata: { oldValues: row.oldValues, newValues: row.newValues },
        createdAt: row.createdAt.toISOString(),
      })),
      ...bankRows.map((row) => ({
        id: `bank:${row.id}`,
        category: "bank" as const,
        eventType: `bank_${row.eventType}`,
        actorType: row.actorType,
        actorId: row.actorId,
        farmerUserId: row.farmerUserId,
        farmerName: row.farmerName,
        farmerPhoneNumber: row.farmerPhoneNumber,
        summary: `Bank account ${row.eventType}: ${row.accountLabel} (••••${row.accountLast4})`,
        reason: row.previousLast4 ? `Previous ending in ••••${row.previousLast4}` : null,
        metadata: {
          accountLabel: row.accountLabel,
          accountLast4: row.accountLast4,
          previousLast4: row.previousLast4,
        },
        createdAt: row.createdAt.toISOString(),
      })),
      ...priceRows.map((row) => ({
        id: `price:${row.id}`,
        category: "prices" as const,
        eventType: row.oldPricePerKg ? "daily_price_updated" : "daily_price_published",
        actorType: "admin",
        actorId: row.changedBy,
        farmerUserId: null,
        farmerName: null,
        farmerPhoneNumber: null,
        summary: row.oldPricePerKg
          ? `Base price for ${row.businessDate}: ₹${row.oldPricePerKg}/kg → ₹${row.newPricePerKg}/kg`
          : `Base price published for ${row.businessDate}: ₹${row.newPricePerKg}/kg`,
        reason: row.reason,
        metadata: {
          businessDate: row.businessDate,
          oldPricePerKg: row.oldPricePerKg,
          newPricePerKg: row.newPricePerKg,
        },
        createdAt: row.createdAt.toISOString(),
      })),
    ];

    entries.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    const page = entries.slice(offset, offset + limit);

    return c.json({
      category,
      limit,
      offset,
      hasMore: entries.length > offset + limit,
      entries: page,
    });
  });
});

const dispatchQuerySchema = z.object({
  range: z.enum(["overdue", "today", "upcoming", "all"]).default("all"),
  date: calendarDateQuery.optional(),
});

routes.get("/api/admin/dispatch", async (c) => {
  const parsed = dispatchQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return c.json({ error: "Invalid dispatch filters." }, 400);
  const { range, date } = parsed.data;

  return withVerifiedActor(c, ["admin"], async (db) => {
    const businessDate = getBusinessDate();
    const dateCondition = date
      ? eq(deals.pickupScheduledOn, date)
      : range === "overdue"
        ? lt(deals.pickupScheduledOn, businessDate)
        : range === "today"
          ? eq(deals.pickupScheduledOn, businessDate)
          : range === "upcoming"
            ? gt(deals.pickupScheduledOn, businessDate)
            : undefined;

    const rows = await db
      .select({
        id: deals.id,
        farmerUserId: user.id,
        farmerName: farmerProfile.aadhaarName,
        farmerPhoneNumber: user.phoneNumber,
        farmerImage: user.image,
        farmerVillage: farmerProfile.village,
        farmerMandal: farmerProfile.mandal,
        pickupScheduledOn: deals.pickupScheduledOn,
        pickupLocation: deals.pickupLocation,
        pickupLatitude: deals.pickupLatitude,
        pickupLongitude: deals.pickupLongitude,
        pickupMapsUrl: deals.pickupMapsUrl,
        quantityKg: deals.quantityKg,
        offeredPricePerKg: deals.offeredPricePerKg,
        moisturePercent: deals.moisturePercent,
        beanCountPer100g: deals.beanCountPer100g,
      })
      .from(deals)
      .innerJoin(farmerProfile, eq(deals.farmerId, farmerProfile.id))
      .innerJoin(user, eq(farmerProfile.authUserId, user.id))
      .where(and(dealStageConditions.awaiting_collection, dateCondition))
      .orderBy(
        asc(deals.pickupScheduledOn),
        asc(farmerProfile.mandal),
        asc(farmerProfile.village),
        asc(deals.acceptedAt),
      )
      .limit(200);

    const dealIds = rows.map((row) => row.id);
    const [dispatchesByDeal, reschedulesByDeal] = await Promise.all([
      activeDispatchesByDeal(db, dealIds),
      latestRescheduleRequestsByDeal(db, dealIds),
    ]);

    const stops = rows.map(({ farmerImage, ...row }) => ({
      ...row,
      farmerAvatarUrl: resolveAvatarUrl(c.env, farmerImage),
      quantityQuintals: kilogramsToQuintals(row.quantityKg),
      isOverdue: Boolean(row.pickupScheduledOn && row.pickupScheduledOn < businessDate),
      isToday: row.pickupScheduledOn === businessDate,
      dispatch: toAdminDispatchSummary(dispatchesByDeal.get(row.id), row, c.env),
      rescheduleRequest: toRescheduleSummary(reschedulesByDeal.get(row.id)),
    }));

    return c.json({
      businessDate,
      range,
      totalStops: stops.length,
      stops,
    });
  });
});

export default routes;
