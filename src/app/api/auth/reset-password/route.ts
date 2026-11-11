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
 *
 * Audit r2 (FN-1): the reset also clears the TOTP secret. The emailed link
 * (proof of mailbox ownership) is the account's recovery trust root — without
 * this, a user who lost their authenticator device could NEVER sign back in
 * (login demands a code, enable 409s while 2FA is on, disable needs a code).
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

    // Audit r2 (DB-5): the token consumption is conditional on usedAt:null so
    // two concurrent submits with the same link cannot both pass the read
    // check and double-spend the token (last-writer-wins password rotate).
    await db.$transaction(async (tx) => {
      const consumed = await tx.emailToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (consumed.count === 0) {
        throw new HttpError(API_ERROR_CODES.VALIDATION, "رابط إعادة التعيين غير صالح أو منتهي الصلاحية — اطلب رابطًا جديدًا", 400);
      }
      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash: await hashPassword(password), totpSecret: null }, // FN-1: lost-device recovery
      });
    });
    await db.session.deleteMany({ where: { userId: record.userId } });

    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
