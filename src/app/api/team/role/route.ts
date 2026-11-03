import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES } from "@/lib/types";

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
    await db.membership.update({ where: { id: membershipId }, data: { role } });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.TEAM_ROLE_CHANGE, resourceRef: membershipId, metadata: { role } });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
