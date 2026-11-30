import type { SelectTaxInvoice } from "@workspace/db/schema";

/**
 * PHASE 2 SEAM (Fatoora integration). Not built.
 *
 * Phase 2 (ZATCA "integration phase") needs, per invoice: UBL 2.1 XML, a
 * cryptographic stamp with a ZATCA-issued CSID, the previous-invoice hash
 * chain, QR tags 6-9, and reporting of simplified invoices to Fatoora within
 * 24 hours. None of that exists here and nothing pretends to: there is no
 * client, no credential slot and no fake call. When phase 2 is scheduled
 * (#73 decision, #144), implement `FatooraReporter` and return it from
 * `getFatooraReporter`; issuance calls it after the invoice is committed.
 */
export interface FatooraReporter {
  reportSimplifiedInvoice: (invoice: SelectTaxInvoice) => Promise<void>;
}

/** Always null today: phase 2 is not configured in this codebase. */
export const getFatooraReporter = (): FatooraReporter | null => null;
