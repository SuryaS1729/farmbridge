CREATE TABLE "pickup_reschedule_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deal_id" uuid NOT NULL,
	"current_pickup_date" date NOT NULL,
	"requested_pickup_date" date NOT NULL,
	"reason" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"requested_by" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"admin_note" text,
	"approved_pickup_date" date,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pickup_reschedule_status_check" CHECK ("pickup_reschedule_requests"."status" IN ('pending', 'approved', 'declined', 'withdrawn', 'cancelled')),
	CONSTRAINT "pickup_reschedule_different_date_check" CHECK ("pickup_reschedule_requests"."requested_pickup_date" <> "pickup_reschedule_requests"."current_pickup_date"),
	CONSTRAINT "pickup_reschedule_reason_length_check" CHECK ("pickup_reschedule_requests"."reason" is null or length("pickup_reschedule_requests"."reason") <= 500),
	CONSTRAINT "pickup_reschedule_admin_note_length_check" CHECK ("pickup_reschedule_requests"."admin_note" is null or length("pickup_reschedule_requests"."admin_note") <= 500)
);
--> statement-breakpoint
ALTER TABLE "pickup_reschedule_requests" ADD CONSTRAINT "pickup_reschedule_requests_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickup_reschedule_requests" ADD CONSTRAINT "pickup_reschedule_requests_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pickup_reschedule_requests" ADD CONSTRAINT "pickup_reschedule_requests_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pickup_reschedule_one_pending_per_deal_idx" ON "pickup_reschedule_requests" USING btree ("deal_id") WHERE "pickup_reschedule_requests"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "pickup_reschedule_deal_history_idx" ON "pickup_reschedule_requests" USING btree ("deal_id","requested_at" DESC NULLS LAST);