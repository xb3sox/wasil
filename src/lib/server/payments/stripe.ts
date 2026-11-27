import "server-only";
import type Stripe from "stripe";
import type { PlanId } from "@/lib/types";
import { STRIPE_WEBHOOK_SECRET } from "@/lib/server/config";
import { isStripeConfigured } from "@/lib/server/config";
import { getStripe, getOrCreateCustomer, createCheckoutSession, stripePriceIdForPlan } from "@/lib/server/billing";
import { logError } from "@/lib/server/logger";
import { asPlan, idOf, type NormalizedPaymentEvent, type PaymentsAdapter } from "./adapter";

/**
 * Stripe provider — the EXTRACTED legacy flow (ISSUE-027). Every helper still
 * lives in `src/lib/server/billing.ts` (the seam the tests mock); this module
 * only adapts it to the PaymentsAdapter interface. Semantics are unchanged:
 *  - checkout: hosted Checkout session; org/plan ride in session.metadata AND
 *    subscription_data.metadata so either webhook event can resolve the tenant.
 *  - webhook: `constructEventAsync` over the exact raw bytes with the
 *    stripe-signature header — fail-closed (do-not-regress, ISSUE-012/031).
 *  - cancelAtPeriodEnd: superseded-subscription cleanup (audit R5B-3).
 */

function normalizeStripeEvent(event: Stripe.Event): NormalizedPaymentEvent {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object;
      return {
        kind: "checkout.completed",
        orgId: session.metadata?.orgId ?? null,
        plan: asPlan(session.metadata?.plan),
        paymentRef: idOf(session.subscription),
        customerRef: idOf(session.customer),
        createdMs: event.created * 1000,
        rawType: event.type,
      };
    }
    case "customer.subscription.updated": {
      const sub = event.data.object;
      // Only the terminal `canceled` status is a state change —
      // active/trialing/past_due/unpaid keep the current plan (dunning grace).
      if (sub.status !== "canceled") {
        return { kind: "other", orgId: null, plan: null, paymentRef: null, customerRef: null, createdMs: event.created * 1000, rawType: event.type };
      }
      return {
        kind: "subscription.canceled",
        orgId: sub.metadata?.orgId ?? null,
        plan: null,
        paymentRef: idOf(sub.id),
        customerRef: idOf(sub.customer),
        createdMs: event.created * 1000,
        rawType: event.type,
      };
    }
    case "customer.subscription.deleted": {
      const sub = event.data.object;
      return {
        kind: "subscription.canceled",
        orgId: sub.metadata?.orgId ?? null,
        plan: null,
        paymentRef: idOf(sub.id),
        customerRef: idOf(sub.customer),
        createdMs: event.created * 1000,
        rawType: event.type,
      };
    }
    default:
      // Unhandled event types are acknowledged by the route (ack contract).
      return { kind: "other", orgId: null, plan: null, paymentRef: null, customerRef: null, createdMs: event.created * 1000, rawType: event.type };
  }
}

export const stripeAdapter: PaymentsAdapter = {
  id: "stripe",

  // Legacy gates preserved exactly: the subscribe live branch fires on a
  // present secret key alone (a missing per-plan price becomes the route's
  // "plan not enabled" 503), while live MODE additionally requires all three
  // price ids (isStripeConfigured — the plans API contract).
  isCheckoutConfigured: () => getStripe() !== null,
  isWebhookConfigured: () => getStripe() !== null && Boolean(STRIPE_WEBHOOK_SECRET),
  isLiveMode: () => isStripeConfigured(),
  isPlanEnabled: (plan: PlanId) => stripePriceIdForPlan(plan) !== null,

  async createCheckout({ orgId, orgName, plan }) {
    const priceId = stripePriceIdForPlan(plan);
    if (!priceId) throw new Error("[payments:stripe] plan not enabled — missing price id");
    const customerId = await getOrCreateCustomer({ id: orgId, name: orgName, stripeCustomerId: null });
    const session = await createCheckoutSession({ orgId, customerId, plan, priceId });
    return { url: session.url ?? "", sessionId: session.id };
  },

  async verifyAndParseWebhook(rawBody, headers) {
    const stripe = getStripe();
    if (!stripe || !STRIPE_WEBHOOK_SECRET) return null; // route already 503s — defensive
    const signature = headers.get("stripe-signature");
    if (!signature) return null; // → 400 (missing header)
    let event: Stripe.Event;
    try {
      // Raw body is REQUIRED — verification runs over the exact bytes.
      event = await stripe.webhooks.constructEventAsync(rawBody, signature, STRIPE_WEBHOOK_SECRET);
    } catch {
      // Bad/tampered signature — fail closed → 400.
      logError("[stripe-webhook] signature verification failed", {});
      return null;
    }
    return normalizeStripeEvent(event);
  },

  async cancelAtPeriodEnd(paymentRef) {
    const stripe = getStripe();
    if (!stripe) return;
    // Best-effort superseded-subscription cleanup — callers swallow errors.
    await stripe.subscriptions.update(paymentRef, { cancel_at_period_end: true });
  },

  unconfiguredMessage: "الفواتير المباشرة غير مهيأة — أضف STRIPE_SECRET_KEY و STRIPE_WEBHOOK_SECRET",
  planNotEnabledMessage: "الدفع المباشر غير مفعّل لهذه الخطة — لم يتم ربط سعر Stripe بعد",
};
