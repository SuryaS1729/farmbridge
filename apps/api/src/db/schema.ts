import { relations, sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const priceStatus = pgEnum("price_status", [
  "draft",
  "published",
  "withdrawn",
]);
export const offerStatus = pgEnum("offer_status", [
  "pending",
  "invalid_needs_revision",
  "accepted",
  "rejected",
  "withdrawn",
  "expired",
]);
export const dealStatus = pgEnum("deal_status", ["open", "completed", "cancelled"]);
// Payments happen outside the app; the admin records how each one was sent.
export const paymentMethod = pgEnum("payment_method", ["upi", "bank_transfer"]);

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
  phoneNumber: text("phone_number").unique(),
  phoneNumberVerified: boolean("phone_number_verified"),
  role: text("role", { enum: ["farmer", "admin"] })
    .default("farmer")
    .notNull(),
});

export const farmerProfile = pgTable("farmer_profiles", {
  id: uuid("id").defaultRandom().primaryKey(),
  authUserId: text("auth_user_id")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  // Onboarding details. Nullable because profiles created before onboarding
  // existed have none; the app asks for them until all five are filled in.
  aadhaarName: text("aadhaar_name"),
  village: text("village"),
  mandal: text("mandal"),
  farmSizeAcres: numeric("farm_size_acres", { precision: 8, scale: 2 }),
  cocoaTreeCount: integer("cocoa_tree_count"),
  onboardedAt: timestamp("onboarded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
}, (table) => [
  check(
    "farmer_profiles_farm_size_positive_check",
    sql`${table.farmSizeAcres} is null or ${table.farmSizeAcres} > 0`,
  ),
  check(
    "farmer_profiles_tree_count_positive_check",
    sql`${table.cocoaTreeCount} is null or ${table.cocoaTreeCount} > 0`,
  ),
]);

export const farmerAddresses = pgTable(
  "farmer_addresses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    farmerId: uuid("farmer_id")
      .notNull()
      .references(() => farmerProfile.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    address: text("address").notNull(),
    latitude: numeric("latitude", { precision: 9, scale: 6 }),
    longitude: numeric("longitude", { precision: 9, scale: 6 }),
    mapsUrl: text("maps_url"),
    isDefault: boolean("is_default").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "farmer_addresses_label_length_check",
      sql`length(trim(${table.label})) between 1 and 40`,
    ),
    check(
      "farmer_addresses_address_length_check",
      sql`length(trim(${table.address})) between 5 and 500`,
    ),
    check(
      "farmer_addresses_coords_together_check",
      sql`(${table.latitude} is null) = (${table.longitude} is null)`,
    ),
    check(
      "farmer_addresses_latitude_range_check",
      sql`${table.latitude} is null or (${table.latitude} >= -90 and ${table.latitude} <= 90)`,
    ),
    check(
      "farmer_addresses_longitude_range_check",
      sql`${table.longitude} is null or (${table.longitude} >= -180 and ${table.longitude} <= 180)`,
    ),
    check(
      "farmer_addresses_maps_url_length_check",
      sql`${table.mapsUrl} is null or length(trim(${table.mapsUrl})) between 10 and 500`,
    ),
    index("farmer_addresses_farmer_idx").on(table.farmerId, table.createdAt),
    uniqueIndex("farmer_addresses_one_default_idx")
      .on(table.farmerId)
      .where(sql`${table.isDefault}`),
  ],
);

