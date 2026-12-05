CREATE TABLE "farmer_bank_detail_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"farmer_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"previous_account_number_last4" char(4),
	"actor_type" text NOT NULL,
	"actor_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "farmer_bank_detail_events_event_type_check" CHECK ("farmer_bank_detail_events"."event_type" IN ('created', 'updated', 'revealed')),
	CONSTRAINT "farmer_bank_detail_events_actor_type_check" CHECK ("farmer_bank_detail_events"."actor_type" IN ('farmer', 'admin'))
);
--> statement-breakpoint
CREATE TABLE "farmer_bank_details" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"farmer_id" uuid NOT NULL,
	"account_holder_name" text NOT NULL,
	"account_number_encrypted" text NOT NULL,
	"account_number_last4" char(4) NOT NULL,
	"ifsc" char(11) NOT NULL,
	"bank_name" text,
	"branch_name" text,
	"upi_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "farmer_bank_details_farmer_id_unique" UNIQUE("farmer_id"),
	CONSTRAINT "farmer_bank_details_holder_name_length_check" CHECK (length(trim("farmer_bank_details"."account_holder_name")) between 2 and 100),
	CONSTRAINT "farmer_bank_details_last4_check" CHECK ("farmer_bank_details"."account_number_last4" ~ '^[0-9]{4}$'),
	CONSTRAINT "farmer_bank_details_ifsc_check" CHECK ("farmer_bank_details"."ifsc" ~ '^[A-Z]{4}0[A-Z0-9]{6}$')
);
--> statement-breakpoint
ALTER TABLE "farmer_bank_detail_events" ADD CONSTRAINT "farmer_bank_detail_events_farmer_id_farmer_profiles_id_fk" FOREIGN KEY ("farmer_id") REFERENCES "public"."farmer_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "farmer_bank_detail_events" ADD CONSTRAINT "farmer_bank_detail_events_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "farmer_bank_details" ADD CONSTRAINT "farmer_bank_details_farmer_id_farmer_profiles_id_fk" FOREIGN KEY ("farmer_id") REFERENCES "public"."farmer_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "farmer_bank_detail_events_history_idx" ON "farmer_bank_detail_events" USING btree ("farmer_id","created_at" DESC NULLS LAST);