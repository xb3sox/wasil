import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { audit } from "@/lib/server/audit";
import { newApiKeySecret } from "@/lib/server/integrations";
import { toApiKeyDTO } from "@/lib/server/serialize";
import { API_ERROR_CODES } from "@/lib/types";

// apikey.* actions are not (yet) in AUDIT_ACTIONS — kept as literals so the
// audit log renders them consistently with the "domain.action" convention.
const AUDIT_APIKEY_CREATE = "apikey.create";

const MAX_ACTIVE_KEYS = 10;

const schema = z.object({
  name: z.string().trim().min(1).max(100),
});

/** Lists the org's API keys — prefix + status only, never the raw secret or hash. */
export async function GET() {
  try {
    const ctx = await requireAuth("ADMIN");
    const rows = await db.apiKey.findMany({
      where: { orgId: ctx.orgId },
      orderBy: { createdAt: "desc" },
    });
    return jsonOk({ keys: rows.map(toApiKeyDTO) });
  } catch (e) {
    return handleApiError(e);
  }
}

/** Issues a new API key — the raw secret is returned exactly once. */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("ADMIN");
    const { name } = await parseBody(req, schema);

    const activeCount = await db.apiKey.count({ where: { orgId: ctx.orgId, revokedAt: null } });
    if (activeCount >= MAX_ACTIVE_KEYS) {
      throw new HttpError(API_ERROR_CODES.QUOTA, "وصلت الحد الأقصى لعدد المفاتيح", 429);
    }

    const { raw, hash, prefix } = newApiKeySecret();
    const key = await db.apiKey.create({
      data: {
        orgId: ctx.orgId,
        name,
        keyHash: hash,
        prefix,
        createdBy: ctx.userId,
      },
    });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_APIKEY_CREATE, resourceRef: key.id, metadata: { name, prefix } });
    return jsonOk({ key: toApiKeyDTO(key), secret: raw }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