// Restricted data: where the admin sends a farmer's money. The account number
// is encrypted by the API before it reaches the database (see
// lib/bank-details-crypto.ts); only the last four digits are stored in clear.
// A farmer can save several accounts and picks one on each quote. Removing an
// account only sets removed_at, so deals already paid into it still point at it.
export const farmerBankDetails = pgTable(
  "farmer_bank_details",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    farmerId: uuid("farmer_id")
      .notNull()
      .references(() => farmerProfile.id, { onDelete: "cascade" }),
    // The farmer's own name for it, e.g. "SBI savings".
    label: text("label").default("Bank account").notNull(),
    isDefault: boolean("is_default").default(false).notNull(),
    accountHolderName: text("account_holder_name").notNull(),
    accountNumberEncrypted: text("account_number_encrypted").notNull(),
    accountNumberLast4: char("account_number_last4", { length: 4 }).notNull(),
    ifsc: char("ifsc", { length: 11 }).notNull(),
    bankName: text("bank_name"),
    branchName: text("branch_name"),
    upiId: text("upi_id"),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "farmer_bank_details_label_length_check",
      sql`length(trim(${table.label})) between 1 and 40`,
    ),
    check(
      "farmer_bank_details_removed_not_default_check",
      sql`not (${table.isDefault} and ${table.removedAt} is not null)`,
    ),
    index("farmer_bank_details_farmer_idx").on(table.farmerId, table.createdAt),
    uniqueIndex("farmer_bank_details_one_default_idx")
      .on(table.farmerId)
      .where(sql`${table.isDefault}`),
    check(
      "farmer_bank_details_holder_name_length_check",
      sql`length(trim(${table.accountHolderName})) between 2 and 100`,
    ),
    check(
      "farmer_bank_details_last4_check",
      sql`${table.accountNumberLast4} ~ '^[0-9]{4}$'`,
    ),
    check(
      "farmer_bank_details_ifsc_check",
      sql`${table.ifsc} ~ '^[A-Z]{4}0[A-Z0-9]{6}$'`,
    ),
  ],
);

// Who saved, changed or revealed a farmer's bank details, and when.
// Never holds the account number itself.
export const farmerBankDetailEvents = pgTable(
  "farmer_bank_detail_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    farmerId: uuid("farmer_id")
      .notNull()
      .references(() => farmerProfile.id, { onDelete: "cascade" }),
    // Which saved account the event is about.
    bankDetailId: uuid("bank_detail_id").references(() => farmerBankDetails.id, { onDelete: "cascade" }),
    eventType: text("event_type", {
      enum: ["created", "updated", "revealed", "removed"],
    }).notNull(),
    // For "updated": the previous last four digits, so a changed account
    // can be shown to the admin before a payment goes out.
    previousAccountNumberLast4: char("previous_account_number_last4", { length: 4 }),
    actorType: text("actor_type", { enum: ["farmer", "admin"] }).notNull(),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "farmer_bank_detail_events_event_type_check",
      sql`${table.eventType} IN ('created', 'updated', 'revealed', 'removed')`,
    ),
    check(
      "farmer_bank_detail_events_actor_type_check",
      sql`${table.actorType} IN ('farmer', 'admin')`,
    ),
    index("farmer_bank_detail_events_history_idx").on(
      table.farmerId,
      table.createdAt.desc(),
    ),
    index("farmer_bank_detail_events_account_idx").on(
      table.bankDetailId,
      table.createdAt.desc(),
    ),
  ],
);

export const commodities = pgTable(
  "commodities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull().unique(),
    unit: text("unit").default("kg").notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [check("commodities_unit_check", sql`${table.unit} = 'kg'`)],
);

export const dailyPrices = pgTable(
  "daily_prices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    commodityId: uuid("commodity_id")
      .notNull()
      .references(() => commodities.id),
    businessDate: date("business_date").notNull(),
    basePricePerKg: numeric("base_price_per_kg", {
      precision: 12,
      scale: 4,
    }).notNull(),
    currency: char("currency", { length: 3 }).default("INR").notNull(),
    status: priceStatus("status").default("draft").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    publishedBy: text("published_by")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    unique("daily_prices_commodity_business_date_unique").on(
      table.commodityId,
      table.businessDate,
    ),
    check(
      "daily_prices_base_price_nonnegative_check",
      sql`${table.basePricePerKg} >= 0`,
    ),
    check(
      "daily_prices_published_at_check",
      sql`${table.status} <> 'published' OR ${table.publishedAt} IS NOT NULL`,
    ),
    check("daily_prices_inr_currency_check", sql`${table.currency} = 'INR'`),
    index("daily_prices_date_status_idx").on(
      table.businessDate.desc(),
      table.status,
    ),
  ],
);

