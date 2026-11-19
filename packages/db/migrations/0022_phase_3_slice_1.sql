CREATE TABLE IF NOT EXISTS "workspace_abuse_config" (
	"workspace_id" text PRIMARY KEY NOT NULL,
	"monthly_spend_cap_usd" numeric(10, 4),
	"ip_requests_per_minute" integer,
	"session_requests_per_minute" integer,
	"workspace_requests_per_minute" integer,
	"updated_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (
		SELECT 1
		FROM information_schema.columns
		WHERE table_schema = 'public'
			AND table_name = 'audit_event'
			AND column_name = 'created_at'
			AND data_type = 'timestamp without time zone'
	) THEN
		ALTER TABLE "audit_event"
			ALTER COLUMN "created_at" SET DATA TYPE timestamp with time zone
			USING "created_at" AT TIME ZONE 'UTC';
	END IF;
END $$;--> statement-breakpoint
ALTER TABLE "audit_event" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "audit_event" ADD COLUMN IF NOT EXISTS "sequence_number" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_event" ADD COLUMN IF NOT EXISTS "prev_hash" text DEFAULT '0000000000000000000000000000000000000000000000000000000000000000' NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_event" ADD COLUMN IF NOT EXISTS "entry_hash" text DEFAULT '' NOT NULL;--> statement-breakpoint
DO $$
BEGIN
	ALTER TABLE "workspace_abuse_config" ADD CONSTRAINT "workspace_abuse_config_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
	WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$
BEGIN
	ALTER TABLE "workspace_abuse_config" ADD CONSTRAINT "workspace_abuse_config_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
	WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION pg_temp.relluma_canonical_json(j jsonb) RETURNS text AS $$
BEGIN
	IF j IS NULL OR jsonb_typeof(j) = 'null' THEN
		RETURN 'null';
	ELSIF jsonb_typeof(j) = 'object' THEN
		RETURN '{' || COALESCE(
			(
				SELECT string_agg(
					to_json(e.key)::text || ':' || pg_temp.relluma_canonical_json(e.value),
					',' ORDER BY e.key COLLATE "C"
				)
				FROM jsonb_each(j) AS e(key, value)
			),
			''
		) || '}';
	ELSIF jsonb_typeof(j) = 'array' THEN
		RETURN '[' || COALESCE(
			(
				SELECT string_agg(
					pg_temp.relluma_canonical_json(a.elem),
					',' ORDER BY a.ord
				)
				FROM jsonb_array_elements(j) WITH ORDINALITY AS a(elem, ord)
			),
			''
		) || ']';
	ELSE
		RETURN j::text;
	END IF;
END;
$$ LANGUAGE plpgsql IMMUTABLE;--> statement-breakpoint
DO $$
DECLARE
	ws_rec RECORD;
	ev_rec RECORD;
	seq integer;
	prev_h text;
	next_h text;
	ts_ms timestamp with time zone;
	ts_iso text;
	payload text;
BEGIN
	FOR ws_rec IN
		SELECT DISTINCT "workspace_id"
		FROM "audit_event"
		WHERE "entry_hash" = '' OR "sequence_number" = 0
		ORDER BY "workspace_id"
	LOOP
		seq := 0;
		prev_h := repeat('0', 64);

		FOR ev_rec IN
			SELECT "id", "workspace_id", "actor_type", "actor_id", "action", "resource_type", "resource_id", "ip_address", "user_agent", "diff", "created_at"
			FROM "audit_event"
			WHERE "workspace_id" = ws_rec."workspace_id"
			ORDER BY "created_at" ASC, "id" ASC
		LOOP
			seq := seq + 1;
			ts_ms := date_trunc('milliseconds', ev_rec."created_at");
			ts_iso := to_char(ts_ms AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

			payload := '{'
				|| '"id":' || to_json(ev_rec."id")::text
				|| ',"workspaceId":' || to_json(ev_rec."workspace_id")::text
				|| ',"sequenceNumber":' || seq::text
				|| ',"prevHash":' || to_json(prev_h)::text
				|| ',"actorType":' || to_json(ev_rec."actor_type"::text)::text
				|| ',"actorId":' || CASE WHEN ev_rec."actor_id" IS NULL THEN 'null' ELSE to_json(ev_rec."actor_id")::text END
				|| ',"action":' || to_json(ev_rec."action")::text
				|| ',"resourceType":' || to_json(ev_rec."resource_type")::text
				|| ',"resourceId":' || to_json(ev_rec."resource_id")::text
				|| ',"ipAddress":' || CASE WHEN ev_rec."ip_address" IS NULL THEN 'null' ELSE to_json(ev_rec."ip_address")::text END
				|| ',"userAgent":' || CASE WHEN ev_rec."user_agent" IS NULL THEN 'null' ELSE to_json(ev_rec."user_agent")::text END
				|| ',"diff":' || pg_temp.relluma_canonical_json(ev_rec."diff")
				|| ',"createdAt":' || to_json(ts_iso)::text
				|| '}';

			next_h := encode(sha256(convert_to('relluma-audit-v1:' || payload, 'UTF8')), 'hex');

			UPDATE "audit_event"
			SET
				"sequence_number" = seq,
				"prev_hash" = prev_h,
				"entry_hash" = next_h,
				"created_at" = ts_ms
			WHERE "id" = ev_rec."id";

			prev_h := next_h;
		END LOOP;
	END LOOP;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "audit_event_workspace_seq_idx" ON "audit_event" USING btree ("workspace_id","sequence_number");
