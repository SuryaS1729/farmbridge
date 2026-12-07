import { and, asc, eq, gte, lt, lte } from "drizzle-orm";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";

import { getBusinessDate } from "../lib/business-date";
import { withVerifiedActor } from "../lib/with-verified-actor";
import {
  decimalToTenThousandths,
  kilogramPriceToQuintalPrice,
  normalizeKilogramPrice,
  publishDailyPriceSchema,
  quintalPriceToKilogramPrice,
} from "../validation/quotes";
import { commodities, dailyPrices, offerEvents, offers, priceRevisions } from "../db/schema";
import {
  decimalString,
  errorResponse,
  isoDate,
  jsonResponse,
  validationHook,
  verifiedActorErrors,
} from "../openapi/common";

const routes = new OpenAPIHono<{ Bindings: CloudflareBindings }>();

const todayPriceSchema = z
  .object({
    businessDate: isoDate,
    price: z
      .object({
        businessDate: isoDate,
        basePricePerKg: decimalString,
        basePricePerQuintal: decimalString,
        currency: z.string().openapi({ example: "INR" }),
      })
      .nullable()
      .openapi({ description: "Null until the admin publishes today's price." }),
  })
  .openapi("TodayPrice");

const getTodayPriceRoute = createRoute({
  method: "get",
  path: "/api/prices/today",
  tags: ["Prices"],
  summary: "Today's published cocoa base price",
  responses: {
    200: jsonResponse("Today's business date and price, if published.", todayPriceSchema),
    ...verifiedActorErrors,
  },
});

routes.openapi(getTodayPriceRoute, (c) =>
  withVerifiedActor(c, ["farmer", "admin"], async (db) => {
    const businessDate = getBusinessDate();
    const [price] = await db
      .select({
        businessDate: dailyPrices.businessDate,
        basePricePerKg: dailyPrices.basePricePerKg,
        basePricePerQuintal: dailyPrices.basePricePerKg,
        currency: dailyPrices.currency,
      })
      .from(dailyPrices)
      .innerJoin(commodities, eq(dailyPrices.commodityId, commodities.id))
      .where(
        and(
          eq(commodities.name, "Cocoa"),
          eq(dailyPrices.businessDate, businessDate),
          eq(dailyPrices.status, "published"),
        ),
      )
      .limit(1);

    return c.json({
      businessDate,
      price: price
        ? {
            ...price,
            basePricePerQuintal: kilogramPriceToQuintalPrice(price.basePricePerQuintal),
          }
        : null,
    }, 200);
  }),
);

// How far back each price-history range reaches, in days (today included).
const HISTORY_RANGE_DAYS = { week: 7, month: 30, year: 365 } as const;

