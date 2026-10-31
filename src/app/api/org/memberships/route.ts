import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireUser } from "@/lib/server/guard";
import { db } from "@/lib/db";
import { toOrgDTO } from "@/lib/server/serialize";
import type { MembershipDTO, Role } from "@/lib/types";

export async function GET() {
  try {
    const user = await requireUser();
    const memberships = await db.membership.findMany({
      where: { userId: user.id },
      include: { org: true },
      orderBy: { createdAt: "asc" },
    });
    return jsonOk<MembershipDTO[]>(memberships.map((m) => ({ org: toOrgDTO(m.org), role: m.role as Role })));
  } catch (e) {
    return handleApiError(e);
  }
}
