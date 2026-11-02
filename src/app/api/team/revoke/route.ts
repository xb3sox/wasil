import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({ inviteId: z.string().min(1).max(64) });

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("ADMIN");
    const { inviteId } = await parseBody(req, schema);
    const invite = await db.invite.findUnique({ where: { id: inviteId } });
    if (!invite || invite.orgId !== ctx.orgId) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الدعوة غير موجودة", 404);
    await db.invite.update({ where: { id: inviteId }, data: { status: "REVOKED" } });
    // Distinct action so the audit log renders "invite revoked" (not "member invited").
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.TEAM_REVOKE, resourceRef: inviteId, metadata: { email: invite.email } });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
