import { NextRequest } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireUser } from "@/lib/server/guard";
import { slugify } from "@/lib/server/auth";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { toOrgDTO } from "@/lib/server/serialize";
import { setActiveOrg } from "@/lib/server/auth";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  name: z.string().min(1).max(160),
  industry: z.string().max(40).optional(),
  website: z.string().max(300).optional(),
});

export async function POST(req: NextRequest) {
  try {
    // requireUser (not requireAuth): a brand-new signup may have no membership
    // yet — creating their FIRST organization must not be blocked by the
    // "no active organization" check.
    const user = await requireUser();
    const data = await parseBody(req, schema);

    // Workspace cap per user (sandbox abuse guard) — counts ORGANIZATIONS the
    // user OWNS, not memberships: being invited to other orgs must not consume
    // the user's ability to create their own workspace.
    const owned = await db.membership.count({ where: { userId: user.id, role: "OWNER" } });
    if (owned >= 5) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "وصلت للحد الأقصى من مساحات العمل — 5", 403);
    }

    // Atomic: org + OWNER membership land together or not at all.
    const org = await db.$transaction(async (tx) => {
      const created = await tx.organization.create({
        data: { name: data.name, slug: slugify(data.name), industry: data.industry, website: data.website },
      });
      await tx.membership.create({ data: { userId: user.id, orgId: created.id, role: "OWNER" } });
      return created;
    }).catch((err) => {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new HttpError(API_ERROR_CODES.CONFLICT, "تعذر إنشاء مساحة العمل — تعارض في المعرف، أعد المحاولة", 409);
      }
      throw err;
    });

    await setActiveOrg(org.id);
    await audit({ orgId: org.id, actorRef: user.email, action: AUDIT_ACTIONS.ORG_UPDATE, metadata: { created: true } });
    const withRel = await db.organization.findUnique({ where: { id: org.id } });
    return jsonOk({ org: toOrgDTO(withRel!) });
  } catch (e) {
    return handleApiError(e);
  }
}
