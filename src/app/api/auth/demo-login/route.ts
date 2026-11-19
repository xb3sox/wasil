import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { db } from "@/lib/db";
import { createSession, setActiveOrg } from "@/lib/server/auth";
import { ensureDemoData, DEMO_EMAIL } from "@/lib/server/demo";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { DEMO_MODE, IS_PROD } from "@/lib/server/config";
import { API_ERROR_CODES } from "@/lib/types";

/** Known-credential demo accounts, one per permission tier. */
const DEMO_ACCOUNT_BY_ROLE: Record<string, string> = {
  OWNER: DEMO_EMAIL,
  PLATFORM: "platform@wasil.ai",
  // F-11: workspace-admin@wasil.ai (renamed from admin@wasil.ai — the old
  // mailbox suggested Wasil platform staff; this persona is a WORKSPACE admin).
  ADMIN: "workspace-admin@wasil.ai",
  AGENT_MANAGER: "manager@wasil.ai",
  SUPPORT_AGENT: "noura@wasil.ai",
  VIEWER: "viewer@wasil.ai",
};

/** One-click demo login — provisions the demo workspace idempotently.
 *  Optional body { role } selects the persona; defaults to the owner. */
export async function POST(req: Request) {
  try {
    // Demo endpoints are a sandbox/demo affordance, not a production surface —
    // they mint a known-credential session (demo1234) and seed fake data.
    // F-03 (audit): DEMO_MODE alone is not enough — an operator who sets
    // DEMO_MODE=true in production would expose a one-click PLATFORM-ADMIN
    // session. Production is therefore a HARD block, regardless of env opt-in.
    if (IS_PROD || !DEMO_MODE) {
      throw new HttpError(API_ERROR_CODES.NOT_FOUND, "غير موجود", 404);
    }
    const rl = rateLimit(`demo:${clientIp(req as Request)}`, 12, 10 * 60_000);
    if (!rl.ok) {
      throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر قليلًا ثم أعد المحاولة", 429);
    }

    await ensureDemoData();
    let role = "OWNER";
    try {
      const body = await req.json() as { role?: string } | null;
      if (body?.role) role = String(body.role);
    } catch {
      /* no/invalid body — owner default */
    }
    const email = DEMO_ACCOUNT_BY_ROLE[role];
    if (!email) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "دور تجريبي غير معروف", 400);
    }
    const user = await db.user.findUnique({ where: { email } });
    if (!user) throw new HttpError(API_ERROR_CODES.INTERNAL, "تعذر تجهيز بيئة العرض التجريبي — أعد المحاولة", 500);

    const membership = await db.membership.findFirst({ where: { userId: user.id } });
    // D30 (ISSUE-115): the session lives in the httpOnly cookie ONLY — the
    // raw token is never echoed in the body (XSS-readable credential).
    await createSession(user.id, req.headers.get("user-agent"));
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
    });
  } catch (e) {
    return handleApiError(e);
  }
}
