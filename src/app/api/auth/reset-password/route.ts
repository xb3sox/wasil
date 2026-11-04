import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { hashPassword, hashToken } from "@/lib/server/auth";
import { rateLimitAsync } from "@/lib/server/ratelimit-async";
import { clientIp } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";

const schema = z.object({
  token: z.string().min(10).max(200),
  password: z.string().min(8).max(200),
});

/**
 * Password reset completion: consumes the single-use emailed token, rotates
 * the password and REVOKES EVERY SESSION of the user (a stolen session cannot
 * survive a password takeover).
 */
export async function POST(req: NextRequest) {
  try {
    const rl = await rateLimitAsync(`reset:${clientIp(req)}`, 10, 60 * 60_000);
    if (!rl.ok) {
      throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر قليلًا ثم أعد المحاولة", 429);
    }
    const { token, password } = await parseBody(req, schema);

    const record = await db.emailToken.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    const valid = record && record.type === "RESET" && !record.usedAt && record.expiresAt.getTime() > Date.now();
    if (!valid) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "رابط إعادة التعيين غير صالح أو منتهي الصلاحية — اطلب رابطًا جديدًا", 400);
    }

    await db.$transaction([
      db.user.update({ where: { id: record.userId }, data: { passwordHash: await hashPassword(password) } }),
      db.emailToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    ]);
    await db.session.deleteMany({ where: { userId: record.userId } });

    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
