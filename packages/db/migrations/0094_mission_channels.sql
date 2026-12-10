-- Issue #648: missions on Telegram, Messenger and Instagram.
-- Hand-ordered: the UNIQUE (id, workspace_id) targets must exist before the
-- composite FKs that reference them (drizzle-kit emits them after).
-- Backfill: `channel` is added NOT NULL DEFAULT 'whatsapp', so every existing
-- mission (WhatsApp, slice 1) is a WhatsApp mission with its number kept.
ALTER TABLE "meta_channel" ADD CONSTRAINT "meta_channel_id_workspace_unique" UNIQUE("id","workspace_id");--> statement-breakpoint
ALTER TABLE "telegram_channel" ADD CONSTRAINT "telegram_channel_id_workspace_unique" UNIQUE("id","workspace_id");--> statement-breakpoint
CREATE TYPE "public"."mission_channel" AS ENUM('whatsapp', 'telegram', 'messenger', 'instagram');--> statement-breakpoint
ALTER TABLE "mission" ALTER COLUMN "connection_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "mission" ALTER COLUMN "template_name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "mission" ALTER COLUMN "template_language" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "mission" ADD COLUMN "channel" "mission_channel" DEFAULT 'whatsapp' NOT NULL;--> statement-breakpoint
ALTER TABLE "mission" ADD COLUMN "telegram_channel_id" text;--> statement-breakpoint
ALTER TABLE "mission" ADD COLUMN "meta_channel_id" text;--> statement-breakpoint
ALTER TABLE "mission" ADD COLUMN "opening_text" text;--> statement-breakpoint
ALTER TABLE "mission" ADD CONSTRAINT "mission_telegram_channel_workspace_fk" FOREIGN KEY ("telegram_channel_id","workspace_id") REFERENCES "public"."telegram_channel"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission" ADD CONSTRAINT "mission_meta_channel_workspace_fk" FOREIGN KEY ("meta_channel_id","workspace_id") REFERENCES "public"."meta_channel"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mission_telegram_channel_idx" ON "mission" USING btree ("telegram_channel_id");--> statement-breakpoint
CREATE INDEX "mission_meta_channel_idx" ON "mission" USING btree ("meta_channel_id");--> statement-breakpoint
ALTER TABLE "mission" ADD CONSTRAINT "mission_target_check" CHECK (("mission"."channel" = 'whatsapp' and "mission"."connection_id" is not null and "mission"."template_name" is not null and "mission"."template_language" is not null and "mission"."telegram_channel_id" is null and "mission"."meta_channel_id" is null)
        or ("mission"."channel" = 'telegram' and "mission"."telegram_channel_id" is not null and "mission"."opening_text" is not null and "mission"."connection_id" is null and "mission"."meta_channel_id" is null)
        or ("mission"."channel" in ('messenger', 'instagram') and "mission"."meta_channel_id" is not null and "mission"."opening_text" is not null and "mission"."connection_id" is null and "mission"."telegram_channel_id" is null));