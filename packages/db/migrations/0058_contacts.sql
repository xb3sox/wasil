CREATE TYPE "public"."contact_field_type" AS ENUM('text', 'number', 'date', 'select');--> statement-breakpoint
CREATE TABLE "contact_field" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"type" "contact_field_type" DEFAULT 'text' NOT NULL,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "contact_field_id_workspace_unique" UNIQUE("id","workspace_id")
);
--> statement-breakpoint
CREATE TABLE "contact_note" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"contact_id" text NOT NULL,
	"author_user_id" text,
	"body" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contact_segment" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text NOT NULL,
	"filter" jsonb NOT NULL,
	"created_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "email_trusted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "custom_fields" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "contact_field" ADD CONSTRAINT "contact_field_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_note" ADD CONSTRAINT "contact_note_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_note" ADD CONSTRAINT "contact_note_author_user_id_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_note" ADD CONSTRAINT "contact_note_contact_workspace_fk" FOREIGN KEY ("contact_id","workspace_id") REFERENCES "public"."contact"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_segment" ADD CONSTRAINT "contact_segment_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_segment" ADD CONSTRAINT "contact_segment_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "contact_field_workspace_key_idx" ON "contact_field" USING btree ("workspace_id","key");--> statement-breakpoint
CREATE INDEX "contact_note_workspace_contact_created_idx" ON "contact_note" USING btree ("workspace_id","contact_id","created_at");--> statement-breakpoint
CREATE INDEX "contact_note_contact_idx" ON "contact_note" USING btree ("contact_id");--> statement-breakpoint
CREATE INDEX "contact_note_author_idx" ON "contact_note" USING btree ("author_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "contact_segment_workspace_name_idx" ON "contact_segment" USING btree ("workspace_id","name");--> statement-breakpoint
CREATE INDEX "contact_segment_created_by_idx" ON "contact_segment" USING btree ("created_by_user_id");--> statement-breakpoint
-- Hand-written (issue #480): addresses are matched lower-cased, so store them
-- that way; then trust the email channel's senders, the oldest contact per
-- address, before the one-trusted-contact-per-address index is built.
UPDATE "contact" SET "email" = nullif(lower(btrim("email")), '') WHERE "email" IS NOT NULL AND "email" IS DISTINCT FROM nullif(lower(btrim("email")), '');--> statement-breakpoint
UPDATE "contact" AS c SET "email_trusted" = true WHERE c."channel" = 'email' AND c."email" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "contact" AS o WHERE o."workspace_id" = c."workspace_id" AND o."email" = c."email" AND o."channel" = 'email' AND (o."created_at", o."id") < (c."created_at", c."id"));--> statement-breakpoint
CREATE UNIQUE INDEX "contact_workspace_trusted_email_idx" ON "contact" USING btree ("workspace_id","email") WHERE "contact"."email_trusted";--> statement-breakpoint
CREATE INDEX "contact_workspace_created_idx" ON "contact" USING btree ("workspace_id","created_at");