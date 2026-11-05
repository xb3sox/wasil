import "server-only";
import Stripe from "stripe";
import { db } from "@/lib/db";
import type { PlanId } from "@/lib/types";
import { APP_URL, STRIPE_SECRET_KEY, STRIPE_PRICE_STARTER, STRIPE_PRICE_GROWTH, STRIPE_PRICE_BUSINESS } from "./config";

/**
 * Stripe live-billing service layer — the ONLY place that touches the Stripe
 * SDK. All helpers are inert (null / throw) while STRIPE_SECRET_KEY is unset,
 * so the sandbox billing flow keeps working unchanged in non-prod.
 */

let stripeClient: Stripe | null | undefined;

/** Lazily-built Stripe SDK client. Returns null when billing is not live. */
export function getStripe(): Stripe | null {
  if (!STRIPE_SECRET_KEY) return null;
  if (stripeClient === undefined) {
    // apiVersion is pinned by the installed SDK — constructing without an
    // explicit override keeps types and wire behavior in sync.
    stripeClient = new Stripe(STRIPE_SECRET_KEY);
  }
  return stripeClient;
}

/**
 * Per-plan live price mapping. A paid plan without a configured price id is
 * NOT eligible for checkout — the subscribe route turns this into the
 * "live payment not enabled" 503 instead of falling back to free sandbox
 * activation (which would be a free-upgrade hole).
 */
export function stripePriceIdForPlan(plan: PlanId): string | null {
  switch (plan) {
    case "STARTER":
      return STRIPE_PRICE_STARTER || null;
    case "GROWTH":
      return STRIPE_PRICE_GROWTH || null;
    case "BUSINESS":
      return STRIPE_PRICE_BUSINESS || null;
    default:
      // TRIAL is free and ENTERPRISE is by quotation — never self-serve checkout.
      return null;
  }
}

export interface BillingOrg {
  id: string;
  name: string;
  stripeCustomerId: string | null;
}

/** Reuse the stored Stripe customer or create (and persist) a new one. */
export async function getOrCreateCustomer(org: BillingOrg): Promise<string> {
  const stripe = getStripe();
  if (!stripe) throw new Error("[billing] Stripe is not configured");
  if (org.stripeCustomerId) return org.stripeCustomerId;
  const customer = await stripe.customers.create({
    name: org.name,
    metadata: { orgId: org.id },
  });
  await db.organization.update({
    where: { id: org.id },
    data: { stripeCustomerId: customer.id },
  });
  return customer.id;
}

/**
 * Hosted Checkout session for a subscription. The org/plan ride in BOTH
 * session.metadata and subscription_data.metadata so the webhook can resolve
 * the tenant from either event (checkout.session.completed and
 * customer.subscription.*).
 */
export async function createCheckoutSession(input: {
  orgId: string;
  customerId: string;
  plan: PlanId;
  priceId: string;
}): Promise<Stripe.Checkout.Session> {
  const stripe = getStripe();
  if (!stripe) throw new Error("[billing] Stripe is not configured");
  // success/cancel URLs must be absolute — APP_URL is enforced in prod config.
  if (!APP_URL) throw new Error("[billing] APP_URL is required for Stripe checkout redirects");
  return stripe.checkout.sessions.create({
    mode: "subscription",
    customer: input.customerId,
    line_items: [{ price: input.priceId, quantity: 1 }],
    metadata: { orgId: input.orgId, plan: input.plan },
    subscription_data: { metadata: { orgId: input.orgId, plan: input.plan } },
    success_url: `${APP_URL}/?view=billing&stripe=success`,
    cancel_url: `${APP_URL}/?view=billing&stripe=cancel`,
    allow_promotion_codes: true,
  });
}
