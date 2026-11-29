ALTER TABLE "whatsapp_send_job" ADD COLUMN "callback_id" text NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_send_job_callback_idx" ON "whatsapp_send_job" USING btree ("callback_id");