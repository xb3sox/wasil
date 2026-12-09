CREATE TYPE "public"."salla_store_event_type" AS ENUM('order_created', 'cart_abandoned');--> statement-breakpoint
CREATE TABLE "salla_store_event" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"type" "salla_store_event_type" NOT NULL,
	"merchant_id" text NOT NULL,
	"resource_id" text NOT NULL,
	"reference" text,
	"status" text,
	"total" numeric(14, 2),
	"currency" text,
	"item_count" integer,
	"customer_name" text,
	"customer_phone" text,
	"customer_email" text,
	"checkout_url" text,
	"occurred_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "salla_store_event" ADD CONSTRAINT "salla_store_event_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "salla_store_event_workspace_resource_idx" ON "salla_store_event" USING btree ("workspace_id","type","resource_id");--> statement-breakpoint
CREATE INDEX "salla_store_event_workspace_occurred_idx" ON "salla_store_event" USING btree ("workspace_id","occurred_at");