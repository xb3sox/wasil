-- Hand-ordered: the UNIQUE (id, workspace_id) targets must exist before the
-- composite FKs that reference them (drizzle-kit emits them after).
ALTER TABLE "contact" ADD CONSTRAINT "contact_id_workspace_unique" UNIQUE("id","workspace_id");--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_id_workspace_unique" UNIQUE("id","workspace_id");--> statement-breakpoint
ALTER TABLE "label" ADD CONSTRAINT "label_id_workspace_unique" UNIQUE("id","workspace_id");--> statement-breakpoint
ALTER TABLE "conversation_label" DROP CONSTRAINT "conversation_label_conversation_id_conversation_id_fk";
--> statement-breakpoint
ALTER TABLE "conversation_label" DROP CONSTRAINT "conversation_label_label_id_label_id_fk";
--> statement-breakpoint
ALTER TABLE "conversation_label" ADD CONSTRAINT "conversation_label_conversation_workspace_fk" FOREIGN KEY ("conversation_id","workspace_id") REFERENCES "public"."conversation"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_label" ADD CONSTRAINT "conversation_label_label_workspace_fk" FOREIGN KEY ("label_id","workspace_id") REFERENCES "public"."label"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Hand-written (not expressible in drizzle): a conversation may only link a
-- contact of its own workspace; deleting the contact clears contact_id only.
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_contact_workspace_fk" FOREIGN KEY ("contact_id","workspace_id") REFERENCES "public"."contact"("id","workspace_id") ON DELETE SET NULL ("contact_id") ON UPDATE no action;
