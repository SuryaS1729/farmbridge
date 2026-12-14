import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import type { createDb } from "../db/client";
import {
  dealDispatches,
  deals,
  drivers,
  farmerProfile,
  offerEvents,
  user,
} from "../db/schema";
import { getBusinessDate } from "../lib/business-date";
import {
  buildMultiStopMessage,
  buildSingleStopMessage,
  buildWhatsAppUrl,
  exactMapsUrlForDeal,
  toAdminDispatchSummary,
  type DriverStopInfo,
} from "../lib/driver-dispatch";
import { withVerifiedActor } from "../lib/with-verified-actor";
import {
  batchDispatchSchema,
  cancelDispatchSchema,
  dispatchDealSchema,
  resendDispatchSchema,
  saveDriverSchema,
  updateDriverSchema,
} from "../validation/drivers";

const routes = new Hono<{ Bindings: CloudflareBindings }>();

async function readJson(c: { req: { json: () => Promise<unknown> } }) {
  try {
    return { ok: true as const, body: await c.req.json() };
  } catch {
    return { ok: false as const };
  }
}

function postgresCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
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

type ResolvedDriver = {
  driverId: string | null;
  driverName: string;
  driverPhoneNumber: string;
  vehicleNumber: string | null;
  vehicleCapacityQuintals: string | null;
};

type Database = ReturnType<typeof createDb>["db"];
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function resolveDriverTarget(
  tx: Transaction,
  input: {
    driverId?: string | null;
    driverName?: string | null;
    driverPhoneNumber?: string | null;
    vehicleNumber?: string | null;
  },
): Promise<{ ok: true; driver: ResolvedDriver } | { ok: false; kind: "driver_missing" | "driver_inactive" }> {
  if (input.driverId) {
    const [saved] = await tx
      .select()
      .from(drivers)
      .where(eq(drivers.id, input.driverId))
      .limit(1);
    if (!saved) return { ok: false, kind: "driver_missing" };
    if (!saved.isActive) return { ok: false, kind: "driver_inactive" };
    return {
      ok: true,
      driver: {
        driverId: saved.id,
        driverName: saved.name,
        driverPhoneNumber: saved.phoneNumber,
        vehicleNumber: saved.vehicleNumber,
        vehicleCapacityQuintals: saved.vehicleCapacityQuintals,
      },
    };
  }
  return {
    ok: true,
    driver: {
      driverId: null,
      driverName: input.driverName!,
      driverPhoneNumber: input.driverPhoneNumber!,
      vehicleNumber: input.vehicleNumber ?? null,
      vehicleCapacityQuintals: null,
    },
  };
}

// ---------- Driver roster CRUD ----------

routes.get("/api/admin/drivers", (c) => {
  const includeInactive = c.req.query("includeInactive") === "true";
  return withVerifiedActor(c, ["admin"], async (db) => {
    const rows = await db
      .select()
      .from(drivers)
      .where(includeInactive ? undefined : eq(drivers.isActive, true))
      .orderBy(desc(drivers.isActive), asc(drivers.name), asc(drivers.createdAt))
      .limit(100);
    return c.json({ drivers: rows });
  });
});

routes.post("/api/admin/drivers", async (c) => {
  const json = await readJson(c);
  if (!json.ok) return c.json({ error: "Request body must be valid JSON." }, 400);
  const parsed = saveDriverSchema.safeParse(json.body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Enter valid driver details." }, 400);
  }

  return withVerifiedActor(c, ["admin"], async (db) => {
    try {
      const [driver] = await db
        .insert(drivers)
        .values({
          name: parsed.data.name,
          phoneNumber: parsed.data.phoneNumber,
          vehicleNumber: parsed.data.vehicleNumber,
          vehicleCapacityQuintals: parsed.data.vehicleCapacityQuintals,
          notes: parsed.data.notes,
        })
        .returning();
      return c.json({ driver }, 201);
    } catch (error) {
      if (postgresCode(error) === "23505") {
        return c.json({ error: "An active driver with that phone number already exists." }, 409);
      }
      throw error;
    }
  });
});

