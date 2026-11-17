ALTER TABLE "agent_release" DROP CONSTRAINT "agent_release_published_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "agent_version" DROP CONSTRAINT "agent_version_created_by_user_id_fk";
--> statement-breakpoint
DROP INDEX "webhook_delivery_provider_id_idx";--> statement-breakpoint
ALTER TABLE "agent_release" ALTER COLUMN "published_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_version" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "document_chunk" drop column "fts";--> statement-breakpoint
ALTER TABLE "document_chunk" ADD COLUMN "fts" "tsvector" GENERATED ALWAYS AS (to_tsvector('english', content)) STORED;--> statement-breakpoint
ALTER TABLE "agent_release" ADD CONSTRAINT "agent_release_published_by_user_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_version" ADD CONSTRAINT "agent_version_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "webhook_delivery_provider_id_idx" ON "webhook_delivery" USING btree ("workspace_id","provider","delivery_id");