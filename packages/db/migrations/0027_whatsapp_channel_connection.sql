CREATE TYPE "public"."channel_connection_status" AS ENUM('pending', 'connected', 'disabled');--> statement-breakpoint
CREATE TYPE "public"."channel_type" AS ENUM('whatsapp');--> statement-breakpoint
CREATE TABLE "channel_connection" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"type" "channel_type" DEFAULT 'whatsapp' NOT NULL,
	"status" "channel_connection_status" DEFAULT 'pending' NOT NULL,
	"agent_id" text NOT NULL,
	"phone_number_id" text NOT NULL,
	"waba_id" text,
	"display_phone_number" text,
	"verify_token_hash" text,
	"access_token_encrypted" text,
	"app_secret_encrypted" text,
	"sandbox" boolean DEFAULT false NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "metadata" jsonb;--> statement-breakpoint
ALTER TABLE "channel_connection" ADD CONSTRAINT "channel_connection_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_connection" ADD CONSTRAINT "channel_connection_agent_id_agent_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agent"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_connection" ADD CONSTRAINT "channel_connection_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "channel_connection_phone_number_id_idx" ON "channel_connection" USING btree ("phone_number_id");--> statement-breakpoint
CREATE INDEX "channel_connection_workspace_idx" ON "channel_connection" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "channel_connection_verify_token_hash_idx" ON "channel_connection" USING btree ("verify_token_hash");