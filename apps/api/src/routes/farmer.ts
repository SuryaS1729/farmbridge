import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { and, asc, desc, eq, sql } from "drizzle-orm";

import { farmerAddresses, farmerProfile, user } from "../db/schema";
import {
  addressColumns,
  createFarmerAddress,
  ensureFarmerProfileId,
  promoteNewestAddress,
} from "../lib/farmer-addresses";
import { withVerifiedActor } from "../lib/with-verified-actor";
import {
  createAddressSchema,
  MAX_ADDRESSES_PER_FARMER,
  saveAddressSchema,
} from "../validation/farmer-address";
import { saveFarmerProfileSchema } from "../validation/farmer-profile";
import {
  decimalString,
  errorResponse,
  jsonBody,
  jsonResponse,
  orNull,
  timestamp,
  validationHook,
  verifiedActorErrors,
} from "../openapi/common";

const routes = new OpenAPIHono<{ Bindings: CloudflareBindings }>();

const profileColumns = {
  aadhaarName: farmerProfile.aadhaarName,
  village: farmerProfile.village,
  mandal: farmerProfile.mandal,
  farmSizeAcres: farmerProfile.farmSizeAcres,
  cocoaTreeCount: farmerProfile.cocoaTreeCount,
  onboardedAt: farmerProfile.onboardedAt,
};

// ---------- Schemas ----------

const farmerProfileSchema = z
  .object({
    aadhaarName: z.string().nullable(),
    village: z.string().nullable(),
    mandal: z.string().nullable(),
    farmSizeAcres: decimalString.nullable(),
    cocoaTreeCount: z.number().int().nullable(),
    onboardedAt: timestamp.nullable(),
  })
  .openapi("FarmerProfile", {
    description: "Fields are null for profiles created before onboarding collected them.",
  });

const farmerAddressSchema = z
  .object({
    id: z.uuid(),
    label: z.string(),
    address: z.string(),
    isDefault: z.boolean(),
    createdAt: timestamp,
  })
  .openapi("FarmerAddress");

const addressIdParams = z.object({
  addressId: z.uuid({ error: "Invalid address ID." }).openapi({ param: { name: "addressId", in: "path" } }),
});

const addressNotFound = errorResponse("Address not found.");
const invalidAddress = errorResponse("Invalid address ID or address details.");

// ---------- Profile ----------

const getProfileRoute = createRoute({
  method: "get",
  path: "/api/farmer/profile",
  tags: ["Farmer"],
  summary: "The signed-in farmer's onboarding details",
  responses: {
    200: jsonResponse(
      "The profile, or null before onboarding.",
      z.object({ profile: orNull(farmerProfileSchema), onboarded: z.boolean() }),
    ),
    ...verifiedActorErrors,
  },
});

routes.openapi(getProfileRoute, (c) =>
  withVerifiedActor(c, ["farmer"], async (db, actor) => {
    const [profile] = await db
      .select(profileColumns)
      .from(farmerProfile)
      .where(eq(farmerProfile.authUserId, actor.id))
      .limit(1);

    return c.json({
      profile: profile ?? null,
      onboarded: Boolean(profile?.onboardedAt),
    }, 200);
  }),
);

const saveProfileRoute = createRoute({
  method: "post",
  path: "/api/farmer/profile",
  tags: ["Farmer"],
  summary: "Save the farmer's onboarding details",
  description: "Also replaces the account's placeholder name with the name as on Aadhaar.",
  request: { body: jsonBody(saveFarmerProfileSchema) },
  responses: {
    200: jsonResponse(
      "The saved profile.",
      z.object({ profile: farmerProfileSchema, onboarded: z.boolean() }),
    ),
    400: errorResponse("Invalid farm details."),
    ...verifiedActorErrors,
  },
});

