ALTER TABLE "ingestion_job" ADD COLUMN "heartbeat_at" timestamp;--> statement-breakpoint
ALTER TABLE "ingestion_job" ADD COLUMN "next_attempt_at" timestamp;