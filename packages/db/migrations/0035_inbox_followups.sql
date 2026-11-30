-- Issue #160. Hand-ordered after generation: the unique target of the
-- composite FK must exist before the FK, and duplicate canned-response titles
-- (none in any known database; the product was never deployed) are renamed,
-- not deleted, before the unique index is built.
ALTER TABLE "notification" ADD CONSTRAINT "notification_id_workspace_unique" UNIQUE("id","workspace_id");--> statement-breakpoint
CREATE TABLE "notification_read" (
	"notification_id" text NOT NULL,
	"user_id" text NOT NULL,
	"workspace_id" text NOT NULL,
	"read_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "notification_read_notification_id_user_id_pk" PRIMARY KEY("notification_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "notification_read" ADD CONSTRAINT "notification_read_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_read" ADD CONSTRAINT "notification_read_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_read" ADD CONSTRAINT "notification_read_notification_workspace_fk" FOREIGN KEY ("notification_id","workspace_id") REFERENCES "public"."notification"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notification_read_user_workspace_idx" ON "notification_read" USING btree ("user_id","workspace_id");--> statement-breakpoint
UPDATE "canned_response" AS c
SET "title" = c."title" || ' (' || c."id" || ')'
FROM (
	SELECT "id", row_number() OVER (
		PARTITION BY "workspace_id", "title" ORDER BY "created_at", "id"
	) AS rn
	FROM "canned_response"
) AS d
WHERE c."id" = d."id" AND d.rn > 1;--> statement-breakpoint
CREATE UNIQUE INDEX "canned_response_workspace_title_idx" ON "canned_response" USING btree ("workspace_id","title");--> statement-breakpoint
DROP INDEX "canned_response_workspace_idx";
