import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireUser } from "@/lib/server/guard";
import { setActiveOrg } from "@/lib/server/auth";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({ orgId: z.string().min(1).max(64) });

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const { orgId } = await parseBody(req, schema);
    const membership = await db.membership.findUnique({
      where: { userId_orgId: { userId: user.id, orgId } },
    });
    if (!membership) throw new HttpError(API_ERROR_CODES.FORBIDDEN, "ليست عضوية لديك", 403);
    await setActiveOrg(orgId);
    // OBS-2: workspace switches are org-scoped compliance events (the audit
    // trail of the newly-active org records who entered it).
    await audit({ orgId, actorRef: user.email, action: AUDIT_ACTIONS.ORG_SWITCH, resourceRef: orgId });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
