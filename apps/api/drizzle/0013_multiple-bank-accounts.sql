ALTER TABLE "farmer_bank_details" DROP CONSTRAINT "farmer_bank_details_farmer_id_unique";--> statement-breakpoint
ALTER TABLE "farmer_bank_detail_events" DROP CONSTRAINT "farmer_bank_detail_events_event_type_check";--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "bank_detail_id" uuid;--> statement-breakpoint
ALTER TABLE "farmer_bank_detail_events" ADD COLUMN "bank_detail_id" uuid;--> statement-breakpoint
ALTER TABLE "farmer_bank_details" ADD COLUMN "label" text DEFAULT 'Bank account' NOT NULL;--> statement-breakpoint
ALTER TABLE "farmer_bank_details" ADD COLUMN "is_default" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "farmer_bank_details" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "bank_detail_id" uuid;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_bank_detail_id_farmer_bank_details_id_fk" FOREIGN KEY ("bank_detail_id") REFERENCES "public"."farmer_bank_details"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "farmer_bank_detail_events" ADD CONSTRAINT "farmer_bank_detail_events_bank_detail_id_farmer_bank_details_id_fk" FOREIGN KEY ("bank_detail_id") REFERENCES "public"."farmer_bank_details"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_bank_detail_id_farmer_bank_details_id_fk" FOREIGN KEY ("bank_detail_id") REFERENCES "public"."farmer_bank_details"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "farmer_bank_detail_events_account_idx" ON "farmer_bank_detail_events" USING btree ("bank_detail_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "farmer_bank_details_farmer_idx" ON "farmer_bank_details" USING btree ("farmer_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "farmer_bank_details_one_default_idx" ON "farmer_bank_details" USING btree ("farmer_id") WHERE "farmer_bank_details"."is_default";--> statement-breakpoint
ALTER TABLE "farmer_bank_detail_events" ADD CONSTRAINT "farmer_bank_detail_events_event_type_check" CHECK ("farmer_bank_detail_events"."event_type" IN ('created', 'updated', 'revealed', 'removed'));--> statement-breakpoint
ALTER TABLE "farmer_bank_details" ADD CONSTRAINT "farmer_bank_details_label_length_check" CHECK (length(trim("farmer_bank_details"."label")) between 1 and 40);--> statement-breakpoint
ALTER TABLE "farmer_bank_details" ADD CONSTRAINT "farmer_bank_details_removed_not_default_check" CHECK (not ("farmer_bank_details"."is_default" and "farmer_bank_details"."removed_at" is not null));