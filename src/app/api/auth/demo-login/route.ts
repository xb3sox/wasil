import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { db } from "@/lib/db";
import { createSession, setActiveOrg } from "@/lib/server/auth";
import { ensureDemoData, DEMO_EMAIL } from "@/lib/server/demo";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";

/** One-click demo login — provisions the demo workspace idempotently. */
export async function POST(req: Request) {
  try {
    const rl = rateLimit(`demo:${clientIp(req as Request)}`, 12, 10 * 60_000);
    if (!rl.ok) {
      throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر قليلًا ثم أعد المحاولة", 429);
    }

    await ensureDemoData();
    const user = await db.user.findUnique({ where: { email: DEMO_EMAIL } });
    if (!user) throw new HttpError(API_ERROR_CODES.INTERNAL, "تعذر تجهيز بيئة العرض التجريبي — أعد المحاولة", 500);

    const membership = await db.membership.findFirst({ where: { userId: user.id } });
    const token = await createSession(user.id);
    if (membership) await setActiveOrg(membership.orgId);
    return jsonOk({ user: { id: user.id, email: user.email, name: user.name, locale: user.locale }, token });
  } catch (e) {
    return handleApiError(e);
  }
}
