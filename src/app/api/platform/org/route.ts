import { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requirePlatformAdmin } from "@/lib/server/guard";
import { db } from "@/lib/db";
import { API_ERROR_CODES } from "@/lib/types";
import { PLANS } from "@/lib/plans";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";

const schema = z.object({
  orgId: z.string().min(1).max(64),
  action: z.enum(["SET_PLAN", "SUSPEND", "UNSUSPEND"]),
  plan: z.string().max(32).optional(),
});

/**
 * POST /api/platform/org — Wasil-staff tenant actions: plan change,
 * suspend, unsuspend. Audited per action; the demo tenant can never be
 * suspended (it backs the public landing-page widget and demo logins).
 */
export async function POST(req: NextRequest) {
  try {
    const staff = await requirePlatformAdmin();
    const { orgId, action, plan } = await parseBody(req, schema);

    const org = await db.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المساحة غير موجودة", 404);

    if (action === "SET_PLAN") {
      if (!plan || !(plan in PLANS)) {
        throw new HttpError(API_ERROR_CODES.VALIDATION, "خطة غير معروفة", 400);
      }
      await db.organization.update({
        where: { id: orgId },
        data: { plan, planActivatedAt: new Date(), trialEndsAt: plan === "TRIAL" ? org.trialEndsAt : null },
      });
      await audit({
        orgId,
        actorType: "USER",
        actorRef: staff.email,
        action: AUDIT_ACTIONS.PLAN_CHANGE,
        metadata: { platform: true, from: org.plan, to: plan },
      });
    } else if (action === "SUSPEND") {
      if (org.isDemo) {
        throw new HttpError(API_ERROR_CODES.VALIDATION, "لا يمكن تعليق المساحة التجريبية", 400);
      }
      // Self-lockout guard: staff suspending a workspace they belong to cuts
      // their own session (below) with no one left to unsuspend it.
      const selfMember = await db.membership.findUnique({
        where: { userId_orgId: { userId: staff.id, orgId } },
      });
      if (selfMember) {
        throw new HttpError(API_ERROR_CODES.VALIDATION, "لا يمكن تعليق مساحة تنتمي إليها", 400);
      }
      await db.organization.update({ where: { id: orgId }, data: { suspendedAt: new Date() } });
      // Cut every live session in the tenant — suspension is immediate.
      const members = await db.membership.findMany({ where: { orgId }, select: { userId: true } });
      await db.session.deleteMany({ where: { userId: { in: members.map((m) => m.userId) } } });
      await audit({
        orgId,
        actorType: "USER",
        actorRef: staff.email,
        action: AUDIT_ACTIONS.ORG_UPDATE,
        metadata: { platform: true, suspended: true },
      });
    } else {
      await db.organization.update({ where: { id: orgId }, data: { suspendedAt: null } });
      await audit({
        orgId,
        actorType: "USER",
        actorRef: staff.email,
        action: AUDIT_ACTIONS.ORG_UPDATE,
        metadata: { platform: true, suspended: false },
      });
    }

    return jsonOk({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
