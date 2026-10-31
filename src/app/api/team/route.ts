import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth, roleAtLeast } from "@/lib/server/guard";
import { db } from "@/lib/db";
import { toMemberDTO, toInviteDTO } from "@/lib/server/serialize";

export async function GET() {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const [members, invites] = await Promise.all([
      db.membership.findMany({ where: { orgId: ctx.orgId }, include: { user: true }, orderBy: { createdAt: "asc" } }),
      db.invite.findMany({ where: { orgId: ctx.orgId, status: "PENDING" }, orderBy: { createdAt: "desc" } }),
    ]);
    // Invite tokens are admin secrets — only ADMIN/OWNER may see the raw value.
    const visibleInvites = invites.map((i) => {
      const dto = toInviteDTO(i);
      return roleAtLeast(ctx.role, "ADMIN") ? dto : { ...dto, token: null };
    });
    return jsonOk({ members: members.map(toMemberDTO), invites: visibleInvites });
  } catch (e) {
    return handleApiError(e);
  }
}
