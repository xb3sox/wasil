import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { isSandboxBilling } from "@/lib/plans";
import { getPaymentsAdapter } from "@/lib/server/payments/adapter";
import { emitAnalyticsEvent } from "@/lib/server/analytics-events";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({ plan: z.enum(["TRIAL", "STARTER", "GROWTH", "BUSINESS", "ENTERPRISE"]) });

/**
 * Subscribe — two flows:
 *
 * 1. LIVE (payments provider configured, ISSUE-027): opens a hosted checkout
 *    via the provider adapter (Stripe Checkout session · Moyasar invoice
 *    page) and returns { url } — the plan itself is only applied by the
 *    /api/billing/webhook callback.
 * 2. SANDBOX (no provider config, non-prod): applies the plan locally with
 *    no charge — unchanged legacy behavior.
 *
 * A configured provider with a MISSING price for the requested plan is a hard
 * 503: partial setups must never fall through to free sandbox activation of
 * paid plans.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("ADMIN");
    const { plan } = await parseBody(req, schema);

    // --- Live checkout path (provider adapter) ---
    const adapter = getPaymentsAdapter();
    if (plan !== "TRIAL" && adapter.isCheckoutConfigured()) {
      if (!adapter.isPlanEnabled(plan)) {
        throw new HttpError(API_ERROR_CODES.EXTERNAL, adapter.planNotEnabledMessage, 503);
      }
      // Funnel event (ISSUE-110 phase 7): the paid-activation flow started —
      // completion is recorded by the billing webhook (checkout.completed).
      await emitAnalyticsEvent({ orgId: ctx.orgId, eventType: "upgrade_started", entityRef: plan, metadata: { mode: "live" } });
      const org = await db.organization.findUniqueOrThrow({
        where: { id: ctx.orgId },
        select: { id: true, name: true },
      });
      const checkout = await adapter.createCheckout({ orgId: org.id, orgName: org.name, plan });
      await audit({
        orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.PLAN_CHANGE,
        resourceRef: plan, metadata: { provider: adapter.id, sessionId: checkout.sessionId, checkoutInitiatedAt: new Date().toISOString() },
      });
      // The hosted-page url is guaranteed by both providers, but guard anyway.
      if (!checkout.url) {
        throw new HttpError(API_ERROR_CODES.EXTERNAL, "تعذر فتح صفحة الدفع — حاول مجددًا", 502);
      }
      return jsonOk({ url: checkout.url, plan });
    }

    // --- Sandbox path (unchanged) ---
    if (!isSandboxBilling() && plan !== "TRIAL") {
      throw new HttpError(API_ERROR_CODES.EXTERNAL, "الدفع المباشر غير مفعّل بعد — يتطلب ربط مزود مدفوعات سعودي معتمد", 503);
    }
    // Funnel events (ISSUE-110 phase 7): sandbox activation is honest about
    // what it is — an upgrade flow that starts AND completes locally with no
    // charge (the live path completes via the webhook instead).
    if (plan !== "TRIAL") {
      await emitAnalyticsEvent({ orgId: ctx.orgId, eventType: "upgrade_started", entityRef: plan, metadata: { mode: "sandbox" } });
    }
    await db.organization.update({
      where: { id: ctx.orgId },
      data: { plan, planActivatedAt: new Date() },
    });
    if (plan !== "TRIAL") {
      await emitAnalyticsEvent({ orgId: ctx.orgId, eventType: "upgrade_completed", entityRef: plan, metadata: { mode: "sandbox" } });
    }
    await audit({
      orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.PLAN_CHANGE,
      resourceRef: plan, metadata: { sandbox: isSandboxBilling(), activatedAt: new Date().toISOString() },
    });
    return jsonOk({ ok: true, plan, sandbox: isSandboxBilling() });
  } catch (e) {
    return handleApiError(e);
  }
}
