import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({ confirmName: z.string().min(1).max(160) });

/** Privacy control: destructive deletion of all org data (cascades). Audited. */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("OWNER");
    const { confirmName } = await parseBody(req, schema);
    const org = await db.organization.findUnique({ where: { id: ctx.orgId } });
    if (!org) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المساحة غير موجودة", 404);
    if (confirmName.trim() !== org.name.trim()) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "اسم التأكيد غير مطابق لاسم المساحة", 400);
    }
    // Resolve the acting user before deletion for a attributable audit record.
    const actor = await db.user.findUnique({ where: { id: ctx.userId }, select: { email: true } });
    await db.organization.delete({ where: { id: ctx.orgId } }); // all children cascade
    await audit({ actorType: "SYSTEM", actorRef: actor?.email ?? ctx.userName, action: AUDIT_ACTIONS.DATA_DELETE, metadata: { org: org.name } });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
