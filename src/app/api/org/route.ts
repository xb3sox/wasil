import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { slugify } from "@/lib/server/auth";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { toOrgDTO } from "@/lib/server/serialize";
import { setActiveOrg } from "@/lib/server/auth";

const schema = z.object({
  name: z.string().min(1).max(160),
  industry: z.string().max(40).optional(),
  website: z.string().max(300).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth("VIEWER");
    const data = await parseBody(req, schema);
    const org = await db.organization.create({
      data: { name: data.name, slug: slugify(data.name), industry: data.industry, website: data.website },
    });
    await db.membership.create({ data: { userId: user.userId, orgId: org.id, role: "OWNER" } });
    await setActiveOrg(org.id);
    await audit({ orgId: org.id, actorRef: user.userName, action: AUDIT_ACTIONS.ORG_UPDATE, metadata: { created: true } });
    const withRel = await db.organization.findUnique({ where: { id: org.id } });
    return jsonOk({ org: toOrgDTO(withRel!) });
  } catch (e) {
    return handleApiError(e);
  }
}
