ALTER TABLE "message" ADD COLUMN "delivery_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "next_attempt_at" timestamp;--> statement-breakpoint
CREATE INDEX "message_email_outbox_due_idx" ON "message" USING btree ("next_attempt_at") WHERE "message"."delivery_status" = 'pending' and "message"."next_attempt_at" is not null;--> statement-breakpoint
-- Issue #211: queue appointment notice emails left pending before the outbox existed (the claim fails ones older than its max age instead of sending them).
UPDATE "message" SET "next_attempt_at" = (now() AT TIME ZONE 'utc') WHERE "delivery_status" = 'pending' AND "metadata" -> 'appointmentNotice' ->> 'channel' = 'email';
