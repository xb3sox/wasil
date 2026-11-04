import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { audit } from "@/lib/server/audit";
import { API_ERROR_CODES } from "@/lib/types";

// Not (yet) in AUDIT_ACTIONS — same "domain.action" convention as the create route.
const AUDIT_APIKEY_REVOKE = "apikey.revoke";

/** Revokes an API key (soft delete — historical usage stays attributable). */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("ADMIN");
    const { id } = await params;
    const key = await db.apiKey.findFirst({ where: { id, orgId: ctx.orgId } });
    if (!key) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "المفتاح غير موجود", 404);
    if (!key.revokedAt) {
      await db.apiKey.update({ where: { id: key.id }, data: { revokedAt: new Date() } });
      await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_APIKEY_REVOKE, resourceRef: key.id, metadata: { name: key.name, prefix: key.prefix } });
    }
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
