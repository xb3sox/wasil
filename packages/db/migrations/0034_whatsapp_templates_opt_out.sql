CREATE TYPE "public"."whatsapp_template_category" AS ENUM('marketing', 'utility', 'authentication');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_template_status" AS ENUM('approved', 'pending', 'rejected', 'paused', 'disabled');--> statement-breakpoint
CREATE TABLE "whatsapp_opt_out" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"connection_id" text NOT NULL,
	"contact_id" text NOT NULL,
	"opted_out" boolean DEFAULT true NOT NULL,
	"event_at" timestamp NOT NULL,
	"keyword" text,
	"source_message_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "whatsapp_template" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"connection_id" text NOT NULL,
	"name" text NOT NULL,
	"language_code" text NOT NULL,
	"category" "whatsapp_template_category" NOT NULL,
	"body_text" text NOT NULL,
	"variable_count" integer DEFAULT 0 NOT NULL,
	"status" "whatsapp_template_status" DEFAULT 'approved' NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "whatsapp_opt_out" ADD CONSTRAINT "whatsapp_opt_out_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_opt_out" ADD CONSTRAINT "whatsapp_opt_out_connection_id_channel_connection_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."channel_connection"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_opt_out" ADD CONSTRAINT "whatsapp_opt_out_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_template" ADD CONSTRAINT "whatsapp_template_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_template" ADD CONSTRAINT "whatsapp_template_connection_id_channel_connection_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."channel_connection"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_template" ADD CONSTRAINT "whatsapp_template_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_opt_out_connection_contact_idx" ON "whatsapp_opt_out" USING btree ("connection_id","contact_id");--> statement-breakpoint
CREATE INDEX "whatsapp_opt_out_workspace_idx" ON "whatsapp_opt_out" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_template_connection_name_lang_idx" ON "whatsapp_template" USING btree ("connection_id","name","language_code");--> statement-breakpoint
CREATE INDEX "whatsapp_template_workspace_idx" ON "whatsapp_template" USING btree ("workspace_id");