ALTER TABLE "deal_dispatches" ADD COLUMN "slip_token_hash" text;--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD COLUMN "slip_token_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD COLUMN "driver_reported_weight_kg" numeric(12, 3);--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD COLUMN "driver_reported_unit" text;--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD COLUMN "driver_reported_note" text;--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD COLUMN "driver_reported_photo_key" text;--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD COLUMN "driver_reported_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "deal_dispatches_slip_token_idx" ON "deal_dispatches" USING btree ("slip_token_hash");--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD CONSTRAINT "deal_dispatches_reported_weight_positive_check" CHECK ("deal_dispatches"."driver_reported_weight_kg" is null or "deal_dispatches"."driver_reported_weight_kg" > 0);--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD CONSTRAINT "deal_dispatches_reported_fields_together_check" CHECK (("deal_dispatches"."driver_reported_weight_kg" is null) = ("deal_dispatches"."driver_reported_at" is null));--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD CONSTRAINT "deal_dispatches_reported_unit_check" CHECK ("deal_dispatches"."driver_reported_unit" is null or "deal_dispatches"."driver_reported_unit" IN ('kg', 'quintal'));--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD CONSTRAINT "deal_dispatches_reported_note_length_check" CHECK ("deal_dispatches"."driver_reported_note" is null or length("deal_dispatches"."driver_reported_note") <= 500);