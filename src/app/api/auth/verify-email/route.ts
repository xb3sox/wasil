import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashToken, baseUrl } from "@/lib/server/auth";

const VERIFY_REDIRECT_OK = "/login?verified=1";
const VERIFY_REDIRECT_FAIL = "/login?verified=0";

/**
 * Email verification link target (GET from the emailed button). Marks the
 * token used, stamps the user as verified, then redirects back to the app
 * which toasts the outcome. Idempotent: re-clicking an old link redirects to
 * the fail toast without erroring.
 */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  let ok = false;
  if (token.length >= 10) {
    const record = await db.emailToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (record && record.type === "VERIFY" && !record.usedAt && record.expiresAt.getTime() > Date.now()) {
      await db.$transaction([
        db.user.update({ where: { id: record.userId }, data: { emailVerified: new Date() } }),
        db.emailToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      ]);
      ok = true;
    }
  }
  const base = await baseUrl();
  return Response.redirect(`${base}${ok ? VERIFY_REDIRECT_OK : VERIFY_REDIRECT_FAIL}`, 302);
}
