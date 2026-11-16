/**
 * PATCH /api/team/role — change a member's organization role.
 *
 * Permission matrix (F-17):
 *   OWNER → may change any member's role, EXCEPT: OWNER rows (ownership moves
 *           via the dedicated transfer-ownership route) and their own row
 *           (self-lockout guard below).
 *   ADMIN → may change AGENT_MANAGER / SUPPORT_AGENT / VIEWER rows only —
 *           ADMIN rows are out of reach (F-17: promoting, demoting or
 *           otherwise touching a fellow admin is an OWNER-only action, so one
 *           admin cannot erase another's oversight) and OWNER rows are
 *           immutable for everyone.
 */
import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth, roleAtLeast } from "@/lib/server/guard";
import { invalidateOtherSessions } from "@/lib/server/auth";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES, type Role } from "@/lib/types";

const schema = z.object({
  membershipId: z.string().min(1),
  role: z.enum(["ADMIN", "AGENT_MANAGER", "SUPPORT_AGENT", "VIEWER"]),
});

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireAuth("ADMIN");
    const { membershipId, role } = await parseBody(req, schema);
    const membership = await db.membership.findUnique({ where: { id: membershipId } });
    if (!membership || membership.orgId !== ctx.orgId) {
      throw new HttpError(API_ERROR_CODES.NOT_FOUND, "العضو غير موجود", 404);
    }
    if (membership.role === "OWNER") {
      throw new HttpError(API_ERROR_CODES.FORBIDDEN, "لا يمكن تغيير دور مالك المساحة", 403);
    }
    // Self-lockout guard: an ADMIN picking a lower role for their own row
    // would instantly strip their own permissions with no one to undo it
    // (role changes are audited but not self-revertible below OWNER).
    if (membership.userId === ctx.userId) {
      throw new HttpError(API_ERROR_CODES.FORBIDDEN, "لا يمكنك تغيير دورك الخاص — اطلب ذلك من مالك المساحة", 403);
    }
    // F-17 (audit): ADMIN rows are OWNER-managed — an acting user below OWNER
    // (requireAuth("ADMIN") makes that exactly ADMIN) may not modify a fellow
    // admin's row.
    if (!roleAtLeast(ctx.role, "OWNER") && membership.role === "ADMIN") {
      throw new HttpError(API_ERROR_CODES.FORBIDDEN, "تعديل أدوار المديرين متاح لمالك المساحة فقط", 403);
    }
    await db.membership.update({ where: { id: membershipId }, data: { role } });
    // ISSUE-013 (GAP 2): a role DEMOTION is a permission downgrade for every
    // device the member is signed in on — sessions implicitly carry the old
    // authority (cached UI, in-flight calls), so all of the affected user's
    // sessions are revoked and they re-login into the new role. The canonical
    // rank order lives in guard.ts ROLE_LEVEL; roleAtLeast(new, current) is
    // false exactly when the new role is lower. Lateral/promotion changes
    // revoke nothing. The acting admin's own session is untouched by
    // construction (self-change is blocked above, and only the target's
    // userId is passed to the revocation helper).
    const isDemotion = !roleAtLeast(role, membership.role as Role);
    const sessionsRevoked = isDemotion ? await invalidateOtherSessions(membership.userId) : 0;
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.TEAM_ROLE_CHANGE, resourceRef: membershipId, metadata: { role, previousRole: membership.role, demotion: isDemotion, sessionsRevoked } });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