routes.patch("/api/admin/drivers/:driverId", async (c) => {
  const driverId = z.string().uuid().safeParse(c.req.param("driverId"));
  if (!driverId.success) return c.json({ error: "Invalid driver ID." }, 400);
  const json = await readJson(c);
  if (!json.ok) return c.json({ error: "Request body must be valid JSON." }, 400);
  const parsed = updateDriverSchema.safeParse(json.body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Enter valid driver details." }, 400);
  }

  return withVerifiedActor(c, ["admin"], async (db) => {
    try {
      const [driver] = await db
        .update(drivers)
        .set({
          name: parsed.data.name,
          phoneNumber: parsed.data.phoneNumber,
          vehicleNumber: parsed.data.vehicleNumber,
          vehicleCapacityQuintals: parsed.data.vehicleCapacityQuintals,
          notes: parsed.data.notes,
          ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
          updatedAt: new Date(),
        })
        .where(eq(drivers.id, driverId.data))
        .returning();
      if (!driver) return c.json({ error: "Driver not found." }, 404);
      return c.json({ driver });
    } catch (error) {
      if (postgresCode(error) === "23505") {
        return c.json({ error: "Another active driver already uses that phone number." }, 409);
      }
      throw error;
    }
  });
});

// ---------- Single-deal dispatch ----------

