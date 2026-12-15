ALTER TABLE "deal_dispatches" ADD COLUMN "handoff_otp" char(4);--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD COLUMN "handoff_otp_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD COLUMN "handoff_otp_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD CONSTRAINT "deal_dispatches_handoff_otp_check" CHECK ("deal_dispatches"."handoff_otp" is null or "deal_dispatches"."handoff_otp" ~ '^[0-9]{4}$');--> statement-breakpoint
ALTER TABLE "deal_dispatches" ADD CONSTRAINT "deal_dispatches_handoff_otp_attempts_check" CHECK ("deal_dispatches"."handoff_otp_attempts" >= 0);