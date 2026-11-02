import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { createSession, verifyPassword, hashPassword } from "@/lib/server/auth";
import { API_ERROR_CODES } from "@/lib/types";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";

const schema = z.object({ email: z.string().email().max(200), password: z.string().min(1).max(200) });

// Precomputed hash — equalizes the scrypt CPU cost of a failed login so
// response timing can't distinguish "unknown email" (which previously skipped
// the ~50-100ms scrypt verify) from "wrong password", closing the user-
// enumeration side-channel.
const DUMMY_HASH = hashPassword("wasil-timing-equalizer");

export async function POST(req: NextRequest) {
  try {
    const rl = rateLimit(`login:${clientIp(req)}`, 10, 5 * 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — حاول بعد قليل", 429);

    const { email, password } = await parseBody(req, schema);
    const user = await db.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user) {
      verifyPassword(password, DUMMY_HASH);
      throw new HttpError(API_ERROR_CODES.UNAUTHORIZED, "بيانات الدخول غير صحيحة", 401);
    }
    if (!verifyPassword(password, user.passwordHash)) {
      throw new HttpError(API_ERROR_CODES.UNAUTHORIZED, "بيانات الدخول غير صحيحة", 401);
    }
    const token = await createSession(user.id);
    return jsonOk({ user: { id: user.id, email: user.email, name: user.name, locale: user.locale }, token });
  } catch (e) {
    return handleApiError(e);
  }
}