routes.post("/api/admin/deals/:dealId/dispatch", async (c) => {
  const dealId = z.string().uuid().safeParse(c.req.param("dealId"));
  if (!dealId.success) return c.json({ error: "Invalid deal ID." }, 400);
  const json = await readJson(c);
  if (!json.ok) return c.json({ error: "Request body must be valid JSON." }, 400);
  const parsed = dispatchDealSchema.safeParse(json.body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Enter valid dispatch details." }, 400);
  }
  const input = parsed.data;

  return withVerifiedActor(c, ["admin"], async (db, actor) => {
    const businessDate = getBusinessDate();
    const adminPhoneNumber = actor.phoneNumber ?? c.env.ADMIN_PHONE_NUMBER ?? null;

    const result = await db.transaction(async (tx) => {
      const resolved = await resolveDriverTarget(tx, input);
      if (!resolved.ok) return resolved;
      const driver = resolved.driver;

      const [deal] = await tx
        .select({
          id: deals.id,
          offerId: deals.offerId,
          status: deals.status,
          collectedOn: deals.collectedOn,
          pickupScheduledOn: deals.pickupScheduledOn,
          pickupLocation: deals.pickupLocation,
          pickupLatitude: deals.pickupLatitude,
          pickupLongitude: deals.pickupLongitude,
          pickupMapsUrl: deals.pickupMapsUrl,
          quantityKg: deals.quantityKg,
          farmerName: farmerProfile.aadhaarName,
          farmerPhoneNumber: user.phoneNumber,
          farmerVillage: farmerProfile.village,
          farmerMandal: farmerProfile.mandal,
        })
        .from(deals)
        .innerJoin(farmerProfile, eq(deals.farmerId, farmerProfile.id))
        .innerJoin(user, eq(farmerProfile.authUserId, user.id))
        .where(eq(deals.id, dealId.data))
        .for("update", { of: deals });

      if (!deal) return { ok: false as const, kind: "missing" as const };
      if (deal.status !== "open") return { ok: false as const, kind: "closed" as const };
      if (deal.collectedOn) return { ok: false as const, kind: "collected" as const };
      if (!deal.pickupLocation) return { ok: false as const, kind: "location_missing" as const };

      const now = new Date();
      const nextMapsUrl = input.pickupMapsUrl !== undefined ? input.pickupMapsUrl : deal.pickupMapsUrl;
      if (input.pickupMapsUrl !== undefined && input.pickupMapsUrl !== deal.pickupMapsUrl) {
        await tx
          .update(deals)
          .set({ pickupMapsUrl: input.pickupMapsUrl, updatedAt: now })
          .where(eq(deals.id, deal.id));
      }

      const [existing] = await tx
        .select()
        .from(dealDispatches)
        .where(and(eq(dealDispatches.dealId, deal.id), eq(dealDispatches.status, "active")))
        .limit(1);

      if (existing) {
        await tx
          .update(dealDispatches)
          .set({
            status: "reassigned",
            endedAt: now,
            endedReason: input.reassignReason ?? `Reassigned to ${driver.driverName}`,
            updatedAt: now,
          })
          .where(eq(dealDispatches.id, existing.id));
      }

      const dealForMaps = {
        pickupScheduledOn: deal.pickupScheduledOn,
        pickupLocation: deal.pickupLocation,
        pickupLatitude: deal.pickupLatitude,
        pickupLongitude: deal.pickupLongitude,
        pickupMapsUrl: nextMapsUrl,
      };
      const sentMapsUrl = exactMapsUrlForDeal(dealForMaps);

      const [created] = await tx
        .insert(dealDispatches)
        .values({
          dealId: deal.id,
          driverId: driver.driverId,
          driverName: driver.driverName,
          driverPhoneNumber: driver.driverPhoneNumber,
          vehicleNumber: driver.vehicleNumber,
          status: "active",
          channel: input.channel,
          instructions: input.instructions,
          sentPickupDate: deal.pickupScheduledOn,
          sentPickupLocation: deal.pickupLocation,
          sentMapsUrl,
          sentQuantityKg: deal.quantityKg,
          dispatchedBy: actor.id,
          dispatchedAt: now,
        })
        .returning();

      await tx.insert(offerEvents).values({
        offerId: deal.offerId,
        eventType: existing ? "driver_reassigned" : "driver_dispatched",
        oldValues: existing
          ? {
              driverName: existing.driverName,
              driverPhoneNumber: existing.driverPhoneNumber,
              vehicleNumber: existing.vehicleNumber,
            }
          : null,
        newValues: {
          dispatchId: created.id,
          driverName: driver.driverName,
          driverPhoneNumber: driver.driverPhoneNumber,
          vehicleNumber: driver.vehicleNumber,
          channel: input.channel,
        },
        reason: input.reassignReason ?? input.instructions ?? null,
        actorType: "admin",
        actorId: actor.id,
      });

      const stop: DriverStopInfo = {
        dealId: deal.id,
        farmerName: deal.farmerName,
        farmerPhoneNumber: deal.farmerPhoneNumber,
        farmerVillage: deal.farmerVillage,
        farmerMandal: deal.farmerMandal,
        pickupScheduledOn: deal.pickupScheduledOn,
        pickupLocation: deal.pickupLocation,
        pickupLatitude: deal.pickupLatitude,
        pickupLongitude: deal.pickupLongitude,
        pickupMapsUrl: nextMapsUrl,
        quantityKg: deal.quantityKg,
        quantityQuintals: kilogramsToQuintals(deal.quantityKg),
      };
      const message = buildSingleStopMessage(stop, {
        businessDate,
        instructions: input.instructions,
        adminPhoneNumber,
      });

      return {
        ok: true as const,
        dispatch: toAdminDispatchSummary(created, dealForMaps)!,
        message,
        whatsappUrl: buildWhatsAppUrl(driver.driverPhoneNumber, message),
        previousDriver: existing
          ? {
              driverName: existing.driverName,
              driverPhoneNumber: existing.driverPhoneNumber,
            }
          : null,
      };
    });

    if (!result.ok) {
      if (result.kind === "driver_missing") return c.json({ error: "Selected driver not found." }, 404);
      if (result.kind === "driver_inactive") {
        return c.json({ error: "That driver is inactive. Reactivate them or choose another driver." }, 409);
      }
      if (result.kind === "missing") return c.json({ error: "Deal not found." }, 404);
      if (result.kind === "closed") return c.json({ error: "Only open deals can be dispatched to a driver." }, 409);
      if (result.kind === "collected") {
        return c.json({ error: "This deal has already been collected." }, 409);
      }
      return c.json({ error: "Add a pickup location before dispatching a driver." }, 409);
    }

    return c.json(
      {
        dispatch: result.dispatch,
        message: result.message,
        whatsappUrl: result.whatsappUrl,
        previousDriver: result.previousDriver,
      },
      201,
    );
  });
});

