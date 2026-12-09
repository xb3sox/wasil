DROP INDEX "whatsapp_send_job_status_next_idx";--> statement-breakpoint
ALTER TABLE "whatsapp_send_job" ADD COLUMN "bulk" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "whatsapp_send_job_status_next_idx" ON "whatsapp_send_job" USING btree ("status","bulk","next_attempt_at");