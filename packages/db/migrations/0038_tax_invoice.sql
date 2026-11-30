CREATE TABLE "tax_invoice" (
	"id" text PRIMARY KEY NOT NULL,
	"reference_id" text NOT NULL,
	"seller_vat_number" text NOT NULL,
	"sequence_number" integer NOT NULL,
	"invoice_number" text NOT NULL,
	"invoice_type" text DEFAULT 'simplified' NOT NULL,
	"status" text DEFAULT 'issued' NOT NULL,
	"seller" jsonb NOT NULL,
	"buyer_name" text NOT NULL,
	"buyer_vat_number" text,
	"buyer_address" text,
	"issued_at" timestamp with time zone NOT NULL,
	"supplied_at" timestamp with time zone NOT NULL,
	"currency" text DEFAULT 'SAR' NOT NULL,
	"subtotal" integer NOT NULL,
	"vat_amount" integer NOT NULL,
	"total" integer NOT NULL,
	"vat_rate_basis_points" integer NOT NULL,
	"qr_base64" text NOT NULL,
	"source_payment_event_id" text NOT NULL,
	"provider" text NOT NULL,
	"provider_payment_id" text NOT NULL,
	"attempt_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tax_invoice_sellerVatNumber_sequenceNumber_unique" UNIQUE("seller_vat_number","sequence_number"),
	CONSTRAINT "tax_invoice_sourcePaymentEventId_unique" UNIQUE("source_payment_event_id"),
	CONSTRAINT "tax_invoice_provider_providerPaymentId_unique" UNIQUE("provider","provider_payment_id"),
	CONSTRAINT "tax_invoice_sequence_positive" CHECK ("tax_invoice"."sequence_number" > 0),
	CONSTRAINT "tax_invoice_type" CHECK ("tax_invoice"."invoice_type" = 'simplified'),
	CONSTRAINT "tax_invoice_status" CHECK ("tax_invoice"."status" = 'issued'),
	CONSTRAINT "tax_invoice_amounts" CHECK ("tax_invoice"."subtotal" >= 0 AND "tax_invoice"."vat_amount" >= 0 AND "tax_invoice"."subtotal" + "tax_invoice"."vat_amount" = "tax_invoice"."total")
);
--> statement-breakpoint
CREATE TABLE "tax_invoice_counter" (
	"seller_vat_number" text PRIMARY KEY NOT NULL,
	"last_number" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tax_invoice_counter_nonnegative" CHECK ("tax_invoice_counter"."last_number" >= 0)
);
--> statement-breakpoint
CREATE TABLE "tax_invoice_line" (
	"id" text PRIMARY KEY NOT NULL,
	"invoice_id" text NOT NULL,
	"line_number" integer NOT NULL,
	"description_ar" text NOT NULL,
	"description_en" text,
	"quantity" integer NOT NULL,
	"unit_price" integer NOT NULL,
	"line_net" integer NOT NULL,
	"vat_amount" integer NOT NULL,
	"line_total" integer NOT NULL,
	"vat_rate_basis_points" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tax_invoice_line_invoiceId_lineNumber_unique" UNIQUE("invoice_id","line_number"),
	CONSTRAINT "tax_invoice_line_quantity_positive" CHECK ("tax_invoice_line"."quantity" > 0),
	CONSTRAINT "tax_invoice_line_amounts" CHECK ("tax_invoice_line"."line_net" >= 0 AND "tax_invoice_line"."vat_amount" >= 0 AND "tax_invoice_line"."line_net" + "tax_invoice_line"."vat_amount" = "tax_invoice_line"."line_total")
);
--> statement-breakpoint
ALTER TABLE "tax_invoice_line" ADD CONSTRAINT "tax_invoice_line_invoice_id_tax_invoice_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."tax_invoice"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tax_invoice_reference_idx" ON "tax_invoice" USING btree ("reference_id","issued_at");--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."tax_invoice_reject_change"()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'issued tax invoices are append-only (% on %)', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "tax_invoice_append_only"
BEFORE UPDATE OR DELETE ON "public"."tax_invoice"
FOR EACH ROW
EXECUTE FUNCTION "public"."tax_invoice_reject_change"();--> statement-breakpoint
CREATE TRIGGER "tax_invoice_line_append_only"
BEFORE UPDATE OR DELETE ON "public"."tax_invoice_line"
FOR EACH ROW
EXECUTE FUNCTION "public"."tax_invoice_reject_change"();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."tax_invoice_line_same_transaction"()
RETURNS TRIGGER AS $$
BEGIN
  -- Lines are written with their invoice, in the transaction that issued it
  -- (created_at defaults to now(), the transaction start time). A line added
  -- to an invoice issued earlier would change a printed invoice.
  IF NOT EXISTS (
    SELECT 1 FROM "public"."tax_invoice"
    WHERE "id" = NEW."invoice_id" AND "created_at" = now()
  ) THEN
    RAISE EXCEPTION 'issued tax invoices are append-only (line added to an issued invoice)'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "tax_invoice_line_with_invoice"
BEFORE INSERT ON "public"."tax_invoice_line"
FOR EACH ROW
EXECUTE FUNCTION "public"."tax_invoice_line_same_transaction"();