routes.post("/api/admin/deals/:dealId/dispatch/resend", async (c) => {
  const dealId = z.string().uuid().safeParse(c.req.param("dealId"));
  if (!dealId.success) return c.json({ error: "Invalid deal ID." }, 400);
  const json = await readJson(c);
  if (!json.ok) return c.json({ error: "Request body must be valid JSON." }, 400);
  const parsed = resendDispatchSchema.safeParse(json.body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid resend details." }, 400);
  }
  const input = parsed.data;

  return withVerifiedActor(c, ["admin"], async (db, actor) => {
    const businessDate = getBusinessDate();
    const adminPhoneNumber = actor.phoneNumber ?? c.env.ADMIN_PHONE_NUMBER ?? null;

    const result = await db.transaction(async (tx) => {
      const [deal] = await tx
        .select({
          id: deals.id,
          offerId: deals.offerId,
          status: deals.status,
          collectedOn: deals.collectedOn,
          pickupScheduledOn: deals.pickupScheduledOn,
          pickupLocation: deals.pickupLocation,
          pickupLatitude: deals.pickupLatitude,
          pickupLongitude: deals.pickupLongitude,
          pickupMapsUrl: deals.pickupMapsUrl,
          quantityKg: deals.quantityKg,
          farmerName: farmerProfile.aadhaarName,
          farmerPhoneNumber: user.phoneNumber,
          farmerVillage: farmerProfile.village,
          farmerMandal: farmerProfile.mandal,
        })
        .from(deals)
        .innerJoin(farmerProfile, eq(deals.farmerId, farmerProfile.id))
        .innerJoin(user, eq(farmerProfile.authUserId, user.id))
        .where(eq(deals.id, dealId.data))
        .for("update", { of: deals });

      if (!deal) return { ok: false as const, kind: "missing" as const };
      if (deal.status !== "open" || deal.collectedOn) return { ok: false as const, kind: "closed" as const };

      const [existing] = await tx
        .select()
        .from(dealDispatches)
        .where(and(eq(dealDispatches.dealId, deal.id), eq(dealDispatches.status, "active")))
        .limit(1);
      if (!existing) return { ok: false as const, kind: "no_dispatch" as const };

      const now = new Date();
      const nextMapsUrl = input.pickupMapsUrl !== undefined ? input.pickupMapsUrl : deal.pickupMapsUrl;
      if (input.pickupMapsUrl !== undefined && input.pickupMapsUrl !== deal.pickupMapsUrl) {
        await tx
          .update(deals)
          .set({ pickupMapsUrl: input.pickupMapsUrl, updatedAt: now })
          .where(eq(deals.id, deal.id));
      }

      const nextInstructions =
        input.instructions !== undefined ? input.instructions : existing.instructions;
      const dealForMaps = {
        pickupScheduledOn: deal.pickupScheduledOn,
        pickupLocation: deal.pickupLocation,
        pickupLatitude: deal.pickupLatitude,
        pickupLongitude: deal.pickupLongitude,
        pickupMapsUrl: nextMapsUrl,
      };
      const sentMapsUrl = exactMapsUrlForDeal(dealForMaps);

      const [updated] = await tx
        .update(dealDispatches)
        .set({
          channel: input.channel,
          instructions: nextInstructions,
          sentPickupDate: deal.pickupScheduledOn,
          sentPickupLocation: deal.pickupLocation,
          sentMapsUrl,
          sentQuantityKg: deal.quantityKg,
          lastResentAt: now,
          updatedAt: now,
        })
        .where(eq(dealDispatches.id, existing.id))
        .returning();

      await tx.insert(offerEvents).values({
        offerId: deal.offerId,
        eventType: "driver_dispatch_resent",
        newValues: {
          dispatchId: updated.id,
          driverName: updated.driverName,
          driverPhoneNumber: updated.driverPhoneNumber,
          channel: input.channel,
        },
        reason: nextInstructions,
        actorType: "admin",
        actorId: actor.id,
      });

      const stop: DriverStopInfo = {
        dealId: deal.id,
        farmerName: deal.farmerName,
        farmerPhoneNumber: deal.farmerPhoneNumber,
        farmerVillage: deal.farmerVillage,
        farmerMandal: deal.farmerMandal,
        pickupScheduledOn: deal.pickupScheduledOn,
        pickupLocation: deal.pickupLocation,
        pickupLatitude: deal.pickupLatitude,
        pickupLongitude: deal.pickupLongitude,
        pickupMapsUrl: nextMapsUrl,
        quantityKg: deal.quantityKg,
        quantityQuintals: kilogramsToQuintals(deal.quantityKg),
      };
      const message = buildSingleStopMessage(stop, {
        businessDate,
        instructions: nextInstructions,
        adminPhoneNumber,
      });

      return {
        ok: true as const,
        dispatch: toAdminDispatchSummary(updated, dealForMaps)!,
        message,
        whatsappUrl: buildWhatsAppUrl(updated.driverPhoneNumber, message),
      };
    });

    if (!result.ok) {
      if (result.kind === "missing") return c.json({ error: "Deal not found." }, 404);
      if (result.kind === "closed") return c.json({ error: "This deal is already collected or closed." }, 409);
      return c.json({ error: "No active driver dispatch exists for this deal." }, 404);
    }

    return c.json({
      dispatch: result.dispatch,
      message: result.message,
      whatsappUrl: result.whatsappUrl,
    });
  });
});

