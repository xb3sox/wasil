import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireUser } from "@/lib/server/guard";
import { hashPassword, verifyPassword, invalidateOtherSessions, currentSessionTokenHash } from "@/lib/server/auth";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { rateLimitAsync } from "@/lib/server/ratelimit-async";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(8).max(200),
});

/**
 * Password change (signed-in). Verifies the current password, then revokes
 * every OTHER session — the current device stays signed in, any stolen
 * session elsewhere dies immediately.
 */
export async function POST(req: NextRequest) {
  try {
    const authUser = await requireUser();
    const rl = await rateLimitAsync(`pwchange:${authUser.id}`, 5, 15 * 60_000);
    if (!rl.ok) {
      throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر قليلًا ثم أعد المحاولة", 429);
    }
    const { currentPassword, newPassword } = await parseBody(req, schema);

    const user = await db.user.findUnique({ where: { id: authUser.id } });
    if (!user) throw new HttpError(API_ERROR_CODES.UNAUTHORIZED, "Authentication required", 401);
    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
      throw new HttpError(API_ERROR_CODES.UNAUTHORIZED, "كلمة المرور الحالية غير صحيحة", 401);
    }

    await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword) } });

    // Sensitive-event revocation: every OTHER session dies; the current
    // device (identified by its token hash) stays signed in.
    await invalidateOtherSessions(user.id, await currentSessionTokenHash());
    // OBS-2: password changes are compliance-logged (account-level → no orgId).
    await audit({ actorRef: user.email, action: AUDIT_ACTIONS.AUTH_PASSWORD_CHANGE, resourceRef: user.id });

    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
