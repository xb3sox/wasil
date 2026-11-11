import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashToken, baseUrl } from "@/lib/server/auth";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";

const VERIFY_REDIRECT_OK = "/login?verified=1";
const VERIFY_REDIRECT_FAIL = "/login?verified=0";

/**
 * Email verification link target (GET from the emailed button). Marks the
 * token used, stamps the user as verified, then redirects back to the app
 * which toasts the outcome. Idempotent: re-clicking an old link redirects to
 * the fail toast without erroring.
 *
 * SEC-2 (audit): this runs on a cold, unauthenticated GET from an emailed
 * link — a DB hiccup / config failure used to surface as an HTML 500. The
 * whole body is wrapped so ANY exception degrades to the standard
 * not-verified redirect (identical UX, no stack leak). Also IP rate-limited
 * (10/min) so the tokenHash lookup can't be hammered for enumeration.
 */
export async function GET(req: NextRequest) {
  try {
    const rl = rateLimit(`verify:${clientIp(req)}`, 10, 60_000);
    if (!rl.ok) {
      const denied = await baseUrl();
      return Response.redirect(`${denied}${VERIFY_REDIRECT_FAIL}`, 302);
    }
    const token = req.nextUrl.searchParams.get("token") ?? "";
    let ok = false;
    if (token.length >= 10) {
      const record = await db.emailToken.findUnique({ where: { tokenHash: hashToken(token) } });
      if (record && record.type === "VERIFY" && !record.usedAt && record.expiresAt.getTime() > Date.now()) {
        // Audit r2 (DB-5): conditional consumption — concurrent double-clicks
        // of the same link race the read; only one wins the updateMany.
        await db.$transaction(async (tx) => {
          const consumed = await tx.emailToken.updateMany({
            where: { id: record.id, usedAt: null },
            data: { usedAt: new Date() },
          });
          if (consumed.count === 0) return;
          await tx.user.update({ where: { id: record.userId }, data: { emailVerified: new Date() } });
          ok = true;
        });
      }
    }
    const base = await baseUrl();
    return Response.redirect(`${base}${ok ? VERIFY_REDIRECT_OK : VERIFY_REDIRECT_FAIL}`, 302);
  } catch {
    // baseUrl() itself can be the thrower (bad APP_URL/config) — degrade to the
    // request origin so the emailed link still lands on a sane redirect.
    return Response.redirect(new URL(VERIFY_REDIRECT_FAIL, req.url).toString(), 302);
  }
}