export const priceRevisions = pgTable(
  "price_revisions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    dailyPriceId: uuid("daily_price_id")
      .notNull()
      .references(() => dailyPrices.id),
    oldPricePerKg: numeric("old_price_per_kg", { precision: 12, scale: 4 }),
    newPricePerKg: numeric("new_price_per_kg", {
      precision: 12,
      scale: 4,
    }).notNull(),
    changedBy: text("changed_by")
      .notNull()
      .references(() => user.id),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "price_revisions_new_price_nonnegative_check",
      sql`${table.newPricePerKg} >= 0`,
    ),
    index("price_revisions_price_time_idx").on(
      table.dailyPriceId,
      table.createdAt.desc(),
    ),
  ],
);

export const offers = pgTable(
  "offers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    farmerId: uuid("farmer_id")
      .notNull()
      .references(() => farmerProfile.id),
    dailyPriceId: uuid("daily_price_id")
      .notNull()
      .references(() => dailyPrices.id),
    offeredPricePerKg: numeric("offered_price_per_kg", {
      precision: 12,
      scale: 2,
    }).notNull(),
    quantityKg: numeric("quantity_kg", { precision: 12, scale: 3 }).notNull(),
    moisturePercent: numeric("moisture_percent").notNull(),
    beanCountPer100g: numeric("bean_count_per_100g").notNull(),
    readyOn: date("ready_on").notNull(),
    // Copy of the farmer's address at submission time. Null only for quotes
    // submitted before addresses were collected with the quote.
    pickupLocation: text("pickup_location"),
    pickupLatitude: numeric("pickup_latitude", { precision: 9, scale: 6 }),
    pickupLongitude: numeric("pickup_longitude", { precision: 9, scale: 6 }),
    pickupMapsUrl: text("pickup_maps_url"),
    // The account the farmer chose on the quote to be paid into.
    bankDetailId: uuid("bank_detail_id").references(() => farmerBankDetails.id),
    status: offerStatus("status").default("pending").notNull(),
    rejectionReason: text("rejection_reason"),
    submittedAt: timestamp("submitted_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check("offers_price_nonnegative_check", sql`${table.offeredPricePerKg} >= 0`),
    check("offers_quantity_positive_check", sql`${table.quantityKg} > 0`),
    check(
      "offers_moisture_percentage_check",
      sql`${table.moisturePercent} >= 0 AND ${table.moisturePercent} <= 100`,
    ),
    check("offers_bean_count_positive_check", sql`${table.beanCountPer100g} > 0`),
    check(
      "offers_expiry_after_submission_check",
      sql`${table.expiresAt} > ${table.submittedAt}`,
    ),
    check(
      "offers_pickup_coords_together_check",
      sql`(${table.pickupLatitude} is null) = (${table.pickupLongitude} is null)`,
    ),
    check(
      "offers_pickup_latitude_range_check",
      sql`${table.pickupLatitude} is null or (${table.pickupLatitude} >= -90 and ${table.pickupLatitude} <= 90)`,
    ),
    check(
      "offers_pickup_longitude_range_check",
      sql`${table.pickupLongitude} is null or (${table.pickupLongitude} >= -180 and ${table.pickupLongitude} <= 180)`,
    ),
    check(
      "offers_pickup_maps_url_length_check",
      sql`${table.pickupMapsUrl} is null or length(trim(${table.pickupMapsUrl})) between 10 and 500`,
    ),
    uniqueIndex("offers_one_active_per_farmer_idx")
      .on(table.farmerId)
      .where(
        sql`${table.status} IN ('pending', 'invalid_needs_revision')`,
      ),
    index("offers_admin_queue_idx").on(
      table.status,
      table.submittedAt.desc(),
    ),
    index("offers_farmer_history_idx").on(
      table.farmerId,
      table.createdAt.desc(),
    ),
    index("offers_daily_price_idx").on(table.dailyPriceId),
  ],
);

