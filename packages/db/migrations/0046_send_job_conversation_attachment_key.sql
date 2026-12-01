-- Issue #76 (closes the gap 0045 left): a WhatsApp send job carries its
-- message's conversation so the message link is tenant-qualified too, and an
-- attachment's object key must name its own workspace.
ALTER TABLE "whatsapp_send_job" DROP CONSTRAINT "whatsapp_send_job_message_id_message_id_fk";
--> statement-breakpoint
-- Hand-ordered: add nullable, backfill from the message, then NOT NULL.
ALTER TABLE "whatsapp_send_job" ADD COLUMN "conversation_id" text;--> statement-breakpoint
UPDATE "whatsapp_send_job" SET "conversation_id" = m."conversation_id" FROM "message" m WHERE m."id" = "whatsapp_send_job"."message_id";--> statement-breakpoint
ALTER TABLE "whatsapp_send_job" ALTER COLUMN "conversation_id" SET NOT NULL;--> statement-breakpoint
-- Hand-written. Like 0045, run this with the app stopped. The trigger covers
-- a worker or API build older than this column started afterwards (e.g. a
-- rollback): it inserts jobs without conversation_id, which is filled from
-- the job's message. Current code sets it.
CREATE FUNCTION "whatsapp_send_job_fill_conversation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."conversation_id" IS NULL THEN
    SELECT m."conversation_id" INTO NEW."conversation_id" FROM "message" m WHERE m."id" = NEW."message_id";
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "whatsapp_send_job_fill_conversation" BEFORE INSERT ON "whatsapp_send_job" FOR EACH ROW EXECUTE FUNCTION "whatsapp_send_job_fill_conversation"();--> statement-breakpoint
-- A job whose message lives in another workspace is not deleted (owner
-- ambiguous): this ADD CONSTRAINT fails the migration for an operator.
ALTER TABLE "whatsapp_send_job" ADD CONSTRAINT "whatsapp_send_job_conversation_workspace_fk" FOREIGN KEY ("conversation_id","workspace_id") REFERENCES "public"."conversation"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_send_job" ADD CONSTRAINT "whatsapp_send_job_message_conversation_fk" FOREIGN KEY ("message_id","conversation_id") REFERENCES "public"."message"("id","conversation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "whatsapp_send_job_conversation_idx" ON "whatsapp_send_job" USING btree ("conversation_id");--> statement-breakpoint
-- Attachment keys are always written as workspaces/<workspace id>/...; a row
-- breaking that fails the migration (it cannot be repaired automatically).
ALTER TABLE "message_attachment" ADD CONSTRAINT "message_attachment_storage_path_workspace_check" CHECK (starts_with("message_attachment"."storage_path", 'workspaces/' || "message_attachment"."workspace_id" || '/'));
