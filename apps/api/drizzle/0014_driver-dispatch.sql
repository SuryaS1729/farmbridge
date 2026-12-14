CREATE TABLE "deal_dispatches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deal_id" uuid NOT NULL,
	"batch_id" uuid,
	"stop_order" integer,
	"driver_id" uuid,
	"driver_name" text NOT NULL,
	"driver_phone_number" text NOT NULL,
	"vehicle_number" text,
	"status" text DEFAULT 'active' NOT NULL,
	"channel" text DEFAULT 'whatsapp_link' NOT NULL,
	"instructions" text,
	"sent_pickup_date" date,
	"sent_pickup_location" text,
	"sent_maps_url" text,
	"sent_quantity_kg" numeric(12, 3) NOT NULL,
	"dispatched_by" text NOT NULL,
	"dispatched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_resent_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"ended_reason" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deal_dispatches_status_check" CHECK ("deal_dispatches"."status" IN ('active', 'reassigned', 'cancelled', 'completed')),
	CONSTRAINT "deal_dispatches_channel_check" CHECK ("deal_dispatches"."channel" IN ('whatsapp_link', 'manual_copy', 'whatsapp_api', 'arattai_api')),
	CONSTRAINT "deal_dispatches_driver_name_length_check" CHECK (length(trim("deal_dispatches"."driver_name")) between 2 and 80),
	CONSTRAINT "deal_dispatches_driver_phone_length_check" CHECK (length(trim("deal_dispatches"."driver_phone_number")) between 10 and 20),
	CONSTRAINT "deal_dispatches_stop_order_positive_check" CHECK ("deal_dispatches"."stop_order" is null or "deal_dispatches"."stop_order" > 0),
	CONSTRAINT "deal_dispatches_instructions_length_check" CHECK ("deal_dispatches"."instructions" is null or length("deal_dispatches"."instructions") <= 500),
	CONSTRAINT "deal_dispatches_ended_reason_length_check" CHECK ("deal_dispatches"."ended_reason" is null or length("deal_dispatches"."ended_reason") <= 500)
);
--> statement-breakpoint
CREATE TABLE "drivers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"phone_number" text NOT NULL,
	"vehicle_number" text,
	"vehicle_capacity_quintals" numeric(8, 2),
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "drivers_name_length_check" CHECK (length(trim("drivers"."name")) between 2 and 80),
	CONSTRAINT "drivers_phone_length_check" CHECK (length(trim("drivers"."phone_number")) between 10 and 20),
	CONSTRAINT "drivers_vehicle_number_length_check" CHECK ("drivers"."vehicle_number" is null or length(trim("drivers"."vehicle_number")) between 2 and 30),
	CONSTRAINT "drivers_capacity_positive_check" CHECK ("drivers"."vehicle_capacity_quintals" is null or "drivers"."vehicle_capacity_quintals" > 0),
	CONSTRAINT "drivers_notes_length_check" CHECK ("drivers"."notes" is null or length("drivers"."notes") <= 500)
);
--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "pickup_latitude" numeric(9, 6);--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "pickup_longitude" numeric(9, 6);--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "pickup_maps_url" text;--> statement-breakpoint
ALTER TABLE "farmer_addresses" ADD COLUMN "latitude" numeric(9, 6);--> statement-breakpoint
ALTER TABLE "farmer_addresses" ADD COLUMN "longitude" numeric(9, 6);--> statement-breakpoint
ALTER TABLE "farmer_addresses" ADD COLUMN "maps_url" text;--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "pickup_latitude" numeric(9, 6);--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "pickup_longitude" numeric(9, 6);--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "pickup_maps_url" text;--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD CONSTRAINT "deal_dispatches_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD CONSTRAINT "deal_dispatches_driver_id_drivers_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD CONSTRAINT "deal_dispatches_dispatched_by_user_id_fk" FOREIGN KEY ("dispatched_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "deal_dispatches_one_active_per_deal_idx" ON "deal_dispatches" USING btree ("deal_id") WHERE "deal_dispatches"."status" = 'active';--> statement-breakpoint
CREATE INDEX "deal_dispatches_deal_history_idx" ON "deal_dispatches" USING btree ("deal_id","dispatched_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "deal_dispatches_batch_idx" ON "deal_dispatches" USING btree ("batch_id","stop_order");--> statement-breakpoint
CREATE UNIQUE INDEX "drivers_active_phone_unique_idx" ON "drivers" USING btree ("phone_number") WHERE "drivers"."is_active";--> statement-breakpoint
CREATE INDEX "drivers_active_name_idx" ON "drivers" USING btree ("is_active","name");--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_pickup_coords_together_check" CHECK (("deals"."pickup_latitude" is null) = ("deals"."pickup_longitude" is null));--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_pickup_latitude_range_check" CHECK ("deals"."pickup_latitude" is null or ("deals"."pickup_latitude" >= -90 and "deals"."pickup_latitude" <= 90));--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_pickup_longitude_range_check" CHECK ("deals"."pickup_longitude" is null or ("deals"."pickup_longitude" >= -180 and "deals"."pickup_longitude" <= 180));--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_pickup_maps_url_length_check" CHECK ("deals"."pickup_maps_url" is null or length(trim("deals"."pickup_maps_url")) between 10 and 500);--> statement-breakpoint
ALTER TABLE "farmer_addresses" ADD CONSTRAINT "farmer_addresses_coords_together_check" CHECK (("farmer_addresses"."latitude" is null) = ("farmer_addresses"."longitude" is null));--> statement-breakpoint
ALTER TABLE "farmer_addresses" ADD CONSTRAINT "farmer_addresses_latitude_range_check" CHECK ("farmer_addresses"."latitude" is null or ("farmer_addresses"."latitude" >= -90 and "farmer_addresses"."latitude" <= 90));--> statement-breakpoint
ALTER TABLE "farmer_addresses" ADD CONSTRAINT "farmer_addresses_longitude_range_check" CHECK ("farmer_addresses"."longitude" is null or ("farmer_addresses"."longitude" >= -180 and "farmer_addresses"."longitude" <= 180));--> statement-breakpoint
ALTER TABLE "farmer_addresses" ADD CONSTRAINT "farmer_addresses_maps_url_length_check" CHECK ("farmer_addresses"."maps_url" is null or length(trim("farmer_addresses"."maps_url")) between 10 and 500);--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_pickup_coords_together_check" CHECK (("offers"."pickup_latitude" is null) = ("offers"."pickup_longitude" is null));--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_pickup_latitude_range_check" CHECK ("offers"."pickup_latitude" is null or ("offers"."pickup_latitude" >= -90 and "offers"."pickup_latitude" <= 90));--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_pickup_longitude_range_check" CHECK ("offers"."pickup_longitude" is null or ("offers"."pickup_longitude" >= -180 and "offers"."pickup_longitude" <= 180));--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_pickup_maps_url_length_check" CHECK ("offers"."pickup_maps_url" is null or length(trim("offers"."pickup_maps_url")) between 10 and 500);