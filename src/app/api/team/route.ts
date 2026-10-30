import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { db } from "@/lib/db";
import { toMemberDTO, toInviteDTO } from "@/lib/server/serialize";

export async function GET() {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const [members, invites] = await Promise.all([
      db.membership.findMany({ where: { orgId: ctx.orgId }, include: { user: true }, orderBy: { createdAt: "asc" } }),
      db.invite.findMany({ where: { orgId: ctx.orgId, status: "PENDING" }, orderBy: { createdAt: "desc" } }),
    ]);
    return jsonOk({ members: members.map(toMemberDTO), invites: invites.map(toInviteDTO) });
  } catch (e) {
    return handleApiError(e);
  }
}
