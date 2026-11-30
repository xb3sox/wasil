ALTER TABLE "audit_event" DROP CONSTRAINT "audit_event_workspace_id_organization_id_fk";
--> statement-breakpoint
ALTER TABLE "audit_event" DROP CONSTRAINT "audit_event_actor_id_user_id_fk";
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."audit_event_reject_change"()
RETURNS TRIGGER AS $$
BEGIN
  -- The one exception: the retention purge (audit/service.ts) deletes the
  -- rows of a workspace that no longer exists, after exporting them, with
  -- this flag set for its own transaction only. A live workspace's rows are
  -- never deleted, and UPDATE is never allowed.
  IF TG_OP = 'DELETE'
    AND current_setting('wasil.audit_purge', true) = 'on'
    AND NOT EXISTS (
      SELECT 1 FROM "public"."organization" WHERE "id" = OLD."workspace_id"
    ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'audit events are append-only (% on %)', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "audit_event_append_only"
BEFORE UPDATE OR DELETE ON "public"."audit_event"
FOR EACH ROW
EXECUTE FUNCTION "public"."audit_event_reject_change"();