function daysBefore(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

const historyRangeSchema = z
  .enum(["week", "month", "year"], { error: "range must be week, month or year." })
  .openapi("PriceHistoryRange");

const priceHistorySchema = z
  .object({
    range: historyRangeSchema,
    from: isoDate,
    to: isoDate,
    points: z.array(z.object({ businessDate: isoDate, basePricePerKg: decimalString })),
  })
  .openapi("PriceHistory");

const getPriceHistoryRoute = createRoute({
  method: "get",
  path: "/api/prices/history",
  tags: ["Prices"],
  summary: "Published cocoa prices for the last week, month or year",
  description: "Oldest first. Days with no published price are left out.",
  request: {
    query: z.object({ range: historyRangeSchema.default("month") }),
  },
  responses: {
    200: jsonResponse("Prices in the range.", priceHistorySchema),
    400: errorResponse("Unknown range."),
    ...verifiedActorErrors,
  },
});

routes.openapi(
  getPriceHistoryRoute,
  (c) => {
    const { range } = c.req.valid("query");

    return withVerifiedActor(c, ["farmer", "admin"], async (db) => {
      const businessDate = getBusinessDate();
      const from = daysBefore(businessDate, HISTORY_RANGE_DAYS[range] - 1);
      const points = await db
        .select({
          businessDate: dailyPrices.businessDate,
          basePricePerKg: dailyPrices.basePricePerKg,
        })
        .from(dailyPrices)
        .innerJoin(commodities, eq(dailyPrices.commodityId, commodities.id))
        .where(
          and(
            eq(commodities.name, "Cocoa"),
            eq(dailyPrices.status, "published"),
            gte(dailyPrices.businessDate, from),
            lte(dailyPrices.businessDate, businessDate),
          ),
        )
        .orderBy(asc(dailyPrices.businessDate));

      return c.json({ range, from, to: businessDate, points }, 200);
    });
  },
  validationHook(),
);

routes.post("/api/admin/prices/today", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Request body must be valid JSON." }, 400);
  }

  const parsed = publishDailyPriceSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "Invalid price.", fields: parsed.error.flatten().fieldErrors },
      400,
    );
  }

  return withVerifiedActor(c, ["admin"], async (db, actor) => {
    const businessDate = getBusinessDate();
    const basePricePerKg =
      parsed.data.priceUnit === "kg"
        ? normalizeKilogramPrice(parsed.data.basePrice)
        : quintalPriceToKilogramPrice(parsed.data.basePrice);
    const result = await db.transaction(async (tx) => {
      const [cocoa] = await tx
        .select({ id: commodities.id })
        .from(commodities)
        .where(and(eq(commodities.name, "Cocoa"), eq(commodities.isActive, true)))
        .limit(1);

      if (!cocoa) {
        return { kind: "cocoa_missing" as const };
      }

      const [existing] = await tx
        .select()
        .from(dailyPrices)
        .where(
          and(
            eq(dailyPrices.commodityId, cocoa.id),
            eq(dailyPrices.businessDate, businessDate),
          ),
        )
        .for("update");

      const now = new Date();
      const oldPrice = existing?.basePricePerKg ?? null;
      const [price] = existing
        ? await tx
            .update(dailyPrices)
            .set({
              basePricePerKg,
              status: "published",
              publishedAt: now,
              publishedBy: actor.id,
              updatedAt: now,
            })
            .where(eq(dailyPrices.id, existing.id))
            .returning()
        : await tx
            .insert(dailyPrices)
            .values({
              commodityId: cocoa.id,
              businessDate,
              basePricePerKg,
              status: "published",
              publishedAt: now,
              publishedBy: actor.id,
            })
            .onConflictDoUpdate({
              target: [dailyPrices.commodityId, dailyPrices.businessDate],
              set: {
                basePricePerKg,
                status: "published",
                publishedAt: now,
                publishedBy: actor.id,
                updatedAt: now,
              },
            })
            .returning();

      const changed =
        oldPrice === null ||
        decimalToTenThousandths(oldPrice) !== decimalToTenThousandths(basePricePerKg);

      if (changed) {
        await tx.insert(priceRevisions).values({
          dailyPriceId: price.id,
          oldPricePerKg: oldPrice,
          newPricePerKg: basePricePerKg,
          changedBy: actor.id,
        });
      }

      if (
        oldPrice !== null &&
        decimalToTenThousandths(basePricePerKg) > decimalToTenThousandths(oldPrice)
      ) {
        const invalidated = await tx
          .update(offers)
          .set({ status: "invalid_needs_revision", updatedAt: now })
          .where(
            and(
              eq(offers.dailyPriceId, price.id),
              eq(offers.status, "pending"),
              lt(offers.offeredPricePerKg, basePricePerKg),
            ),
          )
          .returning({ id: offers.id });

        if (invalidated.length > 0) {
          await tx.insert(offerEvents).values(
            invalidated.map(({ id }) => ({
              offerId: id,
              eventType: "invalidated_by_price_increase",
              oldValues: { status: "pending", basePricePerKg: oldPrice },
              newValues: { status: "invalid_needs_revision", basePricePerKg },
              reason: "Base price increased above the offered price.",
              actorType: "system",
            })),
          );
        }
      }

      return { kind: "published" as const, price };
    });

    if (result.kind === "cocoa_missing") {
      return c.json({ error: "The Cocoa commodity has not been seeded." }, 500);
    }

    return c.json({ price: result.price });
  });
});

export default routes;