export const offerEvents = pgTable(
  "offer_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    offerId: uuid("offer_id")
      .notNull()
      .references(() => offers.id),
    eventType: text("event_type").notNull(),
    oldValues: jsonb("old_values"),
    newValues: jsonb("new_values"),
    reason: text("reason"),
    actorType: text("actor_type").notNull(),
    actorId: text("actor_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "offer_events_event_type_nonempty_check",
      sql`length(trim(${table.eventType})) > 0`,
    ),
    check(
      "offer_events_actor_type_check",
      sql`${table.actorType} IN ('farmer', 'admin', 'system')`,
    ),
    index("offer_events_history_idx").on(table.offerId, table.createdAt.desc()),
  ],
);

export const deals = pgTable(
  "deals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    offerId: uuid("offer_id")
      .notNull()
      .unique()
      .references(() => offers.id),
    farmerId: uuid("farmer_id")
      .notNull()
      .references(() => farmerProfile.id),
    acceptedBy: text("accepted_by")
      .notNull()
      .references(() => user.id),
    offeredPricePerKg: numeric("offered_price_per_kg", {
      precision: 12,
      scale: 2,
    }).notNull(),
    quantityKg: numeric("quantity_kg", { precision: 12, scale: 3 }).notNull(),
    moisturePercent: numeric("moisture_percent").notNull(),
    beanCountPer100g: numeric("bean_count_per_100g").notNull(),
    readyOn: date("ready_on").notNull(),
    pickupLocation: text("pickup_location"),
    pickupLatitude: numeric("pickup_latitude", { precision: 9, scale: 6 }),
    pickupLongitude: numeric("pickup_longitude", { precision: 9, scale: 6 }),
    pickupMapsUrl: text("pickup_maps_url"),
    // The account the admin pays into: copied from the quote at acceptance; the
    // farmer can switch it until the first payment is recorded.
    bankDetailId: uuid("bank_detail_id").references(() => farmerBankDetails.id),
    pickupScheduledOn: date("pickup_scheduled_on"),
    pickupScheduledAt: timestamp("pickup_scheduled_at", { withTimezone: true }),
    pickupScheduledBy: text("pickup_scheduled_by").references(() => user.id),
    collectedOn: date("collected_on"),
    collectedWeightKg: numeric("collected_weight_kg", { precision: 12, scale: 3 }),
    collectionRecordedAt: timestamp("collection_recorded_at", { withTimezone: true }),
    collectionRecordedBy: text("collection_recorded_by").references(() => user.id),
    // Inspection after collection: how much of the collected cocoa the buying team
    // accepted. The amount owed is this weight times the agreed price per kg.
    acceptedWeightKg: numeric("accepted_weight_kg", { precision: 12, scale: 3 }),
    inspectionNotes: text("inspection_notes"),
    inspectedAt: timestamp("inspected_at", { withTimezone: true }),
    inspectedBy: text("inspected_by").references(() => user.id),
    status: dealStatus("status").default("open").notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check("deals_price_positive_check", sql`${table.offeredPricePerKg} > 0`),
    check("deals_quantity_positive_check", sql`${table.quantityKg} > 0`),
    check(
      "deals_collected_weight_positive_check",
      sql`${table.collectedWeightKg} is null or ${table.collectedWeightKg} > 0`,
    ),
    check(
      "deals_collection_fields_together_check",
      sql`(${table.collectedOn} is null) = (${table.collectedWeightKg} is null)`,
    ),
    check(
      "deals_accepted_weight_within_collected_check",
      sql`${table.acceptedWeightKg} is null or (${table.collectedWeightKg} is not null and ${table.acceptedWeightKg} > 0 and ${table.acceptedWeightKg} <= ${table.collectedWeightKg})`,
    ),
    check(
      "deals_inspection_fields_together_check",
      sql`(${table.acceptedWeightKg} is null) = (${table.inspectedAt} is null)`,
    ),
    check(
      "deals_inspection_notes_length_check",
      sql`${table.inspectionNotes} is null or length(${table.inspectionNotes}) <= 1000`,
    ),
    check(
      "deals_pickup_coords_together_check",
      sql`(${table.pickupLatitude} is null) = (${table.pickupLongitude} is null)`,
    ),
    check(
      "deals_pickup_latitude_range_check",
      sql`${table.pickupLatitude} is null or (${table.pickupLatitude} >= -90 and ${table.pickupLatitude} <= 90)`,
    ),
    check(
      "deals_pickup_longitude_range_check",
      sql`${table.pickupLongitude} is null or (${table.pickupLongitude} >= -180 and ${table.pickupLongitude} <= 180)`,
    ),
    check(
      "deals_pickup_maps_url_length_check",
      sql`${table.pickupMapsUrl} is null or length(trim(${table.pickupMapsUrl})) between 10 and 500`,
    ),
    index("deals_farmer_history_idx").on(table.farmerId, table.acceptedAt.desc()),
    index("deals_status_idx").on(table.status, table.acceptedAt.desc()),
  ],
);

