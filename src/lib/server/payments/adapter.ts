import "server-only";
import type { PlanId } from "@/lib/types";
import { PAYMENTS_PROVIDER, STRIPE_SECRET_KEY } from "@/lib/server/config";
import { logWarn } from "@/lib/server/logger";
import { sandboxAdapter } from "./sandbox";
import { stripeAdapter } from "./stripe";
import { moyasarAdapter } from "./moyasar";

/**
 * ISSUE-027 — provider-agnostic payments adapter layer.
 *
 * One interface, three implementations:
 *  - `sandbox` (default): inert — preserves the legacy no-provider behavior
 *    byte-for-byte (subscribe falls through to local activation, webhook 503s).
 *  - `stripe`: the extracted legacy flow (checkout session + constructEventAsync
 *    webhook verification) — semantics unchanged, now behind the interface.
 *  - `moyasar`: the Saudi PSP (Mada / Apple Pay / SAR) via the Invoices API
 *    (hosted payment page) + fetch-back-verified webhooks. No native
 *    subscriptions — one invoice per billing period, refunds cancel (D43).
 *
 * Selection: `PAYMENTS_PROVIDER` env (sandbox|stripe|moyasar). Unset keeps the
 * pre-adapter auto-detect: Stripe when the legacy STRIPE_* keys are fully
 * configured, else sandbox — so existing deployments do not regress.
 *
 * LAW (fail-closed): an unconfigured or unknown provider NEVER yields free
 * entitlements — subscribe 503s, webhook 503/400s, entitlements flow through
 * the unchanged usage/plans path in every mode.
 */

export type PaymentsProviderId = "sandbox" | "stripe" | "moyasar";

export type PaymentEventKind =
  | "checkout.completed" // a paid checkout → apply the metadata plan
  | "subscription.canceled" // terminal cancel/refund → drop to TRIAL
  | "other"; // acknowledged, no state change

/**
 * Provider-neutral webhook event. Field mapping:
 *  - paymentRef:   Stripe subscription id · Moyasar invoice id — stored in
 *                  Organization.stripeSubscriptionId (the provider payment
 *                  reference; schema frozen per ISSUE-027 scope).
 *  - customerRef:  Stripe customer id · null for Moyasar.
 *  - createdMs:    event creation time — feeds the stale-replay guard.
 */
export interface NormalizedPaymentEvent {
  kind: PaymentEventKind;
  orgId: string | null;
  plan: PlanId | null;
  paymentRef: string | null;
  customerRef: string | null;
  createdMs: number | null;
  /** Provider event type for audit metadata / logs. */
  rawType: string;
}

export interface CheckoutInput {
  orgId: string;
  orgName: string;
  plan: PlanId;
}

export interface CheckoutResult {
  url: string;
  sessionId: string;
}

export interface PaymentsAdapter {
  readonly id: PaymentsProviderId;
  /** Subscribe-route live gate: hosted checkout can be opened for real. */
  isCheckoutConfigured(): boolean;
  /** Webhook-route gate: verification is possible (503 while false). */
  isWebhookConfigured(): boolean;
  /** Billing-mode gate (plans API): deployment can truly take payments. */
  isLiveMode(): boolean;
  /** Per-plan checkout readiness — false → subscribe 503 "plan not enabled". */
  isPlanEnabled(plan: PlanId): boolean;
  createCheckout(input: CheckoutInput): Promise<CheckoutResult>;
  /**
   * Verify + normalize a webhook delivery over the EXACT raw bytes.
   * Returns null when verification fails (route → 400). Throws on transient
   * errors (route → 500 so the PSP retries).
   */
  verifyAndParseWebhook(rawBody: string, headers: Headers): Promise<NormalizedPaymentEvent | null>;
  /** Best-effort superseded-payment cleanup (no-op where not applicable). */
  cancelAtPeriodEnd(paymentRef: string): Promise<void>;
  /** 503 copy (AR) naming the missing env slots for this provider. */
  readonly unconfiguredMessage: string;
  /** 503 copy (AR) when the provider is configured but the plan is not. */
  readonly planNotEnabledMessage: string;
}

const VALID_PLANS: readonly string[] = ["TRIAL", "STARTER", "GROWTH", "BUSINESS", "ENTERPRISE"];

/** Shared plan validation for webhook metadata (Stripe parity). */
export function asPlan(value: unknown): PlanId | null {
  return typeof value === "string" && VALID_PLANS.includes(value) ? (value as PlanId) : null;
}

/** Stripe expands nothing by default — ids arrive as strings; tolerate objects. */
export function idOf(ref: string | { id: string } | null | undefined): string | null {
  if (!ref) return null;
  return typeof ref === "string" ? ref : ref.id;
}

/** Resolve the configured provider id (see module doc for the unset rule). */
export function resolvePaymentsProviderId(): PaymentsProviderId {
  const raw = PAYMENTS_PROVIDER.trim().toLowerCase();
  if (raw === "stripe" || raw === "moyasar" || raw === "sandbox") return raw;
  if (raw) {
    // Unknown provider: fail-closed to the inert sandbox adapter (in
    // production that surfaces as `unavailable` mode — paid plans 503),
    // never as free live entitlements.
    logWarn("[payments] unknown PAYMENTS_PROVIDER — falling back to sandbox", { raw });
    return "sandbox";
  }
  // Legacy auto-detect: STRIPE_SECRET_KEY was the pre-adapter master switch
  // (getStripe's own gate — the subscribe live branch and the webhook gate
  // both keyed on it), so a deployment with it set keeps live billing without
  // touching env; everything else stays sandbox.
  return STRIPE_SECRET_KEY ? "stripe" : "sandbox";
}

const ADAPTERS: Record<PaymentsProviderId, PaymentsAdapter> = {
  sandbox: sandboxAdapter,
  stripe: stripeAdapter,
  moyasar: moyasarAdapter,
};

/** The active adapter (memoized — provider selection is boot-stable). */
export function getPaymentsAdapter(): PaymentsAdapter {
  return ADAPTERS[resolvePaymentsProviderId()];
}
