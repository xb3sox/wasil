/**
 * Worker entry for Moyasar payment reconciliation (issue #141). Import it
 * only when Moyasar is the selected billing provider and its keys are set:
 * the Moyasar env preset validates its keys on import.
 *
 * It runs the same settlement code as the webhook (`processPayment`) with the
 * same transactional callback (audit + tax invoice), so a missed `payment_paid` activates the
 * plan exactly once and a dashboard refund missed by the webhook still ends
 * the period.
 */
import { reconcileMoyasarPayments } from "@workspace/billing-web/moyasar";

import { onPaymentEvent } from "./payment-events";

import type {
  ReconcileOptions,
  ReconcileResult,
} from "@workspace/billing-web/moyasar";

export type BillingReconcileOptions = Omit<ReconcileOptions, "onPaymentEvent">;
export type { ReconcileResult };

export const runBillingReconciliation = (
  options: BillingReconcileOptions = {},
): Promise<ReconcileResult> =>
  reconcileMoyasarPayments({ ...options, onPaymentEvent });
