CREATE TABLE "storage_deletion" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"storage_path" text NOT NULL,
	"receipt_id" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp DEFAULT (clock_timestamp() AT TIME ZONE 'utc') NOT NULL,
	"last_error" text,
	"created_at" timestamp DEFAULT (clock_timestamp() AT TIME ZONE 'utc') NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "storage_deletion_path_idx" ON "storage_deletion" USING btree ("storage_path");--> statement-breakpoint
CREATE INDEX "storage_deletion_due_idx" ON "storage_deletion" USING btree ("next_attempt_at");--> statement-breakpoint
CREATE INDEX "storage_deletion_receipt_idx" ON "storage_deletion" USING btree ("receipt_id");