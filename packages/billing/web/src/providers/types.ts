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

/**
 * Provider-neutral record of a verified payment state change, emitted for
 * audit trails and later billing slices (renewals, reconciliation, invoices).
 * Never carries card data or secrets.
 */
export interface BillingPaymentEvent {
  type:
    | "payment.confirmed"
    | "payment.failed"
    | "payment.refunded"
    | "payment.voided"
    | "payment.rejected";
  provider: BillingProvider;
  referenceId: string;
  attemptId: string;
  paymentId: string;
  variantId: string;
  /** Integer minor units (halalas for SAR). */
  amount: number;
  currency: string;
  /** Set on `payment.rejected`: which server-side check failed. */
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