// Money the admin sent a farmer for a deal, outside the app. A deal can be paid in
// parts. A wrong entry is voided with a reason, never deleted, so the trail stays whole.
export const dealPayments = pgTable(
  "deal_payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => deals.id),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    paidOn: date("paid_on").notNull(),
    method: paymentMethod("method").notNull(),
    // UTR or UPI transaction ID, so the farmer and admin can trace it with the bank.
    reference: text("reference"),
    note: text("note"),
    recordedBy: text("recorded_by")
      .notNull()
      .references(() => user.id),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedBy: text("voided_by").references(() => user.id),
    voidReason: text("void_reason"),
  },
  (table) => [
    check("deal_payments_amount_positive_check", sql`${table.amount} > 0`),
    check(
      "deal_payments_reference_length_check",
      sql`${table.reference} is null or length(trim(${table.reference})) between 1 and 100`,
    ),
    check(
      "deal_payments_note_length_check",
      sql`${table.note} is null or length(${table.note}) <= 500`,
    ),
    check(
      "deal_payments_void_fields_together_check",
      sql`(${table.voidedAt} is null) = (${table.voidedBy} is null) and (${table.voidedAt} is null) = (${table.voidReason} is null)`,
    ),
    check(
      "deal_payments_void_reason_nonempty_check",
      sql`${table.voidReason} is null or length(trim(${table.voidReason})) > 0`,
    ),
    index("deal_payments_deal_idx").on(table.dealId, table.paidOn.desc()),
  ],
);

// Admin-managed pickup drivers (regular fleet or frequent hired drivers). No login accounts in v1.
export const drivers = pgTable(
  "drivers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    phoneNumber: text("phone_number").notNull(),
    vehicleNumber: text("vehicle_number"),
    vehicleCapacityQuintals: numeric("vehicle_capacity_quintals", {
      precision: 8,
      scale: 2,
    }),
    notes: text("notes"),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check("drivers_name_length_check", sql`length(trim(${table.name})) between 2 and 80`),
    check("drivers_phone_length_check", sql`length(trim(${table.phoneNumber})) between 10 and 20`),
    check(
      "drivers_vehicle_number_length_check",
      sql`${table.vehicleNumber} is null or length(trim(${table.vehicleNumber})) between 2 and 30`,
    ),
    check(
      "drivers_capacity_positive_check",
      sql`${table.vehicleCapacityQuintals} is null or ${table.vehicleCapacityQuintals} > 0`,
    ),
    check(
      "drivers_notes_length_check",
      sql`${table.notes} is null or length(${table.notes}) <= 500`,
    ),
    uniqueIndex("drivers_active_phone_unique_idx")
      .on(table.phoneNumber)
      .where(sql`${table.isActive}`),
    index("drivers_active_name_idx").on(table.isActive, table.name),
  ],
);

