import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { db } from "@/lib/db";
import { createSession, setActiveOrg } from "@/lib/server/auth";
import { ensureDemoData, DEMO_EMAIL } from "@/lib/server/demo";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { DEMO_MODE } from "@/lib/server/config";
import { API_ERROR_CODES } from "@/lib/types";

/** One-click demo login — provisions the demo workspace idempotently. */
export async function POST(req: Request) {
  try {
    // Demo endpoints are a sandbox/demo affordance, not a production surface —
    // they mint a known-credential session (demo1234) and seed fake data.
    // Gated by DEMO_MODE (config: DEMO_MODE env, defaulting ON in dev, OFF in
    // production unless explicitly opted in).
    if (!DEMO_MODE) {
      throw new HttpError(API_ERROR_CODES.NOT_FOUND, "غير موجود", 404);
    }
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
      token,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
