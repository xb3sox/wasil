DO $$ BEGIN
  CREATE TYPE "public"."feedback_rating" AS ENUM('up', 'down');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."unresolved_inquiry_status" AS ENUM('open', 'resolved', 'dismissed');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
ALTER TABLE "agent" ADD COLUMN IF NOT EXISTS "business_hours" jsonb;--> statement-breakpoint
ALTER TABLE "agent" ADD COLUMN IF NOT EXISTS "prompt_variables" jsonb;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lead" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"agent_id" text NOT NULL,
	"conversation_id" text,
	"visitor_id" text NOT NULL,
	"name" text,
	"email" text NOT NULL,
	"phone" text,
	"company" text,
	"metadata" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "message_feedback" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"agent_id" text NOT NULL,
	"conversation_id" text NOT NULL,
	"message_id" text NOT NULL,
	"rating" "feedback_rating" NOT NULL,
	"comment" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "unresolved_inquiry" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"agent_id" text NOT NULL,
	"normalized_question" text NOT NULL,
	"sample_question" text NOT NULL,
	"occurrence_count" integer DEFAULT 1 NOT NULL,
	"last_conversation_id" text,
	"status" "unresolved_inquiry_status" DEFAULT 'open' NOT NULL,
	"resolved_source_id" text,
	"last_seen_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "lead" ADD CONSTRAINT "lead_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "lead" ADD CONSTRAINT "lead_agent_id_agent_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agent"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "lead" ADD CONSTRAINT "lead_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "message_feedback" ADD CONSTRAINT "message_feedback_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "message_feedback" ADD CONSTRAINT "message_feedback_agent_id_agent_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agent"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "message_feedback" ADD CONSTRAINT "message_feedback_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "message_feedback" ADD CONSTRAINT "message_feedback_message_id_message_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."message"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "unresolved_inquiry" ADD CONSTRAINT "unresolved_inquiry_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "unresolved_inquiry" ADD CONSTRAINT "unresolved_inquiry_agent_id_agent_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agent"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "unresolved_inquiry" ADD CONSTRAINT "unresolved_inquiry_last_conversation_id_conversation_id_fk" FOREIGN KEY ("last_conversation_id") REFERENCES "public"."conversation"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "unresolved_inquiry" ADD CONSTRAINT "unresolved_inquiry_resolved_source_id_data_source_id_fk" FOREIGN KEY ("resolved_source_id") REFERENCES "public"."data_source"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lead_workspace_agent_idx" ON "lead" USING btree ("workspace_id","agent_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lead_conversation_idx" ON "lead" USING btree ("conversation_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "message_feedback_message_idx" ON "message_feedback" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "message_feedback_workspace_agent_idx" ON "message_feedback" USING btree ("workspace_id","agent_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "unresolved_inquiry_agent_question_idx" ON "unresolved_inquiry" USING btree ("agent_id","normalized_question");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "unresolved_inquiry_workspace_agent_idx" ON "unresolved_inquiry" USING btree ("workspace_id","agent_id","status");