routes.openapi(
  saveProfileRoute,
  (c) =>
  withVerifiedActor(c, ["farmer"], async (db, actor) => {
    const details = c.req.valid("json");
    const now = new Date();

    const profile = await db.transaction(async (tx) => {
      const [saved] = await tx
        .insert(farmerProfile)
        .values({ authUserId: actor.id, ...details, onboardedAt: now })
        .onConflictDoUpdate({
          target: farmerProfile.authUserId,
          // Keep the first onboarding time when details are edited later.
          set: {
            ...details,
            onboardedAt: sql`coalesce(${farmerProfile.onboardedAt}, ${now})`,
            updatedAt: now,
          },
        })
        .returning(profileColumns);

      // Replace the phone-number placeholder name set at sign-up.
      await tx
        .update(user)
        .set({ name: details.aadhaarName })
        .where(eq(user.id, actor.id));

      return saved;
    });

    return c.json({ profile, onboarded: true }, 200);
  }),
  validationHook(),
);

// ---------- Addresses ----------

const listAddressesRoute = createRoute({
  method: "get",
  path: "/api/farmer/addresses",
  tags: ["Farmer"],
  summary: "The farmer's saved pickup addresses",
  description: "Default address first, then oldest first.",
  responses: {
    200: jsonResponse("Saved addresses.", z.object({ addresses: z.array(farmerAddressSchema) })),
    ...verifiedActorErrors,
  },
});

routes.openapi(listAddressesRoute, (c) =>
  withVerifiedActor(c, ["farmer"], async (db, actor) => {
    const addresses = await db
      .select(addressColumns)
      .from(farmerAddresses)
      .innerJoin(farmerProfile, eq(farmerAddresses.farmerId, farmerProfile.id))
      .where(eq(farmerProfile.authUserId, actor.id))
      .orderBy(desc(farmerAddresses.isDefault), asc(farmerAddresses.createdAt));

    return c.json({ addresses }, 200);
  }),
);

const createAddressRoute = createRoute({
  method: "post",
  path: "/api/farmer/addresses",
  tags: ["Farmer"],
  summary: "Save a new pickup address",
  description: `The first address always becomes the default. Up to ${MAX_ADDRESSES_PER_FARMER} addresses.`,
  request: { body: jsonBody(createAddressSchema) },
  responses: {
    201: jsonResponse("The saved address.", z.object({ address: farmerAddressSchema })),
    400: errorResponse("Invalid address details."),
    409: errorResponse("The farmer already has the maximum number of addresses."),
    ...verifiedActorErrors,
  },
});

routes.openapi(
  createAddressRoute,
  (c) =>
  withVerifiedActor(c, ["farmer"], async (db, actor) => {
    const input = c.req.valid("json");
    const address = await db.transaction(async (tx) => {
      const farmerId = await ensureFarmerProfileId(tx, actor.id);
      return createFarmerAddress(tx, farmerId, input);
    });

    if (!address) {
      return c.json(
        { error: `You can save up to ${MAX_ADDRESSES_PER_FARMER} addresses. Delete one first.` },
        409,
      );
    }
    return c.json({ address }, 201);
  }),
  validationHook(),
);

const updateAddressRoute = createRoute({
  method: "patch",
  path: "/api/farmer/addresses/{addressId}",
  tags: ["Farmer"],
  summary: "Rename or edit a saved address",
  request: { params: addressIdParams, body: jsonBody(saveAddressSchema) },
  responses: {
    200: jsonResponse("The updated address.", z.object({ address: farmerAddressSchema })),
    400: invalidAddress,
    404: addressNotFound,
    ...verifiedActorErrors,
  },
});

