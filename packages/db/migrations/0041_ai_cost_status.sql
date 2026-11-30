CREATE TYPE "public"."ai_cost_status" AS ENUM('completed', 'aborted', 'errored');--> statement-breakpoint
ALTER TABLE "ai_cost_event" ADD COLUMN "status" "ai_cost_status" DEFAULT 'completed' NOT NULL;