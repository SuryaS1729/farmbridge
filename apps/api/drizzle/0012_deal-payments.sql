CREATE TYPE "public"."payment_method" AS ENUM('upi', 'bank_transfer');--> statement-breakpoint
CREATE TABLE "deal_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deal_id" uuid NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"paid_on" date NOT NULL,
	"method" "payment_method" NOT NULL,
	"reference" text,
	"note" text,
	"recorded_by" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"voided_at" timestamp with time zone,
	"voided_by" text,
	"void_reason" text,
	CONSTRAINT "deal_payments_amount_positive_check" CHECK ("deal_payments"."amount" > 0),
	CONSTRAINT "deal_payments_reference_length_check" CHECK ("deal_payments"."reference" is null or length(trim("deal_payments"."reference")) between 1 and 100),
	CONSTRAINT "deal_payments_note_length_check" CHECK ("deal_payments"."note" is null or length("deal_payments"."note") <= 500),
	CONSTRAINT "deal_payments_void_fields_together_check" CHECK (("deal_payments"."voided_at" is null) = ("deal_payments"."voided_by" is null) and ("deal_payments"."voided_at" is null) = ("deal_payments"."void_reason" is null)),
	CONSTRAINT "deal_payments_void_reason_nonempty_check" CHECK ("deal_payments"."void_reason" is null or length(trim("deal_payments"."void_reason")) > 0)
);
--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "accepted_weight_kg" numeric(12, 3);--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "inspection_notes" text;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "inspected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "inspected_by" text;--> statement-breakpoint
ALTER TABLE "deal_payments" ADD CONSTRAINT "deal_payments_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_payments" ADD CONSTRAINT "deal_payments_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_payments" ADD CONSTRAINT "deal_payments_voided_by_user_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deal_payments_deal_idx" ON "deal_payments" USING btree ("deal_id","paid_on" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_inspected_by_user_id_fk" FOREIGN KEY ("inspected_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_accepted_weight_within_collected_check" CHECK ("deals"."accepted_weight_kg" is null or ("deals"."collected_weight_kg" is not null and "deals"."accepted_weight_kg" > 0 and "deals"."accepted_weight_kg" <= "deals"."collected_weight_kg"));--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_inspection_fields_together_check" CHECK (("deals"."accepted_weight_kg" is null) = ("deals"."inspected_at" is null));--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_inspection_notes_length_check" CHECK ("deals"."inspection_notes" is null or length("deals"."inspection_notes") <= 1000);