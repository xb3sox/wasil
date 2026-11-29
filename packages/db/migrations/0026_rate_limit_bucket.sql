CREATE TABLE "rate_limit_bucket" (
	"scope" text NOT NULL,
	"key" text NOT NULL,
	"window_start_ms" bigint NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"max_count" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "rate_limit_bucket_scope_key_window_start_ms_pk" PRIMARY KEY("scope","key","window_start_ms")
);
--> statement-breakpoint
CREATE INDEX "rate_limit_bucket_expires_at_idx" ON "rate_limit_bucket" USING btree ("expires_at");