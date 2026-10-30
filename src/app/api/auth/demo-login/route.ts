import { handleApiError, jsonOk } from "@/lib/server/http";
import { db } from "@/lib/db";
import { createSession, setActiveOrg } from "@/lib/server/auth";
import { ensureDemoData, DEMO_EMAIL } from "@/lib/server/demo";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";

/** One-click demo login — provisions the demo workspace idempotently. */
export async function POST(req: Request) {
  try {
    const rl = rateLimit(`demo:${clientIp(req as Request)}`, 6, 10 * 60_000);
    if (!rl.ok) return jsonOk({ error: "RATE_LIMIT" }, { status: 429 });

    await ensureDemoData();
    const user = await db.user.findUnique({ where: { email: DEMO_EMAIL } });
    if (!user) return jsonOk({ error: "INTERNAL" }, { status: 500 });

    const membership = await db.membership.findFirst({ where: { userId: user.id } });
    await createSession(user.id);
    if (membership) await setActiveOrg(membership.orgId);
    return jsonOk({ user: { id: user.id, email: user.email, name: user.name, locale: user.locale } });
  } catch (e) {
    return handleApiError(e);
  }
}
