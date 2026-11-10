import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { verifyPassword } from "@/lib/server/auth";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { invalidateRagCache } from "@/lib/server/rag";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  confirmName: z.string().min(1).max(160),
  // Re-auth proof: the session cookie alone must not be enough to wipe an org
  // (stolen/lingering session on a shared machine). The password is verified
  // against the acting user's stored scrypt hash.
  password: z.string().min(1).max(200),
});

/** Privacy control: destructive deletion of all org data (cascades). Audited. */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("OWNER");
    const { confirmName, password } = await parseBody(req, schema);
    const org = await db.organization.findUnique({ where: { id: ctx.orgId } });
    if (!org) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المساحة غير موجودة", 404);
    if (confirmName.trim() !== org.name.trim()) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "اسم التأكيد غير مطابق لاسم المساحة", 400);
    }
    // Resolve the acting user before deletion for an attributable audit record
    // — and verify the password against THEIR hash (not just any org member).
    const actor = await db.user.findUnique({
      where: { id: ctx.userId },
      select: { email: true, passwordHash: true },
    });
    if (!actor || !(await verifyPassword(password, actor.passwordHash))) {
      throw new HttpError(API_ERROR_CODES.FORBIDDEN, "كلمة المرور غير صحيحة", 403);
    }
    await db.organization.delete({ where: { id: ctx.orgId } }); // all children cascade
    invalidateRagCache(ctx.orgId); // PERF-1: all org chunks cascaded away
    await audit({ actorType: "SYSTEM", actorRef: actor.email, action: AUDIT_ACTIONS.DATA_DELETE, metadata: { org: org.name } });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
