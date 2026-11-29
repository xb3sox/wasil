CREATE TYPE "public"."appointment_status" AS ENUM('requested', 'confirmed', 'rescheduled', 'rejected', 'cancelled', 'completed');--> statement-breakpoint
CREATE TYPE "public"."lead_status" AS ENUM('new', 'contacted', 'qualified', 'converted', 'lost');--> statement-breakpoint
CREATE TABLE "appointment_request" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"agent_id" text NOT NULL,
	"conversation_id" text NOT NULL,
	"contact_id" text,
	"source_message_id" text,
	"service" text,
	"requested_at" timestamp with time zone,
	"requested_time_text" text,
	"timezone" text DEFAULT 'Asia/Riyadh' NOT NULL,
	"notes" text,
	"status" "appointment_status" DEFAULT 'requested' NOT NULL,
	"confirmed_at" timestamp with time zone,
	"staff_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lead" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN "contact_id" text;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN "status" "lead_status" DEFAULT 'new' NOT NULL;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN "interest" text;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN "source" "conversation_channel" DEFAULT 'widget' NOT NULL;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN "assigned_user_id" text;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN "updated_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "appointment_request" ADD CONSTRAINT "appointment_request_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_request" ADD CONSTRAINT "appointment_request_agent_id_agent_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agent"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_request" ADD CONSTRAINT "appointment_request_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_request" ADD CONSTRAINT "appointment_request_source_message_id_message_id_fk" FOREIGN KEY ("source_message_id") REFERENCES "public"."message"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_request" ADD CONSTRAINT "appointment_request_staff_user_id_user_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_request" ADD CONSTRAINT "appointment_request_conversation_workspace_fk" FOREIGN KEY ("conversation_id","workspace_id") REFERENCES "public"."conversation"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "appointment_request_source_message_idx" ON "appointment_request" USING btree ("source_message_id");--> statement-breakpoint
CREATE INDEX "appointment_request_workspace_status_created_idx" ON "appointment_request" USING btree ("workspace_id","status","created_at");--> statement-breakpoint
CREATE INDEX "appointment_request_workspace_created_idx" ON "appointment_request" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "appointment_request_workspace_requested_idx" ON "appointment_request" USING btree ("workspace_id","requested_at");--> statement-breakpoint
CREATE INDEX "appointment_request_conversation_idx" ON "appointment_request" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "appointment_request_contact_idx" ON "appointment_request" USING btree ("contact_id");--> statement-breakpoint
CREATE INDEX "appointment_request_staff_user_idx" ON "appointment_request" USING btree ("staff_user_id");--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_assigned_user_id_user_id_fk" FOREIGN KEY ("assigned_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lead_workspace_status_created_idx" ON "lead" USING btree ("workspace_id","status","created_at");--> statement-breakpoint
CREATE INDEX "lead_workspace_created_idx" ON "lead" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "lead_contact_idx" ON "lead" USING btree ("contact_id");--> statement-breakpoint
CREATE INDEX "lead_assigned_user_idx" ON "lead" USING btree ("assigned_user_id");--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_has_identity_check" CHECK ("lead"."name" is not null or "lead"."phone" is not null or "lead"."email" is not null);--> statement-breakpoint
-- Hand-written (not expressible in drizzle): a lead / appointment request may
-- only link a contact of its own workspace; deleting the contact clears
-- contact_id only.
ALTER TABLE "lead" ADD CONSTRAINT "lead_contact_workspace_fk" FOREIGN KEY ("contact_id","workspace_id") REFERENCES "public"."contact"("id","workspace_id") ON DELETE SET NULL ("contact_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_request" ADD CONSTRAINT "appointment_request_contact_workspace_fk" FOREIGN KEY ("contact_id","workspace_id") REFERENCES "public"."contact"("id","workspace_id") ON DELETE SET NULL ("contact_id") ON UPDATE no action;--> statement-breakpoint
-- Data-preserving backfill: existing leads take their conversation's channel
-- and contact.
UPDATE "lead" SET "source" = c."channel", "contact_id" = c."contact_id" FROM "conversation" c WHERE c."id" = "lead"."conversation_id" AND c."workspace_id" = "lead"."workspace_id";
