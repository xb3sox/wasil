import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { isSandboxBilling } from "@/lib/plans";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({ plan: z.enum(["TRIAL", "STARTER", "GROWTH", "BUSINESS", "ENTERPRISE"]) });

/**
 * Sandbox activation — live payments require a verified Saudi payment provider
 * (Moyasar / PayTabs / Tap) with webhook-backed subscription state. Until those
 * credentials exist, plan changes are applied locally and clearly labeled sandbox.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("ADMIN");
    const { plan } = await parseBody(req, schema);
    if (!isSandboxBilling() && plan !== "TRIAL") {
      throw new HttpError(API_ERROR_CODES.EXTERNAL, "الدفع المباشر غير مفعّل بعد — يتطلب ربط مزود مدفوعات سعودي معتمد", 503);
    }
    await db.organization.update({
      where: { id: ctx.orgId },
      data: { plan, planActivatedAt: new Date() },
    });
    await audit({
      orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.PLAN_CHANGE,
      resourceRef: plan, metadata: { sandbox: isSandboxBilling(), activatedAt: new Date().toISOString() },
    });
    return jsonOk({ ok: true, plan, sandbox: isSandboxBilling() });
  } catch (e) {
    return handleApiError(e);
  }
}
