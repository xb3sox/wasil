CREATE TYPE "public"."payment_event_type" AS ENUM('confirmed', 'refunded', 'voided', 'failed', 'rejected');--> statement-breakpoint
ALTER TYPE "public"."payment_attempt_status" ADD VALUE 'partially_refunded';--> statement-breakpoint
ALTER TYPE "public"."payment_attempt_status" ADD VALUE 'expired';--> statement-breakpoint
ALTER TYPE "public"."payment_status" ADD VALUE 'refunded';--> statement-breakpoint
CREATE TABLE "payment_event" (
	"id" text PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"reference_id" text NOT NULL,
	"attempt_id" text NOT NULL,
	"provider_payment_id" text NOT NULL,
	"type" "payment_event_type" NOT NULL,
	"amount" integer NOT NULL,
	"refunded_total" integer DEFAULT 0 NOT NULL,
	"currency" text NOT NULL,
	"period_effect" text DEFAULT 'none' NOT NULL,
	"reason" text,
	"occurred_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "payment_event_provider_providerPaymentId_type_refundedTotal_unique" UNIQUE("provider","provider_payment_id","type","refunded_total"),
	CONSTRAINT "payment_event_amount_nonnegative" CHECK ("payment_event"."amount" >= 0)
);
--> statement-breakpoint
ALTER TABLE "payment_attempt" ADD COLUMN "refunded_amount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_attempt" ADD COLUMN "next_reconcile_at" timestamp;--> statement-breakpoint
ALTER TABLE "payment_attempt" ADD COLUMN "reconcile_failures" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_attempt" ADD COLUMN "reconcile_claim" text;--> statement-breakpoint
CREATE INDEX "payment_event_reference_idx" ON "payment_event" USING btree ("reference_id","occurred_at");--> statement-breakpoint
CREATE INDEX "payment_event_attempt_idx" ON "payment_event" USING btree ("attempt_id");