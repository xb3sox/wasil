import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireUser } from "@/lib/server/guard";
import { generateTotpSecret, verifyTotp, otpauthUri } from "@/lib/server/totp";
import { encryptField, decryptField } from "@/lib/server/crypto";
import { invalidateOtherSessions, currentSessionTokenHash, verifyPassword } from "@/lib/server/auth";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { rateLimitAsync } from "@/lib/server/ratelimit-async";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  action: z.enum(["setup", "enable", "disable"]),
  secret: z.string().min(16).max(64).optional(),
  code: z.string().max(10).optional(),
  // Audit r2 (FN-3): enable re-auths with the current password — a hijacked
  // session must not be able to bolt an attacker-owned TOTP secret onto the
  // account (which would lock the real owner out at next login).
  currentPassword: z.string().min(1).max(200).optional(),
});

/**
 * TOTP two-factor auth lifecycle:
 * - setup  → mints a fresh secret + otpauth URI (NOT yet stored; nothing changes)
 * - enable → verifies one code against the presented secret, then stores it
 * - disable→ verifies one code against the stored secret, then removes it
 * Codes are verified with ±1 step drift tolerance (standard TOTP behavior).
 *
 * The secret is encrypted at rest (encryptField, "enc1:") and decrypted on
 * read (decryptField — legacy plaintext rows pass through unchanged).
 * Both state-changing actions invalidate every OTHER session: a stolen
 * session on another device must not survive a 2FA boundary change.
 */
export async function POST(req: NextRequest) {
  try {
    const authUser = await requireUser();
    const rl = await rateLimitAsync(`2fa:${authUser.id}`, 15, 10 * 60_000);
    if (!rl.ok) {
      throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر قليلًا ثم أعد المحاولة", 429);
    }
    const { action, secret, code, currentPassword } = await parseBody(req, schema);

    const user = await db.user.findUnique({ where: { id: authUser.id } });
    if (!user) throw new HttpError(API_ERROR_CODES.UNAUTHORIZED, "Authentication required", 401);

    if (action === "setup") {
      if (user.totpSecret) throw new HttpError(API_ERROR_CODES.CONFLICT, "التحقق الثنائي مُفعّل مسبقًا", 409);
      const fresh = generateTotpSecret();
      return jsonOk({ secret: fresh, uri: otpauthUri(fresh, user.email) });
    }

    if (action === "enable") {
      if (user.totpSecret) throw new HttpError(API_ERROR_CODES.CONFLICT, "التحقق الثنائي مُفعّل مسبقًا", 409);
      if (!secret || !code) throw new HttpError(API_ERROR_CODES.VALIDATION, "أكمل بيانات الإعداد أولًا", 400);
      // GATE-2 (audit r2): the TOTP proof comes FIRST — password verification
      // must not become a 15/10min-bucket password oracle for a hijacked
      // session that can never present a valid code. Same 401 contract.
      if (!verifyTotp(secret, code)) {
        throw new HttpError(API_ERROR_CODES.VALIDATION, "الرمز غير صحيح — تأكد من تطابق الوقت وجرّب الرمز التالي", 400);
      }
      // Audit r2 (FN-3): password re-auth (same 401 contract as /api/auth/password).
      if (!currentPassword || !(await verifyPassword(currentPassword, user.passwordHash))) {
        throw new HttpError(API_ERROR_CODES.UNAUTHORIZED, "كلمة المرور الحالية غير صحيحة", 401);
      }
      await db.user.update({ where: { id: user.id }, data: { totpSecret: encryptField(secret) } });
      await invalidateOtherSessions(user.id, await currentSessionTokenHash());
      await audit({ actorRef: user.email, action: AUDIT_ACTIONS.AUTH_2FA_TOGGLE, resourceRef: user.id, metadata: { enabled: true } }); // OBS-2
      return jsonOk({ ok: true, twoFactorEnabled: true });
    }

    // disable
    if (!user.totpSecret) return jsonOk({ ok: true, twoFactorEnabled: false });
    if (!code || !verifyTotp(decryptField(user.totpSecret), code)) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "الرمز غير صحيح — جرّب الرمز الحالي", 400);
    }
    await db.user.update({ where: { id: user.id }, data: { totpSecret: null } });
    await invalidateOtherSessions(user.id, await currentSessionTokenHash());
    await audit({ actorRef: user.email, action: AUDIT_ACTIONS.AUTH_2FA_TOGGLE, resourceRef: user.id, metadata: { enabled: false } }); // OBS-2
    return jsonOk({ ok: true, twoFactorEnabled: false });
  } catch (e) {
    return handleApiError(e);
  }
}
