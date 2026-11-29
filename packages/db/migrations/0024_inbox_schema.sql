CREATE TYPE "public"."conversation_handling_mode" AS ENUM('ai', 'human');--> statement-breakpoint
CREATE TYPE "public"."conversation_priority" AS ENUM('urgent', 'high', 'normal', 'low');--> statement-breakpoint
CREATE TYPE "public"."message_delivery_status" AS ENUM('pending', 'sent', 'delivered', 'failed');--> statement-breakpoint
CREATE TYPE "public"."notification_type" AS ENUM('escalation', 'lead', 'appointment', 'system');--> statement-breakpoint
ALTER TYPE "public"."conversation_channel" ADD VALUE 'whatsapp';--> statement-breakpoint
ALTER TYPE "public"."conversation_channel" ADD VALUE 'email';--> statement-breakpoint
ALTER TYPE "public"."conversation_status" ADD VALUE 'waiting';--> statement-breakpoint
ALTER TYPE "public"."conversation_status" ADD VALUE 'human_handling';--> statement-breakpoint
ALTER TYPE "public"."message_sender_type" ADD VALUE 'note';--> statement-breakpoint
ALTER TYPE "public"."message_sender_type" ADD VALUE 'system';--> statement-breakpoint
CREATE TABLE "contact" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text,
	"phone" text,
	"email" text,
	"visitor_id" text,
	"channel" "conversation_channel",
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "canned_response" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversation_label" (
	"conversation_id" text NOT NULL,
	"label_id" text NOT NULL,
	"workspace_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "conversation_label_conversation_id_label_id_pk" PRIMARY KEY("conversation_id","label_id")
);
--> statement-breakpoint
CREATE TABLE "label" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text NOT NULL,
	"color" text DEFAULT 'primary' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"type" "notification_type" NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"resource_ref" text,
	"read_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "handling_mode" "conversation_handling_mode" DEFAULT 'ai' NOT NULL;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "priority" "conversation_priority" DEFAULT 'normal' NOT NULL;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "assigned_user_id" text;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "contact_id" text;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "escalation_reason" text;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "ai_summary" text;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "ai_summary_at" timestamp;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "pinned" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "pinned_at" timestamp;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "unread_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "last_message_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "sender_ref" text;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "delivery_status" "message_delivery_status" DEFAULT 'sent' NOT NULL;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "provider_message_id" text;--> statement-breakpoint
-- Backfill: existing threads sort by their real last activity, not migration time.
UPDATE "conversation" AS c SET "last_message_at" = COALESCE((SELECT max(m."created_at") FROM "message" AS m WHERE m."conversation_id" = c."id"), c."created_at");--> statement-breakpoint
ALTER TABLE "contact" ADD CONSTRAINT "contact_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "canned_response" ADD CONSTRAINT "canned_response_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_label" ADD CONSTRAINT "conversation_label_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_label" ADD CONSTRAINT "conversation_label_label_id_label_id_fk" FOREIGN KEY ("label_id") REFERENCES "public"."label"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_label" ADD CONSTRAINT "conversation_label_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "label" ADD CONSTRAINT "label_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "contact_workspace_phone_idx" ON "contact" USING btree ("workspace_id","phone");--> statement-breakpoint
CREATE INDEX "contact_workspace_email_idx" ON "contact" USING btree ("workspace_id","email");--> statement-breakpoint
CREATE INDEX "contact_workspace_visitor_idx" ON "contact" USING btree ("workspace_id","visitor_id");--> statement-breakpoint
CREATE INDEX "canned_response_workspace_idx" ON "canned_response" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "conversation_label_workspace_label_idx" ON "conversation_label" USING btree ("workspace_id","label_id");--> statement-breakpoint
CREATE INDEX "conversation_label_label_idx" ON "conversation_label" USING btree ("label_id");--> statement-breakpoint
CREATE UNIQUE INDEX "label_workspace_name_idx" ON "label" USING btree ("workspace_id","name");--> statement-breakpoint
CREATE INDEX "notification_workspace_read_created_idx" ON "notification" USING btree ("workspace_id","read_at","created_at");--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_assigned_user_id_user_id_fk" FOREIGN KEY ("assigned_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conversation_workspace_status_last_msg_idx" ON "conversation" USING btree ("workspace_id","status","last_message_at");--> statement-breakpoint
CREATE INDEX "conversation_workspace_handling_last_msg_idx" ON "conversation" USING btree ("workspace_id","handling_mode","last_message_at");--> statement-breakpoint
CREATE INDEX "conversation_workspace_pinned_last_msg_idx" ON "conversation" USING btree ("workspace_id","pinned","last_message_at");--> statement-breakpoint
CREATE INDEX "conversation_workspace_contact_last_msg_idx" ON "conversation" USING btree ("workspace_id","contact_id","last_message_at");--> statement-breakpoint
CREATE INDEX "conversation_workspace_assignee_last_msg_idx" ON "conversation" USING btree ("workspace_id","assigned_user_id","last_message_at");--> statement-breakpoint
CREATE INDEX "conversation_contact_idx" ON "conversation" USING btree ("contact_id");--> statement-breakpoint
CREATE INDEX "conversation_assigned_user_idx" ON "conversation" USING btree ("assigned_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "message_provider_message_id_idx" ON "message" USING btree ("provider_message_id");