-- Issue #160. Hand-ordered after generation: the unique target of the
-- composite FK must exist before the FK, and duplicate canned-response titles
-- (none in any known database; the product was never deployed) get the first
-- free "title (n)" (renamed, not deleted) before the unique index is built.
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
DO $$
DECLARE
	dup record;
	candidate text;
	n integer;
BEGIN
	-- Every later duplicate of a (workspace, title) gets the first free
	-- "title (n)", checked against titles that exist or were just assigned.
	FOR dup IN
		SELECT "id", "workspace_id", "title" FROM (
			SELECT "id", "workspace_id", "title", row_number() OVER (
				PARTITION BY "workspace_id", "title" ORDER BY "created_at", "id"
			) AS rn
			FROM "canned_response"
		) AS d
		WHERE d.rn > 1
	LOOP
		n := 2;
		LOOP
			candidate := dup."title" || ' (' || n || ')';
			EXIT WHEN NOT EXISTS (
				SELECT 1 FROM "canned_response"
				WHERE "workspace_id" = dup."workspace_id" AND "title" = candidate
			);
			n := n + 1;
		END LOOP;
		UPDATE "canned_response" SET "title" = candidate WHERE "id" = dup."id";
	END LOOP;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX "canned_response_workspace_title_idx" ON "canned_response" USING btree ("workspace_id","title");--> statement-breakpoint
DROP INDEX "canned_response_workspace_idx";
