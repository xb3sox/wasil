CREATE TYPE "public"."whatsapp_send_job_status" AS ENUM('queued', 'sending', 'done', 'failed');--> statement-breakpoint
ALTER TYPE "public"."message_delivery_status" ADD VALUE 'read' BEFORE 'failed';--> statement-breakpoint
CREATE TABLE "whatsapp_send_job" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"message_id" text NOT NULL,
	"status" "whatsapp_send_job_status" DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp DEFAULT now() NOT NULL,
	"last_error" text,
	"started_at" timestamp,
	"completed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "whatsapp_send_job" ADD CONSTRAINT "whatsapp_send_job_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_send_job" ADD CONSTRAINT "whatsapp_send_job_message_id_message_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."message"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_send_job_message_idx" ON "whatsapp_send_job" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "whatsapp_send_job_status_next_idx" ON "whatsapp_send_job" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "whatsapp_send_job_workspace_idx" ON "whatsapp_send_job" USING btree ("workspace_id");