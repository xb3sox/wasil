import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { getEntitlements } from "@/lib/server/usage";
import { newToken } from "@/lib/server/auth";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { toInviteDTO } from "@/lib/server/serialize";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  email: z.string().email().max(200),
  role: z.enum(["ADMIN", "AGENT_MANAGER", "SUPPORT_AGENT", "VIEWER"]),
});

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("ADMIN");
    const { email, role } = await parseBody(req, schema);
    const normalized = email.toLowerCase();

    const existingUser = await db.user.findUnique({ where: { email: normalized } });
    if (existingUser) {
      const existingMembership = await db.membership.findUnique({
        where: { userId_orgId: { userId: existingUser.id, orgId: ctx.orgId } },
      });
      if (existingMembership) throw new HttpError(API_ERROR_CODES.CONFLICT, "هذا العضو موجود بالفريق", 409);
    }

    const e = await getEntitlements(ctx.orgId);
    if (e.usedMembers + (await db.invite.count({ where: { orgId: ctx.orgId, status: "PENDING" } })) >= e.members) {
      throw new HttpError(API_ERROR_CODES.QUOTA, "وصلت حد أعضاء خطتك — قم بالترقية لإضافة المزيد", 429);
    }

    const invite = await db.invite.create({
      data: { orgId: ctx.orgId, email: normalized, role, token: newToken(), invitedBy: ctx.userName },
    });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.TEAM_INVITE, resourceRef: invite.id, metadata: { email: normalized, role } });
    return jsonOk({ invite: toInviteDTO(invite) });
  } catch (e) {
    return handleApiError(e);
  }
}
