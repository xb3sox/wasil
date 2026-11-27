import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/server/http";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { getPaymentsAdapter } from "@/lib/server/payments/adapter";
import { emitAnalyticsEvent } from "@/lib/server/analytics-events";
import { logError } from "@/lib/server/logger";

/**
 * Billing webhook — PUBLIC endpoint (no requireAuth): PSP servers call it
 * cross-site and authenticate the payload (Stripe: HMAC stripe-signature over
 * the raw bytes via constructEventAsync; Moyasar: envelope secret_token +
 * authoritative invoice fetch-back), mirroring how /api/webhooks/whatsapp
 * stays guard-free. Verification itself lives in the provider adapter
 * (ISSUE-027); this route is the provider-neutral state machine.
 *
 * State machine (kept intentionally simple and documented):
 *  - checkout.completed → apply the metadata plan, stamp plan + customer +
 *    payment reference ids, clear trialEndsAt. This is the ONLY place a paid
 *    plan becomes active — the subscribe route merely opens checkout.
 *  - subscription.canceled (Stripe: subscription deleted/canceled · Moyasar:
 *    refunded/voided invoice) → drop the org to TRIAL, clear the payment
 *    reference (the provider customer id is kept so re-subscribes reuse it).
 *
 * Ack semantics: 200 {received:true} for every verified event (handled or
 * not), 400 for failed verification, 503 while billing is not configured.
 * Processing failures return 500 so the PSP retries with backoff.
 */

async function resolveOrg(orgId: string | null, customerRef: string | null) {
  if (orgId) {
    const org = await db.organization.findUnique({ where: { id: orgId }, select: { id: true, stripeSubscriptionId: true } });
    if (org) return org;
  }
  if (customerRef) {
    const org = await db.organization.findFirst({ where: { stripeCustomerId: customerRef }, select: { id: true, stripeSubscriptionId: true } });
    if (org) return org;
  }
  return null;
}

export async function POST(req: NextRequest) {
  const adapter = getPaymentsAdapter();
  if (!adapter.isWebhookConfigured()) {
    return jsonError("WEBHOOK_NOT_CONFIGURED", adapter.unconfiguredMessage, 503);
  }

  // Memory-DoS guard: billing event payloads are small JSON — refuse
  // oversized bodies before buffering them for verification.
  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (contentLength > 1024 * 1024) return new Response("Payload too large", { status: 413 });

  // Raw body is REQUIRED — verification runs over the exact bytes.
  const body = await req.text();
  let event;
  try {
    const parsed = await adapter.verifyAndParseWebhook(body, req.headers);
    if (!parsed) return new Response("Unauthorized", { status: 400 });
    event = parsed;
  } catch (err) {
    // Transient failure (e.g. Moyasar fetch-back network error) — 500 so the
    // PSP retries instead of silently dropping billing state changes.
    logError("[billing-webhook] verification failed transiently", { provider: adapter.id, err });
    return Response.json({ received: false }, { status: 500 });
  }

  try {
    switch (event.kind) {
      case "checkout.completed": {
        const plan = event.plan;
        const paymentRef = event.paymentRef;
        if (!event.orgId || !plan || !paymentRef) break; // not ours / malformed — ack
        const org = await db.organization.findUnique({
          where: { id: event.orgId },
          select: { id: true, plan: true, stripeSubscriptionId: true, planActivatedAt: true },
        });
        if (!org) break;
        // Idempotency: PSPs redeliver on timeout — skip already-applied state.
        if (org.plan === plan && org.stripeSubscriptionId === paymentRef) break;
        // R3 (DB-1): stale-replay guard — PSPs retry failed deliveries for
        // days, so an OLD checkout event (first delivery 500'd, then the org
        // subscribed to a NEWER plan) would otherwise re-apply the superseded
        // plan + a dead payment reference. Any replay predates the current
        // activation; a genuine upgrade always carries a newer event time.
        // Residual (GATE-R3, accepted): a server clock ahead of the PSP by
        // more than the activation→upgrade gap could false-block an upgrade
        // landing inside that skew — bounded, NTP-dependent.
        if (event.createdMs && org.planActivatedAt && event.createdMs < org.planActivatedAt.getTime()) break;
        // Audit r5 (R5B-3): a plan change opens a NEW payment while the
        // previous one was never touched — the PSP kept invoicing S1 forever
        // while the app only referenced S2. Schedule the superseded payment
        // to cancel at period end (Stripe subscriptions; no-op for
        // invoice-per-period providers): the customer already paid for the
        // old period, and after it lapses exactly one payment stays active.
        // Best-effort — the plan application must never fail because of it.
        if (org.stripeSubscriptionId && org.stripeSubscriptionId !== paymentRef) {
          try {
            await adapter.cancelAtPeriodEnd(org.stripeSubscriptionId);
          } catch (err) {
            logError("[billing-webhook] superseded payment cancel failed", { provider: adapter.id, err });
          }
        }
        await db.organization.update({
          where: { id: org.id },
          data: {
            plan,
            planActivatedAt: new Date(),
            stripeCustomerId: event.customerRef ?? undefined,
            stripeSubscriptionId: paymentRef,
            trialEndsAt: null,
          },
        });
        await audit({
          orgId: org.id, actorType: "SYSTEM", actorRef: adapter.id, action: AUDIT_ACTIONS.PLAN_CHANGE,
          resourceRef: plan, metadata: { event: event.rawType, paymentRef },
        });
        // Funnel event (ISSUE-110 phase 7): the live paid-activation completed
        // (upgrade_started was recorded by the subscribe route's checkout hop).
        await emitAnalyticsEvent({ orgId: org.id, eventType: "upgrade_completed", entityRef: plan, metadata: { mode: "live", paymentRef } });
        break;
      }

      case "subscription.canceled": {
        const org = await resolveOrg(event.orgId, event.customerRef);
        if (!org) break;
        // R3 (DB-1): an event for a SUPERSEDED payment must not apply —
        // S1's late-retried cancel used to drop an org that had already
        // moved to S2 back to TRIAL. Stale events are acked with no effects.
        if (org.stripeSubscriptionId && event.paymentRef && org.stripeSubscriptionId !== event.paymentRef) break;
        await db.organization.update({
          where: { id: org.id },
          data: { plan: "TRIAL", stripeSubscriptionId: null },
        });
        await audit({
          orgId: org.id, actorType: "SYSTEM", actorRef: adapter.id, action: AUDIT_ACTIONS.PLAN_CHANGE,
          resourceRef: "TRIAL", metadata: { event: event.rawType, paymentRef: event.paymentRef },
        });
        break;
      }

      default:
        // Unhandled event types are acknowledged so the PSP stops retrying.
        break;
    }
    return Response.json({ received: true });
  } catch (e) {
    // Let the PSP retry (exponential backoff) on transient failures instead
    // of silently dropping billing state changes.
    logError("[billing-webhook] handler failed", { provider: adapter.id, eventKind: event.kind, err: e });
    return Response.json({ received: false }, { status: 500 });
  }
}
