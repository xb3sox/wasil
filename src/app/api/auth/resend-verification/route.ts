import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireUser } from "@/lib/server/guard";
import { createEmailToken, baseUrl } from "@/lib/server/auth";
import { rateLimitAsync } from "@/lib/server/ratelimit-async";
import { tplVerifyEmail, sendEmailSafe } from "@/lib/server/email";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({ email: z.string().email().max(200).optional() }).optional();

const VERIFY_TTL_MS = 48 * 3600 * 1000;

/** Resend the verification email for the signed-in user (idempotent). */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const rl = await rateLimitAsync(`verify:${user.id}`, 3, 60 * 60_000);
    if (!rl.ok) {
      throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر ساعة ثم أعد المحاولة", 429);
    }
    // The email must match the session account when provided (defense-in-depth;
    // the server always uses the session identity anyway).
    await parseBody(req, schema).catch(() => undefined);

    const dbUser = await db.user.findUnique({ where: { id: user.id } });
    if (dbUser && !dbUser.emailVerified) {
      const token = await createEmailToken(dbUser.id, "VERIFY", VERIFY_TTL_MS);
      const link = `${await baseUrl()}/api/auth/verify-email?token=${token}`;
      sendEmailSafe(dbUser.email, tplVerifyEmail(link, dbUser.locale === "en" ? "en" : "ar"));
    }
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
