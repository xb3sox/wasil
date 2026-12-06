import { auditPaymentEvent } from "./audit";
import { grantTopUpCredits, revokeTopUpCredits } from "./credits";
import { issueTaxInvoice } from "./zatca/invoice";

import type {
  BillingPaymentEvent,
  BillingTx,
} from "@workspace/billing-web/server";

/**
 * Everything a verified payment event does on our side, inside the
 * payment's own transaction (webhook and reconciliation alike): the audit
 * row, then, for a confirmed payment, its tax invoice and any top-up
 * credits (#412); a refund or void that ends a top-up revokes its credits.
 * If any write fails, the ledger row rolls back with it and the event is
 * retried.
 */
export const onPaymentEvent = async (
  event: BillingPaymentEvent,
  tx: BillingTx,
) => {
  await auditPaymentEvent(event, tx);
  if (event.type === "payment.confirmed") {
    await issueTaxInvoice(event, tx);
    await grantTopUpCredits(event, tx);
  }
  await revokeTopUpCredits(event, tx);
  // TODO(#144): credit notes. A `payment.refunded` (event.amount = this
  // refund's delta, event.refundedTotal = cumulative) or `payment.voided`
  // arrives here with its ledger row id in event.eventId; the invoice to
  // credit is the tax_invoice with the same (provider, providerPaymentId).
  // Issued invoices are never edited: a credit note is its own document.
};
