CREATE TYPE "public"."payment_attempt_status" AS ENUM('pending', 'paid', 'failed', 'refunded', 'voided', 'rejected');--> statement-breakpoint
CREATE TABLE "payment_attempt" (
	"id" text PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"reference_id" text NOT NULL,
	"variant_id" text NOT NULL,
	"amount" integer NOT NULL,
	"currency" text NOT NULL,
	"interval" text,
	"status" "payment_attempt_status" DEFAULT 'pending' NOT NULL,
	"provider_invoice_id" text,
	"provider_payment_id" text,
	"failure_reason" text,
	"subscription_id" text,
	"order_id" text,
	"paid_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "payment_attempt_provider_providerInvoiceId_unique" UNIQUE("provider","provider_invoice_id"),
	CONSTRAINT "payment_attempt_provider_providerPaymentId_unique" UNIQUE("provider","provider_payment_id"),
	CONSTRAINT "payment_attempt_amount_positive" CHECK ("payment_attempt"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "payment_attempt" ADD CONSTRAINT "payment_attempt_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."subscription"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_attempt" ADD CONSTRAINT "payment_attempt_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_attempt_reference_idx" ON "payment_attempt" USING btree ("reference_id");