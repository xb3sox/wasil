import { NextRequest } from "next/server";
import type Stripe from "stripe";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/server/http";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { STRIPE_WEBHOOK_SECRET } from "@/lib/server/config";
import { getStripe } from "@/lib/server/billing";
import { emitAnalyticsEvent } from "@/lib/server/analytics-events";
import { logError } from "@/lib/server/logger";
import type { PlanId } from "@/lib/types";

/**
 * Stripe webhook — PUBLIC endpoint (no requireAuth): Stripe's servers call it
 * cross-site and authenticate the payload with the STRIPE_WEBHOOK_SECRET HMAC
 * signature, mirroring how /api/webhooks/whatsapp stays guard-free.
 *
 * State machine (kept intentionally simple and documented):
 *  - checkout.session.completed → apply the metadata plan, stamp plan + customer
 *    + subscription ids, clear trialEndsAt. This is the ONLY place a paid plan
 *    becomes active — the subscribe route merely opens Checkout.
 *  - customer.subscription.updated → active/trialing/past_due/unpaid keep the
 *    current plan (past_due/unpaid are Stripe dunning grace — if dunning fails,
 *    a `deleted` event follows). status === "canceled" drops the org to TRIAL.
 *  - customer.subscription.deleted → drop to TRIAL, clear subscription id
 *    (stripeCustomerId is kept so re-subscribes reuse the same customer).
 *
 * Ack semantics: 200 {received:true} for every verified event (handled or not),
 * 400 for bad signatures, 503 while billing is not configured. Processing
 * failures return 500 so Stripe retries with backoff.
 */

const VALID_PLANS: readonly string[] = ["TRIAL", "STARTER", "GROWTH", "BUSINESS", "ENTERPRISE"];

function asPlan(value: unknown): PlanId | null {
  return typeof value === "string" && VALID_PLANS.includes(value) ? (value as PlanId) : null;
}

/** Stripe expands nothing by default — ids arrive as strings, but tolerate expanded objects. */
function idOf(ref: string | { id: string } | null | undefined): string | null {
  if (!ref) return null;
  return typeof ref === "string" ? ref : ref.id;
}

async function resolveOrg(orgId: string | null, customerId: string | null) {
  if (orgId) {
    const org = await db.organization.findUnique({ where: { id: orgId }, select: { id: true, stripeSubscriptionId: true } });
    if (org) return org;
  }
  if (customerId) {
    const org = await db.organization.findFirst({ where: { stripeCustomerId: customerId }, select: { id: true, stripeSubscriptionId: true } });
    if (org) return org;
  }
  return null;
}

