import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireUser } from "@/lib/server/guard";
import { currentSessionTokenHash, destroySession } from "@/lib/server/auth";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { rateLimitAsync } from "@/lib/server/ratelimit-async";
import { API_ERROR_CODES } from "@/lib/types";

/**
 * DELETE /api/auth/sessions/[id] — revoke one of the caller's own sessions
 * (user-scoped, no org). A foreign or unknown id is the SAME 404 — no
 * existence leak across users. Revoking the CURRENT device's session goes
 * through destroySession() so the cookies are properly cleared; other rows
 * are deleted scoped to { id, userId } (defense-in-depth beside the guard).
 * Account-level audit (OBS-2) — no orgId.
 */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const rl = await rateLimitAsync(`sessrev:${user.id}`, 10, 15 * 60_000);
    if (!rl.ok) {
      throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر قليلًا ثم أعد المحاولة", 429);
    }
    const { id } = await params;
    const session = await db.session.findUnique({ where: { id } });
    if (!session || session.userId !== user.id) {
      throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الجلسة غير موجودة", 404);
    }
    const isCurrent = session.tokenHash === (await currentSessionTokenHash());
    if (isCurrent) {
      // Own current session — proper cookie clearing, same contract as logout.
      await destroySession();
    } else {
      await db.session.deleteMany({ where: { id, userId: user.id } });
    }
    await audit({
      actorRef: user.email,
      action: AUDIT_ACTIONS.AUTH_SESSION_REVOKE,
      resourceRef: session.id,
      metadata: { current: isCurrent },
    });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