// Tracks pickup handoffs from admin to a driver (single-deal or multi-stop batch).
// Driver details and sent pickup fields are snapshotted so history stays intact and edits flag as stale.
export const dealDispatches = pgTable(
  "deal_dispatches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => deals.id, { onDelete: "cascade" }),
    batchId: uuid("batch_id"),
    stopOrder: integer("stop_order"),
    driverId: uuid("driver_id").references(() => drivers.id, { onDelete: "set null" }),
    driverName: text("driver_name").notNull(),
    driverPhoneNumber: text("driver_phone_number").notNull(),
    vehicleNumber: text("vehicle_number"),
    status: text("status", {
      enum: ["active", "reassigned", "cancelled", "completed"],
    })
      .default("active")
      .notNull(),
    channel: text("channel", {
      enum: ["whatsapp_link", "manual_copy", "whatsapp_api", "arattai_api"],
    })
      .default("whatsapp_link")
      .notNull(),
    instructions: text("instructions"),
    sentPickupDate: date("sent_pickup_date"),
    sentPickupLocation: text("sent_pickup_location"),
    sentMapsUrl: text("sent_maps_url"),
    sentQuantityKg: numeric("sent_quantity_kg", { precision: 12, scale: 3 }).notNull(),
    dispatchedBy: text("dispatched_by")
      .notNull()
      .references(() => user.id),
    dispatchedAt: timestamp("dispatched_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    lastResentAt: timestamp("last_resent_at", { withTimezone: true }),
    // SHA-256 hex digest of the unguessable pickup-slip link token; shared across a batch run.
    slipTokenHash: text("slip_token_hash"),
    slipTokenExpiresAt: timestamp("slip_token_expires_at", { withTimezone: true }),
    // 4-digit pickup code shown only to the farmer; driver enters it on the pickup slip after weighing.
    handoffOtp: char("handoff_otp", { length: 4 }),
    handoffOtpAttempts: integer("handoff_otp_attempts").default(0).notNull(),
    handoffOtpVerifiedAt: timestamp("handoff_otp_verified_at", { withTimezone: true }),
    // Weight & optional scale photo reported by the driver via the no-login pickup slip.
    // Pre-fills admin Step 3 (Collect) rather than overwriting official collection directly.
    driverReportedWeightKg: numeric("driver_reported_weight_kg", { precision: 12, scale: 3 }),
    driverReportedUnit: text("driver_reported_unit", { enum: ["kg", "quintal"] }),
    driverReportedNote: text("driver_reported_note"),
    driverReportedPhotoKey: text("driver_reported_photo_key"),
    driverReportedAt: timestamp("driver_reported_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    endedReason: text("ended_reason"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "deal_dispatches_status_check",
      sql`${table.status} IN ('active', 'reassigned', 'cancelled', 'completed')`,
    ),
    check(
      "deal_dispatches_channel_check",
      sql`${table.channel} IN ('whatsapp_link', 'manual_copy', 'whatsapp_api', 'arattai_api')`,
    ),
    check(
      "deal_dispatches_driver_name_length_check",
      sql`length(trim(${table.driverName})) between 2 and 80`,
    ),
    check(
      "deal_dispatches_driver_phone_length_check",
      sql`length(trim(${table.driverPhoneNumber})) between 10 and 20`,
    ),
    check(
      "deal_dispatches_stop_order_positive_check",
      sql`${table.stopOrder} is null or ${table.stopOrder} > 0`,
    ),
    check(
      "deal_dispatches_instructions_length_check",
      sql`${table.instructions} is null or length(${table.instructions}) <= 500`,
    ),
    check(
      "deal_dispatches_ended_reason_length_check",
      sql`${table.endedReason} is null or length(${table.endedReason}) <= 500`,
    ),
    check(
      "deal_dispatches_reported_weight_positive_check",
      sql`${table.driverReportedWeightKg} is null or ${table.driverReportedWeightKg} > 0`,
    ),
    check(
      "deal_dispatches_reported_fields_together_check",
      sql`(${table.driverReportedWeightKg} is null) = (${table.driverReportedAt} is null)`,
    ),
    check(
      "deal_dispatches_reported_unit_check",
      sql`${table.driverReportedUnit} is null or ${table.driverReportedUnit} IN ('kg', 'quintal')`,
    ),
    check(
      "deal_dispatches_reported_note_length_check",
      sql`${table.driverReportedNote} is null or length(${table.driverReportedNote}) <= 500`,
    ),
    check(
      "deal_dispatches_handoff_otp_check",
      sql`${table.handoffOtp} is null or ${table.handoffOtp} ~ '^[0-9]{4}$'`,
    ),
    check(
      "deal_dispatches_handoff_otp_attempts_check",
      sql`${table.handoffOtpAttempts} >= 0`,
    ),
    uniqueIndex("deal_dispatches_one_active_per_deal_idx")
      .on(table.dealId)
      .where(sql`${table.status} = 'active'`),
    index("deal_dispatches_deal_history_idx").on(table.dealId, table.dispatchedAt.desc()),
    index("deal_dispatches_batch_idx").on(table.batchId, table.stopOrder),
    index("deal_dispatches_slip_token_idx").on(table.slipTokenHash),
  ],
);

