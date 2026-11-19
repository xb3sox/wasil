import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { createSession, verifyPassword, hashPassword } from "@/lib/server/auth";
import { verifyTotp } from "@/lib/server/totp";
import { decryptField } from "@/lib/server/crypto";
import { API_ERROR_CODES } from "@/lib/types";
import { rateLimitAsync } from "@/lib/server/ratelimit-async";
import { clientIp } from "@/lib/server/ratelimit";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";

const schema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(200),
  code: z.string().max(10).optional(), // TOTP when 2FA is enabled
});

// Precomputed hash — equalizes the scrypt CPU cost of a failed login so
// response timing can't distinguish "unknown email" (which previously skipped
// the ~50-100ms scrypt verify) from "wrong password", closing the user-
// enumeration side-channel. Hashing is now async (promisified scrypt), so the
// dummy hash is computed lazily once and memoized as a promise.
let dummyHashPromise: Promise<string> | null = null;
function dummyHash(): Promise<string> {
  dummyHashPromise ??= hashPassword("wasil-timing-equalizer");
  return dummyHashPromise;
}

export async function POST(req: NextRequest) {
  try {
    // Per-IP bucket — bounds brute force from one machine.
    const ipRl = await rateLimitAsync(`login:${clientIp(req)}`, 10, 5 * 60_000);
    if (!ipRl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — حاول بعد قليل", 429);

    const { email, password, code } = await parseBody(req, schema);
    // Per-email bucket — header rotation (XFF spoofing, proxies) defeats any
    // IP key, so one account must also be protected in its own right
    // (10 attempts / 5 min / email). Generic 429 copy — never leak whether
    // the account exists.
    const emailRl = await rateLimitAsync(`login:email:${email.toLowerCase()}`, 10, 5 * 60_000);
    if (!emailRl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — حاول بعد قليل", 429);

    const user = await db.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user) {
      await verifyPassword(password, await dummyHash());
      await audit({ actorRef: email.toLowerCase(), action: AUDIT_ACTIONS.AUTH_LOGIN_FAILED, metadata: { reason: "unknown_email" } }); // OBS-2
      throw new HttpError(API_ERROR_CODES.UNAUTHORIZED, "بيانات الدخول غير صحيحة", 401);
    }
    if (!(await verifyPassword(password, user.passwordHash))) {
      await audit({ actorRef: user.email, action: AUDIT_ACTIONS.AUTH_LOGIN_FAILED, resourceRef: user.id, metadata: { reason: "bad_password" } }); // OBS-2
      throw new HttpError(API_ERROR_CODES.UNAUTHORIZED, "بيانات الدخول غير صحيحة", 401);
    }
    // Two-factor challenge: correct password alone is NOT a session when TOTP
    // is enabled. A missing code yields a distinct 401 code so the client can
    // render the code field; a wrong code is a generic credential failure.
    // totpSecret is encrypted at rest ("enc1:" prefix) — legacy plaintext
    // rows pass through decryptField unchanged.
    if (user.totpSecret) {
      if (!code) throw new HttpError(API_ERROR_CODES.TWO_FA_REQUIRED, "أدخل رمز التحقق الثنائي", 401);
      if (!verifyTotp(decryptField(user.totpSecret), code)) {
        await audit({ actorRef: user.email, action: AUDIT_ACTIONS.AUTH_LOGIN_FAILED, resourceRef: user.id, metadata: { reason: "bad_2fa" } }); // OBS-2
        throw new HttpError(API_ERROR_CODES.UNAUTHORIZED, "رمز التحقق غير صحيح", 401);
      }
    }
    // D30 (ISSUE-115): the session lives in the httpOnly cookie ONLY — the
    // raw token is never echoed in the body (XSS-readable credential).
    await createSession(user.id, req.headers.get("user-agent"));
    await audit({ actorRef: user.email, action: AUDIT_ACTIONS.AUTH_LOGIN, resourceRef: user.id }); // OBS-2
    return jsonOk({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        locale: user.locale,
        emailVerified: !!user.emailVerified,
        twoFactorEnabled: !!user.totpSecret,
        isPlatformAdmin: user.isPlatformAdmin,
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
