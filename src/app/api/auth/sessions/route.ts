import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireUser } from "@/lib/server/guard";
import { currentSessionTokenHash } from "@/lib/server/auth";
import { rateLimitAsync } from "@/lib/server/ratelimit-async";
import { API_ERROR_CODES } from "@/lib/types";

/**
 * Parses a stored (already truncated) User-Agent into a short "Browser · OS"
 * hint ("Chrome · Windows", "Safari · iPhone"). Order matters: Edge/Opera/
 * Chrome UAs all CONTAIN "Safari", so specific engines must be tested before
 * the generic WebKit check. No recognizable pair → raw-truncated UA fallback
 * (the client renders its "unknown device" copy for an empty string).
 * Zero dependencies — regex probes only (ISSUE-046).
 */
function deviceHint(ua: string | null | undefined): string {
  if (!ua) return "";
  const browser = (() => {
    if (/Edg\//i.test(ua)) return "Edge";
    if (/OPR\/|Opera/i.test(ua)) return "Opera";
    if (/Firefox\//i.test(ua)) return "Firefox";
    if (/Chrome\//i.test(ua)) return "Chrome";
    if (/Safari\//i.test(ua)) return "Safari";
    return null;
  })();
  const os = (() => {
    if (/iPhone/i.test(ua)) return "iPhone";
    if (/iPad/i.test(ua)) return "iPad";
    if (/Android/i.test(ua)) return "Android";
    if (/Windows/i.test(ua)) return "Windows";
    if (/Mac OS X|Macintosh/i.test(ua)) return "Mac";
    if (/Linux/i.test(ua)) return "Linux";
    return null;
  })();
  if (!browser && !os) {
    const trimmed = ua.trim();
    return trimmed.length > 48 ? `${trimmed.slice(0, 48)}…` : trimmed;
  }
  return [browser, os].filter(Boolean).join(" · ");
}

/**
 * GET /api/auth/sessions — the signed-in devices list (user-scoped, no org).
 * Responses carry ONLY { id, createdAt, expiresAt, current, device } — the
 * tokenHash (hash-at-rest policy, auth.ts:87) and raw tokens never leave the
 * server. Expired rows for this user are swept lazily here, mirroring the
 * per-login sweep in createSession.
 */
export async function GET(_req: NextRequest) {
  try {
    const user = await requireUser();
    const rl = await rateLimitAsync(`sesslist:${user.id}`, 30, 60_000);
    if (!rl.ok) {
      throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من المحاولات — انتظر قليلًا ثم أعد المحاولة", 429);
    }
    // Per-user lazy sweep — same posture as the per-login sweep in auth.ts.
    await db.session.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date() } } });
    const rows = await db.session.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    });
    const currentHash = await currentSessionTokenHash();
    return jsonOk({
      sessions: rows.map((s) => ({
        id: s.id,
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
        current: s.tokenHash === currentHash,
        device: deviceHint(s.userAgent),
      })),
    });
  } catch (e) {
    return handleApiError(e);
  }
}