routes.post("/api/admin/deals/:dealId/dispatch/cancel", async (c) => {
  const dealId = z.string().uuid().safeParse(c.req.param("dealId"));
  if (!dealId.success) return c.json({ error: "Invalid deal ID." }, 400);
  const json = await readJson(c);
  if (!json.ok) return c.json({ error: "Request body must be valid JSON." }, 400);
  const parsed = cancelDispatchSchema.safeParse(json.body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid cancellation details." }, 400);
  }

  return withVerifiedActor(c, ["admin"], async (db, actor) => {
    const result = await db.transaction(async (tx) => {
      const [deal] = await tx
        .select({ id: deals.id, offerId: deals.offerId })
        .from(deals)
        .where(eq(deals.id, dealId.data))
        .for("update");
      if (!deal) return { ok: false as const, kind: "missing" as const };

      const now = new Date();
      const [cancelled] = await tx
        .update(dealDispatches)
        .set({
          status: "cancelled",
          endedAt: now,
          endedReason: parsed.data.reason ?? "Cancelled by admin",
          updatedAt: now,
        })
        .where(and(eq(dealDispatches.dealId, deal.id), eq(dealDispatches.status, "active")))
        .returning();

      if (!cancelled) return { ok: false as const, kind: "no_dispatch" as const };

      await tx.insert(offerEvents).values({
        offerId: deal.offerId,
        eventType: "driver_dispatch_cancelled",
        oldValues: {
          dispatchId: cancelled.id,
          driverName: cancelled.driverName,
          driverPhoneNumber: cancelled.driverPhoneNumber,
        },
        reason: parsed.data.reason,
        actorType: "admin",
        actorId: actor.id,
      });

      return {
        ok: true as const,
        driverName: cancelled.driverName,
        driverPhoneNumber: cancelled.driverPhoneNumber,
      };
    });

    if (!result.ok) {
      if (result.kind === "missing") return c.json({ error: "Deal not found." }, 404);
      return c.json({ error: "No active driver dispatch exists for this deal." }, 404);
    }

    return c.json({
      cancelled: true as const,
      driverName: result.driverName,
      driverPhoneNumber: result.driverPhoneNumber,
    });
  });
});

// ---------- Multi-stop batch dispatch ----------