// Farmer-initiated requests to move a scheduled pickup to another date.
// At most one pending request per deal; admin approval updates deals.pickupScheduledOn
// and flags any active driver dispatch as stale.
export const pickupRescheduleRequests = pgTable(
  "pickup_reschedule_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => deals.id, { onDelete: "cascade" }),
    currentPickupDate: date("current_pickup_date").notNull(),
    requestedPickupDate: date("requested_pickup_date").notNull(),
    reason: text("reason"),
    status: text("status", {
      enum: ["pending", "approved", "declined", "withdrawn", "cancelled"],
    })
      .default("pending")
      .notNull(),
    requestedBy: text("requested_by")
      .notNull()
      .references(() => user.id),
    requestedAt: timestamp("requested_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    decidedBy: text("decided_by").references(() => user.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    adminNote: text("admin_note"),
    approvedPickupDate: date("approved_pickup_date"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "pickup_reschedule_status_check",
      sql`${table.status} IN ('pending', 'approved', 'declined', 'withdrawn', 'cancelled')`,
    ),
    check(
      "pickup_reschedule_different_date_check",
      sql`${table.requestedPickupDate} <> ${table.currentPickupDate}`,
    ),
    check(
      "pickup_reschedule_reason_length_check",
      sql`${table.reason} is null or length(${table.reason}) <= 500`,
    ),
    check(
      "pickup_reschedule_admin_note_length_check",
      sql`${table.adminNote} is null or length(${table.adminNote}) <= 500`,
    ),
    uniqueIndex("pickup_reschedule_one_pending_per_deal_idx")
      .on(table.dealId)
      .where(sql`${table.status} = 'pending'`),
    index("pickup_reschedule_deal_history_idx").on(table.dealId, table.requestedAt.desc()),
  ],
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_userId_idx").on(table.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("account_userId_idx").on(table.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const userRelations = relations(user, ({ many, one }) => ({
  sessions: many(session),
  accounts: many(account),
  farmerProfile: one(farmerProfile),
}));

export const farmerProfileRelations = relations(farmerProfile, ({ one, many }) => ({
  user: one(user, {
    fields: [farmerProfile.authUserId],
    references: [user.id],
  }),
  addresses: many(farmerAddresses),
}));

export const farmerAddressRelations = relations(farmerAddresses, ({ one }) => ({
  farmer: one(farmerProfile, {
    fields: [farmerAddresses.farmerId],
    references: [farmerProfile.id],
  }),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));
