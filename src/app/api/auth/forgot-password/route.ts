import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { createEmailToken, baseUrl } from "@/lib/server/auth";
import { rateLimitAsync } from "@/lib/server/ratelimit-async";
import { clientIp } from "@/lib/server/ratelimit";
import { tplResetPassword, sendEmailSafe } from "@/lib/server/email";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({ email: z.string().email().max(200) });

const RESET_TTL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Password reset request. Enumeration-safe: the response is IDENTICAL whether
 * or not the address exists (unknown emails are silently dropped) — the
 * endpoint cannot be used to probe the user base.
 */
export async function POST(req: NextRequest) {
  try {
    const rl = await rateLimitAsync(`forgot:${clientIp(req)}`, 5, 15 * 60_000);
    if (!rl.ok) {
      throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر قليلًا ثم أعد المحاولة", 429);
    }
    const { email } = await parseBody(req, schema);

    // Audit r2 (SEC-4): per-email bucket — header rotation (XFF spoofing,
    // proxies) defeats the IP key, so a botnet could otherwise mail-bomb a
    // known victim address. Mirrors the login route's per-email bucket.
    const rlEmail = await rateLimitAsync(`forgot:email:${email.toLowerCase()}`, 3, 60 * 60_000);
    if (!rlEmail.ok) {
      throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر قليلًا ثم أعد المحاولة", 429);
    }

    const user = await db.user.findUnique({ where: { email: email.toLowerCase() } });
    if (user) {
      const token = await createEmailToken(user.id, "RESET", RESET_TTL_MS);
      const link = `${await baseUrl()}/login?reset=${token}`;
      sendEmailSafe(user.email, tplResetPassword(link, user.locale === "en" ? "en" : "ar"));
    }
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