routes.post("/api/admin/dispatch/batch", async (c) => {
  const json = await readJson(c);
  if (!json.ok) return c.json({ error: "Request body must be valid JSON." }, 400);
  const parsed = batchDispatchSchema.safeParse(json.body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid batch dispatch details." }, 400);
  }
  const input = parsed.data;

  return withVerifiedActor(c, ["admin"], async (db, actor) => {
    const businessDate = getBusinessDate();
    const adminPhoneNumber = actor.phoneNumber ?? c.env.ADMIN_PHONE_NUMBER ?? null;

    const result = await db.transaction(async (tx) => {
      const resolved = await resolveDriverTarget(tx, input);
      if (!resolved.ok) return resolved;
      const driver = resolved.driver;

      // Lock deals in sorted UUID order to avoid deadlocks across concurrent requests.
      const sortedIds = [...input.dealIds].sort();
      const rows = await tx
        .select({
          id: deals.id,
          offerId: deals.offerId,
          status: deals.status,
          collectedOn: deals.collectedOn,
          pickupScheduledOn: deals.pickupScheduledOn,
          pickupLocation: deals.pickupLocation,
          pickupLatitude: deals.pickupLatitude,
          pickupLongitude: deals.pickupLongitude,
          pickupMapsUrl: deals.pickupMapsUrl,
          quantityKg: deals.quantityKg,
          farmerName: farmerProfile.aadhaarName,
          farmerPhoneNumber: user.phoneNumber,
          farmerVillage: farmerProfile.village,
          farmerMandal: farmerProfile.mandal,
        })
        .from(deals)
        .innerJoin(farmerProfile, eq(deals.farmerId, farmerProfile.id))
        .innerJoin(user, eq(farmerProfile.authUserId, user.id))
        .where(inArray(deals.id, sortedIds))
        .orderBy(asc(deals.id))
        .for("update", { of: deals });

      const byId = new Map(rows.map((row) => [row.id, row]));
      if (byId.size !== input.dealIds.length) {
        return { ok: false as const, kind: "missing" as const };
      }

      // Preserve the caller's stop order.
      const orderedDeals = input.dealIds.map((id) => byId.get(id)!);
      for (const deal of orderedDeals) {
        if (deal.status !== "open") return { ok: false as const, kind: "closed" as const };
        if (deal.collectedOn) return { ok: false as const, kind: "collected" as const };
        if (!deal.pickupLocation) return { ok: false as const, kind: "location_missing" as const };
      }

      const now = new Date();
      const batchId = crypto.randomUUID();
      const existingRows = await tx
        .select()
        .from(dealDispatches)
        .where(and(inArray(dealDispatches.dealId, sortedIds), eq(dealDispatches.status, "active")));
      const existingByDeal = new Map(existingRows.map((row) => [row.dealId, row]));

      if (existingRows.length > 0) {
        await tx
          .update(dealDispatches)
          .set({
            status: "reassigned",
            endedAt: now,
            endedReason: input.reassignReason ?? `Reassigned to ${driver.driverName}`,
            updatedAt: now,
          })
          .where(inArray(dealDispatches.id, existingRows.map((r) => r.id)));
      }

      const createdDispatches = await tx
        .insert(dealDispatches)
        .values(
          orderedDeals.map((deal, idx) => ({
            dealId: deal.id,
            batchId,
            stopOrder: idx + 1,
            driverId: driver.driverId,
            driverName: driver.driverName,
            driverPhoneNumber: driver.driverPhoneNumber,
            vehicleNumber: driver.vehicleNumber,
            status: "active" as const,
            channel: input.channel,
            instructions: input.instructions,
            sentPickupDate: deal.pickupScheduledOn,
            sentPickupLocation: deal.pickupLocation,
            sentMapsUrl: exactMapsUrlForDeal(deal),
            sentQuantityKg: deal.quantityKg,
            dispatchedBy: actor.id,
            dispatchedAt: now,
          })),
        )
        .returning();

      const createdByDeal = new Map(createdDispatches.map((row) => [row.dealId, row]));

      await tx.insert(offerEvents).values(
        orderedDeals.map((deal) => {
          const prev = existingByDeal.get(deal.id);
          const created = createdByDeal.get(deal.id)!;
          return {
            offerId: deal.offerId,
            eventType: prev ? "driver_reassigned" : "driver_dispatched",
            oldValues: prev
              ? {
                  driverName: prev.driverName,
                  driverPhoneNumber: prev.driverPhoneNumber,
                  vehicleNumber: prev.vehicleNumber,
                }
              : null,
            newValues: {
              dispatchId: created.id,
              batchId,
              stopOrder: created.stopOrder,
              driverName: driver.driverName,
              driverPhoneNumber: driver.driverPhoneNumber,
              vehicleNumber: driver.vehicleNumber,
              channel: input.channel,
            },
            reason: input.reassignReason ?? input.instructions ?? null,
            actorType: "admin",
            actorId: actor.id,
          };
        }),
      );

      const stops: DriverStopInfo[] = orderedDeals.map((deal) => ({
        dealId: deal.id,
        farmerName: deal.farmerName,
        farmerPhoneNumber: deal.farmerPhoneNumber,
        farmerVillage: deal.farmerVillage,
        farmerMandal: deal.farmerMandal,
        pickupScheduledOn: deal.pickupScheduledOn,
        pickupLocation: deal.pickupLocation,
        pickupLatitude: deal.pickupLatitude,
        pickupLongitude: deal.pickupLongitude,
        pickupMapsUrl: deal.pickupMapsUrl,
        quantityKg: deal.quantityKg,
        quantityQuintals: kilogramsToQuintals(deal.quantityKg),
      }));

      const message =
        stops.length === 1
          ? buildSingleStopMessage(stops[0]!, {
              businessDate,
              instructions: input.instructions,
              adminPhoneNumber,
            })
          : buildMultiStopMessage(stops, {
              businessDate,
              instructions: input.instructions,
              adminPhoneNumber,
            });

      const totalKg = orderedDeals.reduce((sum, d) => sum + (Number(d.quantityKg) || 0), 0);
      const totalQuantityQuintals = (totalKg / 100).toFixed(2).replace(/\.?0+$/, "");
      const capacityExceeded =
        driver.vehicleCapacityQuintals !== null &&
        totalKg / 100 > Number(driver.vehicleCapacityQuintals);

      const previousDrivers = existingRows.map((prev) => ({
        dealId: prev.dealId,
        driverName: prev.driverName,
        driverPhoneNumber: prev.driverPhoneNumber,
      }));

      return {
        ok: true as const,
        batchId,
        dispatches: orderedDeals.map((deal) => ({
          dealId: deal.id,
          dispatch: toAdminDispatchSummary(createdByDeal.get(deal.id), deal)!,
        })),
        totalQuantityQuintals,
        capacityExceeded,
        message,
        whatsappUrl: buildWhatsAppUrl(driver.driverPhoneNumber, message),
        previousDrivers,
      };
    });

    if (!result.ok) {
      if (result.kind === "driver_missing") return c.json({ error: "Selected driver not found." }, 404);
      if (result.kind === "driver_inactive") {
        return c.json({ error: "That driver is inactive. Reactivate them or choose another driver." }, 409);
      }
      if (result.kind === "missing") return c.json({ error: "One or more selected deals were not found." }, 404);
      if (result.kind === "closed") {
        return c.json({ error: "One or more selected deals are no longer open." }, 409);
      }
      if (result.kind === "collected") {
        return c.json({ error: "One or more selected deals have already been collected." }, 409);
      }
      return c.json({ error: "Every selected deal must have a pickup location before dispatching." }, 409);
    }

    return c.json(
      {
        batchId: result.batchId,
        dispatches: result.dispatches,
        totalQuantityQuintals: result.totalQuantityQuintals,
        capacityExceeded: result.capacityExceeded,
        message: result.message,
        whatsappUrl: result.whatsappUrl,
        previousDrivers: result.previousDrivers,
      },
      201,
    );
  });
});

export default routes;
