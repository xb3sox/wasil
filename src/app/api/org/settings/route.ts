import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { toOrgDTO } from "@/lib/server/serialize";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  name: z.string().min(1).max(160).optional(),
  industry: z.string().max(40).optional(),
  website: z.string().max(300).optional(),
  description: z.string().max(2000).optional(),
  locale: z.enum(["ar", "en"]).optional(),
  dataRetentionDays: z.union([z.literal(90), z.literal(180), z.literal(365)]).optional(),
  onboardingDismissed: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireAuth("ADMIN");
    const data = await parseBody(req, schema);
    const org = await db.organization.update({ where: { id: ctx.orgId }, data });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.ORG_UPDATE, metadata: data as Record<string, unknown> });
    return jsonOk({ org: toOrgDTO(org) });
  } catch (e) {
    return handleApiError(e);
  }
}

export async function GET() {
  try {
    const ctx = await requireAuth("VIEWER");
    const org = await db.organization.findUnique({ where: { id: ctx.orgId } });
    // Standard 404 pattern — the `org!` non-null assertion crashed with a raw
    // TypeError (500) if the org vanished mid-session.
    if (!org) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المساحة غير موجودة", 404);
    return jsonOk({ org: toOrgDTO(org) });
  } catch (e) {
    return handleApiError(e);
  }
}
