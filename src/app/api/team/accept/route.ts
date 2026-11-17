import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireUser } from "@/lib/server/guard";
import { rateLimitAsync } from "@/lib/server/ratelimit-async";
import { sha256Field } from "@/lib/server/crypto";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES, type Role } from "@/lib/types";
import { PLANS } from "@/lib/plans";

// ISSUE-107: team invites previously worked ONLY for brand-new accounts —
// registration consumed the token, but a signed-in invitee (the common case
// in a multi-tenant SaaS) had no way to accept: /login dropped the ?invite=
// token and no accept endpoint existed. This route completes the contract:
// same hash-at-rest lookup (SEC-1), same email-binding rule (a forwarded
// token must not grant membership), same plan-cap defense as registration.

const schema = z.object({ token: z.string().min(10).max(200) });

export async function POST(req: NextRequest) {
  try {
    const authUser = await requireUser();
    const rl = await rateLimitAsync(`invite-accept:${authUser.id}`, 10, 60 * 60_000);
    if (!rl.ok) {
      throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر ساعة ثم أعد المحاولة", 429);
    }
    const { token } = await parseBody(req, schema);

    const invite = await db.invite.findUnique({ where: { tokenHash: sha256Field(token) }, include: { org: true } });
    if (!invite || invite.status !== "PENDING") {
      throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الدعوة غير موجودة أو منتهية — اطلب دعوة جديدة", 404);
    }
    if (invite.expiresAt && invite.expiresAt.getTime() < Date.now()) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "انتهت صلاحية الدعوة — اطلب دعوة جديدة من مسؤول الفريق", 400);
    }
    if (invite.email.toLowerCase() !== authUser.email.toLowerCase()) {
      // Bound to the invited email (registration's rule): sign in with THAT
      // account to accept. The invited address is not echoed back — the token
      // holder may be a forwarder, not the invitee.
      throw new HttpError(API_ERROR_CODES.FORBIDDEN, "الدعوة موجّهة لبريد آخر — سجّل الدخول بحساب البريد المدعو", 403);
    }

    const existingMembership = await db.membership.findUnique({
      where: { userId_orgId: { userId: authUser.id, orgId: invite.orgId } },
    });
    if (existingMembership) {
      // Idempotent: an already-member accept just burns the pending invite.
      await db.invite.update({ where: { id: invite.id }, data: { status: "ACCEPTED" } }).catch(() => {});
      return jsonOk({ ok: true, orgName: invite.org?.name ?? "", role: existingMembership.role as Role, alreadyMember: true });
    }

    // Same plan-cap defense as registration — but here we reject explicitly
    // (the user is signed in and can act on the error).
    const memberCount = await db.membership.count({ where: { orgId: invite.orgId } });
    const cap = PLANS[(invite.org?.plan as keyof typeof PLANS) ?? "TRIAL"]?.members ?? PLANS.TRIAL.members;
    if (memberCount >= cap) {
      throw new HttpError(API_ERROR_CODES.QUOTA, "وصلت مساحة العمل حد أعضاء خطتها — اطلب من المالك الترقية أو إزالة عضو", 429);
    }

    const membership = await db.membership.create({
      data: { userId: authUser.id, orgId: invite.orgId, role: invite.role },
    });
    await db.invite.update({ where: { id: invite.id }, data: { status: "ACCEPTED" } });
    await audit({
      orgId: invite.orgId,
      actorRef: authUser.name || authUser.email,
      action: AUDIT_ACTIONS.TEAM_ACCEPT,
      resourceRef: invite.id,
      metadata: { email: invite.email, role: invite.role },
    });
    return jsonOk({ ok: true, orgName: invite.org?.name ?? "", role: membership.role as Role, alreadyMember: false });
  } catch (e) {
    return handleApiError(e);
  }
}
