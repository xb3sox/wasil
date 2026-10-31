import { handleApiError, jsonOk } from "@/lib/server/http";
import { db } from "@/lib/db";
import { getCurrentUser, getActiveOrgId } from "@/lib/server/auth";
import { toOrgDTO } from "@/lib/server/serialize";
import type { MeResponse, Role } from "@/lib/types";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return jsonOk<MeResponse>({ user: null, memberships: [], activeOrgId: null });
    const memberships = await db.membership.findMany({
      where: { userId: user.id },
      include: { org: true },
      orderBy: { createdAt: "asc" },
    });
    const activeOrgId = await getActiveOrgId(user.id);
    return jsonOk<MeResponse>({
      user,
      activeOrgId,
      memberships: memberships.map((m) => ({ org: toOrgDTO(m.org), role: m.role as Role })),
    });
  } catch (e) {
    return handleApiError(e);
  }
}
