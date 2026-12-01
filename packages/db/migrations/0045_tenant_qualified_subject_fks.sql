-- Issue #76: every reference into a conversation, contact or message from a
-- workspace-scoped row is tenant-qualified, so deleting a workspace's
-- conversation / contact / message (e.g. a PDPL subject erase) can never
-- cascade into, or SET NULL on, another workspace's rows.
--
-- Run with the app stopped (nothing is deployed yet; migrations run before
-- traffic): this takes exclusive locks on message and its referencing tables
-- in turn, and a concurrent writer could deadlock against it.
--
-- Hand-ordered: the UNIQUE (id, conversation_id) target must exist before the
-- composite FKs that reference it (drizzle-kit emits it after).
ALTER TABLE "message" ADD CONSTRAINT "message_id_conversation_unique" UNIQUE("id","conversation_id");--> statement-breakpoint
-- Existing rows. Only CROSS-WORKSPACE links are changed: a NULLABLE reference
-- that points into another workspace is invalid by definition and is cleared
-- here (the row is kept; it is what the FK would do if the referenced row
-- were deleted). A NOT NULL one cannot be cleared and its owner is ambiguous,
-- so it is NOT deleted: the ADD CONSTRAINT below fails the migration (naming
-- the table and key) for an operator to resolve.
--
-- Same-workspace links are left untouched. A message link is qualified by
-- (message_id, conversation_id), because message has no workspace_id; a
-- same-workspace link to a message in ANOTHER conversation cannot satisfy it.
-- No writer creates one (attachments are linked to their own conversation's
-- message, chat/service.ts; appointments and feedback use their own
-- conversation's message), so if one exists the ADD CONSTRAINT fails the
-- migration for an operator instead of silently changing it.
UPDATE "lead" SET "conversation_id" = NULL FROM "conversation" c WHERE c."id" = "lead"."conversation_id" AND c."workspace_id" <> "lead"."workspace_id";--> statement-breakpoint
UPDATE "tool_invocation" SET "conversation_id" = NULL FROM "conversation" c WHERE c."id" = "tool_invocation"."conversation_id" AND c."workspace_id" <> "tool_invocation"."workspace_id";--> statement-breakpoint
UPDATE "unresolved_inquiry" SET "last_conversation_id" = NULL FROM "conversation" c WHERE c."id" = "unresolved_inquiry"."last_conversation_id" AND c."workspace_id" <> "unresolved_inquiry"."workspace_id";--> statement-breakpoint
UPDATE "message_attachment" SET "message_id" = NULL FROM "message" m JOIN "conversation" c ON c."id" = m."conversation_id" WHERE m."id" = "message_attachment"."message_id" AND c."workspace_id" <> "message_attachment"."workspace_id";--> statement-breakpoint
UPDATE "appointment_request" SET "source_message_id" = NULL FROM "message" m JOIN "conversation" c ON c."id" = m."conversation_id" WHERE m."id" = "appointment_request"."source_message_id" AND c."workspace_id" <> "appointment_request"."workspace_id";--> statement-breakpoint
ALTER TABLE "whatsapp_opt_out" DROP CONSTRAINT "whatsapp_opt_out_contact_id_contact_id_fk";
--> statement-breakpoint
ALTER TABLE "chatwoot_mapping" DROP CONSTRAINT "chatwoot_mapping_conversation_id_conversation_id_fk";
--> statement-breakpoint
ALTER TABLE "message_attachment" DROP CONSTRAINT "message_attachment_conversation_id_conversation_id_fk";
--> statement-breakpoint
ALTER TABLE "message_feedback" DROP CONSTRAINT "message_feedback_conversation_id_conversation_id_fk";
--> statement-breakpoint
ALTER TABLE "message_feedback" DROP CONSTRAINT "message_feedback_message_id_message_id_fk";
--> statement-breakpoint
ALTER TABLE "whatsapp_opt_out" ADD CONSTRAINT "whatsapp_opt_out_contact_workspace_fk" FOREIGN KEY ("contact_id","workspace_id") REFERENCES "public"."contact"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatwoot_mapping" ADD CONSTRAINT "chatwoot_mapping_conversation_workspace_fk" FOREIGN KEY ("conversation_id","workspace_id") REFERENCES "public"."conversation"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_attachment" ADD CONSTRAINT "message_attachment_conversation_workspace_fk" FOREIGN KEY ("conversation_id","workspace_id") REFERENCES "public"."conversation"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_feedback" ADD CONSTRAINT "message_feedback_conversation_workspace_fk" FOREIGN KEY ("conversation_id","workspace_id") REFERENCES "public"."conversation"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_feedback" ADD CONSTRAINT "message_feedback_message_conversation_fk" FOREIGN KEY ("message_id","conversation_id") REFERENCES "public"."message"("id","conversation_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Hand-written (not expressible in drizzle): the nullable references keep
-- their single-column FK and gain a tenant-qualified one whose delete action
-- clears only the referencing column.
ALTER TABLE "lead" ADD CONSTRAINT "lead_conversation_workspace_fk" FOREIGN KEY ("conversation_id","workspace_id") REFERENCES "public"."conversation"("id","workspace_id") ON DELETE SET NULL ("conversation_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tool_invocation" ADD CONSTRAINT "tool_invocation_conversation_workspace_fk" FOREIGN KEY ("conversation_id","workspace_id") REFERENCES "public"."conversation"("id","workspace_id") ON DELETE SET NULL ("conversation_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unresolved_inquiry" ADD CONSTRAINT "unresolved_inquiry_last_conversation_workspace_fk" FOREIGN KEY ("last_conversation_id","workspace_id") REFERENCES "public"."conversation"("id","workspace_id") ON DELETE SET NULL ("last_conversation_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_attachment" ADD CONSTRAINT "message_attachment_message_conversation_fk" FOREIGN KEY ("message_id","conversation_id") REFERENCES "public"."message"("id","conversation_id") ON DELETE SET NULL ("message_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_request" ADD CONSTRAINT "appointment_request_source_message_conversation_fk" FOREIGN KEY ("source_message_id","conversation_id") REFERENCES "public"."message"("id","conversation_id") ON DELETE SET NULL ("source_message_id") ON UPDATE no action;
