import { GetUsagePayload } from "../schema/usage";

import type { CheckoutPayload, GetBillingPortalPayload } from "../schema";
import type { db } from "@workspace/db/server";

/** The transaction a payment state change commits in. */
export type BillingTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Runs inside the payment's transaction: throwing rolls the state change
 * back, so the provider retries and the event is never lost.
 */
export type PaymentEventCallback = (
  event: BillingPaymentEvent,
  tx: BillingTx,
) => Promise<void> | void;

export interface BillingUser {
  id: string;
  email: string;
}

/** Which path observed the provider state: a webhook or the reconciliation job. */
export type PaymentEventSource = "webhook" | "reconcile";

/**
 * Provider-neutral record of a verified payment state change, emitted for
 * audit trails and later billing slices (renewals, invoices). Emitted once
 * per new `payment_event` ledger row (plus `payment.expired` for an invoice
 * that expired unpaid). Never carries card data or secrets.
 */
export interface BillingPaymentEvent {
  type:
    | "payment.confirmed"
    | "payment.failed"
    | "payment.refunded"
    | "payment.voided"
    | "payment.rejected"
    | "payment.expired";
  provider: BillingProvider;
  /**
   * The `payment_event` ledger row behind this event (absent only for
   * `payment.expired`). Tax documents key on it.
   */
  eventId?: string;
  referenceId: string;
  attemptId: string;
  /** Null only for `payment.expired` (no payment captured). */
  paymentId: string | null;
  variantId: string;
  /** Integer minor units (halalas for SAR); a refund carries its own delta. */
  amount: number;
  currency: string;
  /** Cumulative refunded amount of the payment after this event. */
  refundedTotal?: number;
  /** What the event did to the plan period. */
  periodEffect?: "granted" | "ended" | "none";
  /** Provider timestamp of the event (ISO 8601). */
  occurredAt?: string;
  source?: PaymentEventSource;
  /** Which server-side check failed (`rejected`), or why it expired. */
  reason?: string;
}

export interface WebhookCallbacks {
  onCheckoutSessionCompleted?: (sessionId: string) => Promise<void> | void;
  onSubscriptionCreated?: (subscriptionId: string) => Promise<void> | void;
  onSubscriptionUpdated?: (subscriptionId: string) => Promise<void> | void;
  onSubscriptionDeleted?: (subscriptionId: string) => Promise<void> | void;
  onEvent?: (event: unknown) => Promise<void> | void;
  onPaymentEvent?: PaymentEventCallback;
}

export interface BillingProviderStrategy {
  provider: BillingProvider;
  webhookHandler: (
    req: Request,
    callbacks?: WebhookCallbacks,
  ) => Promise<Response>;
  checkout: (
    input: CheckoutPayload & { user: BillingUser },
  ) => Promise<{ url: string | null }>;
  getBillingPortal: (
    input: GetBillingPortalPayload & { user: BillingUser },
  ) => Promise<{ url: string | null }>;
  updateSubscription: (
    id: string,
    data: Partial<{
      quantity: number;
    }>,
  ) => Promise<void>;
  recordUsage: (input: {
    externalId: string;
    quantity: number;
    event?: string;
    timestamp?: Date;
  }) => Promise<{ recorded: boolean }>;
  getUsage: (
    input: Omit<GetUsagePayload, "referenceId"> & { externalId: string },
  ) => Promise<{ usage: number; start: Date; end: Date }>;
}

export const BillingProvider = {
  STRIPE: "stripe",
  LEMON_SQUEEZY: "lemon-squeezy",
  POLAR: "polar",
  DODO_PAYMENTS: "dodo-payments",
  MOYASAR: "moyasar",
} as const;

export type BillingProvider =
  (typeof BillingProvider)[keyof typeof BillingProvider];