export async function POST(req: NextRequest) {
  const stripe = getStripe();
  if (!stripe || !STRIPE_WEBHOOK_SECRET) {
    return jsonError("WEBHOOK_NOT_CONFIGURED", "الفواتير المباشرة غير مهيأة — أضف STRIPE_SECRET_KEY و STRIPE_WEBHOOK_SECRET", 503);
  }
  const signature = req.headers.get("stripe-signature");
  if (!signature) return new Response("Unauthorized", { status: 400 });

  // Memory-DoS guard: Stripe event payloads are small JSON — refuse oversized
  // bodies before buffering them for signature verification.
  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (contentLength > 1024 * 1024) return new Response("Payload too large", { status: 413 });

  // Raw body is REQUIRED — signature verification runs over the exact bytes.
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, signature, STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    logError("[stripe-webhook] signature verification failed", { err });
    return new Response("Unauthorized", { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        const plan = asPlan(session.metadata?.plan);
        const subscriptionId = idOf(session.subscription);
        const customerId = idOf(session.customer);
        if (!session.metadata?.orgId || !plan || !subscriptionId) break; // not ours / malformed — ack
        const org = await db.organization.findUnique({
          where: { id: session.metadata.orgId },
          select: { id: true, plan: true, stripeSubscriptionId: true, planActivatedAt: true },
        });
        if (!org) break;
        // Idempotency: Stripe redelivers on timeout — skip already-applied state.
        if (org.plan === plan && org.stripeSubscriptionId === subscriptionId) break;
        // R3 (DB-1): stale-replay guard — Stripe retries failed deliveries for
        // up to 3 days, so an OLD checkout event (first delivery 500'd, then
        // the org subscribed to a NEWER plan) would otherwise re-apply the
        // superseded plan + a dead subscription id. Any replay predates the
        // current activation; a genuine upgrade always carries a newer
        // event.created. Residual (GATE-R3, accepted): a server clock ahead
        // of Stripe by more than the activation→upgrade gap could false-block
        // an upgrade landing inside that skew — bounded, NTP-dependent.
        if (org.planActivatedAt && event.created * 1000 < org.planActivatedAt.getTime()) break;
        // Audit r5 (R5B-3): a plan change opens a NEW subscription while the
        // previous one was never touched — Stripe kept invoicing S1 forever
        // while the app only referenced S2 (and DB-1's superseded guard
        // intentionally ignores S1's lifecycle events). Schedule the
        // superseded subscription to cancel at period end: the customer
        // already paid for the old period, and after it lapses exactly one
        // subscription stays active. Best-effort — the plan application must
        // never fail because of it (support can always cancel from the
        // Stripe dashboard).
        if (org.stripeSubscriptionId && org.stripeSubscriptionId !== subscriptionId) {
          try {
            await stripe.subscriptions.update(org.stripeSubscriptionId, { cancel_at_period_end: true });
          } catch (err) {
            logError("[stripe-webhook] superseded subscription cancel failed", { err });
          }
        }
        await db.organization.update({
          where: { id: org.id },
          data: {
            plan,
            planActivatedAt: new Date(),
            stripeCustomerId: customerId ?? undefined,
            stripeSubscriptionId: subscriptionId,
            trialEndsAt: null,
          },
        });
        await audit({
          orgId: org.id, actorType: "SYSTEM", actorRef: "stripe", action: AUDIT_ACTIONS.PLAN_CHANGE,
          resourceRef: plan, metadata: { event: event.type, subscriptionId },
        });
        // Funnel event (ISSUE-110 phase 7): the live paid-activation completed
        // (upgrade_started was recorded by the subscribe route's checkout hop).
        await emitAnalyticsEvent({ orgId: org.id, eventType: "upgrade_completed", entityRef: plan, metadata: { mode: "live", subscriptionId } });
        break;
      }

      case "customer.subscription.updated": {
        const sub = event.data.object;
        const org = await resolveOrg(idOf(sub.metadata?.orgId), idOf(sub.customer));
        if (!org) break;
        // R3 (DB-1): an event for a SUPERSEDED subscription must not apply —
        // S1's late-retried `deleted` used to drop an org that had already
        // moved to S2 back to TRIAL. Stale events are acked with no effects.
        const updatedSubId = idOf(sub.id);
        if (org.stripeSubscriptionId && updatedSubId && org.stripeSubscriptionId !== updatedSubId) break;
        if (sub.status === "canceled") {
          // Terminal cancel (immediately or at period end) — drop to TRIAL.
          await db.organization.update({
            where: { id: org.id },
            data: { plan: "TRIAL", stripeSubscriptionId: null, trialEndsAt: null },
          });
          await audit({
            orgId: org.id, actorType: "SYSTEM", actorRef: "stripe", action: AUDIT_ACTIONS.PLAN_CHANGE,
            resourceRef: "TRIAL", metadata: { event: event.type, subscriptionId: sub.id, status: sub.status },
          });
        }
        // active/trialing keep the plan; past_due/unpaid are dunning grace —
        // the `deleted` event (below) does the downgrade if recovery fails.
        break;
      }

      case "customer.subscription.deleted": {
        const sub = event.data.object;
        const org = await resolveOrg(idOf(sub.metadata?.orgId), idOf(sub.customer));
        if (!org) break;
        // R3 (DB-1): same superseded-subscription guard as `updated` above.
        const deletedSubId = idOf(sub.id);
        if (org.stripeSubscriptionId && deletedSubId && org.stripeSubscriptionId !== deletedSubId) break;
        await db.organization.update({
          where: { id: org.id },
          data: { plan: "TRIAL", stripeSubscriptionId: null },
        });
        await audit({
          orgId: org.id, actorType: "SYSTEM", actorRef: "stripe", action: AUDIT_ACTIONS.PLAN_CHANGE,
          resourceRef: "TRIAL", metadata: { event: event.type, subscriptionId: sub.id, status: sub.status },
        });
        break;
      }

      default:
        // Unhandled event types are acknowledged so Stripe stops retrying.
        break;
    }
    return Response.json({ received: true });
  } catch (e) {
    // Let Stripe retry (exponential backoff, up to 3 days) on transient
    // failures instead of silently dropping billing state changes.
    logError("[stripe-webhook] handler failed", { eventType: event.type, err: e });
    return Response.json({ received: false }, { status: 500 });
  }
}
