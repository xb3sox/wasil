/**
 * Worker entry for Moyasar payment reconciliation (issue #141). Import it
 * only when Moyasar is the selected billing provider and its keys are set:
 * the Moyasar env preset validates its keys on import.
 *
 * It runs the same settlement code as the webhook (`processPayment`) with the
 * same transactional callback (audit + tax invoice), so a missed `payment_paid` activates the
 * plan exactly once and a dashboard refund missed by the webhook still ends
 * the period.
 *
 * Each pass first issues renewal invoices for periods about to end and
 * moves lapsed ones to `past_due` (issue #69). A renewal failure is logged
 * and never blocks reconciliation.
 */
import {
  reconcileMoyasarPayments,
  renewMoyasarSubscriptions,
} from "@workspace/billing-web/moyasar";
import { logger } from "@workspace/shared/logger";

import { onPaymentEvent } from "./payment-events";

import type {
  ReconcileOptions,
  ReconcileResult,
} from "@workspace/billing-web/moyasar";

export type BillingReconcileOptions = Omit<ReconcileOptions, "onPaymentEvent">;
export type { ReconcileResult };

/** Where a paid (or abandoned) renewal invoice sends the payer back. */
const renewalReturnUrl = () => {
  // The public app URL; required in production by the startup guard.
  const base = process.env.URL?.trim();
  return base ? new URL("/dashboard", base).toString() : null;
};

const runRenewals = async (referenceIds?: string[], now?: () => Date) => {
  const returnUrl = renewalReturnUrl();
  if (!returnUrl) {
    logger.warn("[moyasar] URL is not set; renewal invoices are not issued");
    return;
  }
  try {
    await renewMoyasarSubscriptions({ returnUrl, referenceIds, now });
  } catch (error) {
    logger.error(`[moyasar] renewal pass failed: ${String(error)}`);
  }
};

export const runBillingReconciliation = async (
  options: BillingReconcileOptions = {},
): Promise<ReconcileResult> => {
  await runRenewals(options.referenceIds, options.now);
  return reconcileMoyasarPayments({ ...options, onPaymentEvent });
};