routes.openapi(
  updateAddressRoute,
  (c) =>
  withVerifiedActor(c, ["farmer"], async (db, actor) => {
    const { addressId } = c.req.valid("param");
    const details = c.req.valid("json");

    const [address] = await db
      .update(farmerAddresses)
      .set({ label: details.label, address: details.address })
      .where(
        and(
          eq(farmerAddresses.id, addressId),
          sql`${farmerAddresses.farmerId} = (select ${farmerProfile.id} from ${farmerProfile} where ${farmerProfile.authUserId} = ${actor.id})`,
        ),
      )
      .returning(addressColumns);

    if (!address) return c.json({ error: "Address not found." }, 404);
    return c.json({ address }, 200);
  }),
  validationHook(),
);

const setDefaultAddressRoute = createRoute({
  method: "post",
  path: "/api/farmer/addresses/{addressId}/default",
  tags: ["Farmer"],
  summary: "Make a saved address the default",
  request: { params: addressIdParams },
  responses: {
    200: jsonResponse(
      "The address is now the default.",
      z.object({ id: z.uuid(), isDefault: z.boolean() }),
    ),
    400: errorResponse("Invalid address ID."),
    404: addressNotFound,
    ...verifiedActorErrors,
  },
});

routes.openapi(
  setDefaultAddressRoute,
  (c) =>
  withVerifiedActor(c, ["farmer"], async (db, actor) => {
    const { addressId } = c.req.valid("param");

    const found = await db.transaction(async (tx) => {
      const [target] = await tx
        .select({ id: farmerAddresses.id, farmerId: farmerAddresses.farmerId })
        .from(farmerAddresses)
        .innerJoin(farmerProfile, eq(farmerAddresses.farmerId, farmerProfile.id))
        .where(and(eq(farmerAddresses.id, addressId), eq(farmerProfile.authUserId, actor.id)))
        .for("update");
      if (!target) return false;

      await tx
        .update(farmerAddresses)
        .set({ isDefault: false })
        .where(and(eq(farmerAddresses.farmerId, target.farmerId), eq(farmerAddresses.isDefault, true)));
      await tx
        .update(farmerAddresses)
        .set({ isDefault: true })
        .where(eq(farmerAddresses.id, target.id));
      return true;
    });

    if (!found) return c.json({ error: "Address not found." }, 404);
    return c.json({ id: addressId, isDefault: true }, 200);
  }),
  validationHook(),
);

const deleteAddressRoute = createRoute({
  method: "delete",
  path: "/api/farmer/addresses/{addressId}",
  tags: ["Farmer"],
  summary: "Delete a saved address",
  description:
    "Quotes and deals keep their own copy of the address. Deleting the default promotes the newest remaining address.",
  request: { params: addressIdParams },
  responses: {
    200: jsonResponse(
      "The address was deleted.",
      z.object({ id: z.uuid(), deleted: z.boolean() }),
    ),
    400: errorResponse("Invalid address ID."),
    404: addressNotFound,
    ...verifiedActorErrors,
  },
});

routes.openapi(
  deleteAddressRoute,
  (c) =>
  withVerifiedActor(c, ["farmer"], async (db, actor) => {
    const { addressId } = c.req.valid("param");

    // Quotes and deals keep their own copy of the address, so deleting a
    // saved address never changes where an existing pickup goes.
    const found = await db.transaction(async (tx) => {
      const [target] = await tx
        .select({
          id: farmerAddresses.id,
          farmerId: farmerAddresses.farmerId,
          isDefault: farmerAddresses.isDefault,
        })
        .from(farmerAddresses)
        .innerJoin(farmerProfile, eq(farmerAddresses.farmerId, farmerProfile.id))
        .where(and(eq(farmerAddresses.id, addressId), eq(farmerProfile.authUserId, actor.id)))
        .for("update");
      if (!target) return false;

      await tx.delete(farmerAddresses).where(eq(farmerAddresses.id, target.id));
      if (target.isDefault) {
        await promoteNewestAddress(tx, target.farmerId);
      }
      return true;
    });

    if (!found) return c.json({ error: "Address not found." }, 404);
    return c.json({ id: addressId, deleted: true }, 200);
  }),
  validationHook(),
);

export default routes;
