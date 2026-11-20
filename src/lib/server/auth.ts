import "server-only";
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies, headers } from "next/headers";
import { db } from "@/lib/db";
import { APP_URL, TRUST_PROXY } from "./config";
import type { AuthUser } from "@/lib/types";

export const SESSION_COOKIE = "wasil_session";
export const ACTIVE_ORG_COOKIE = "wasil_org";
const SESSION_DAYS = 30;
const SESSION_MS = SESSION_DAYS * 24 * 3600 * 1000;
// F-04 (audit, scoped): sessions previously slid forever — every halfway
// refresh added a fresh 30-day window, so a stolen token was renewable
// indefinitely. This ABSOLUTE lifetime cap (measured from createdAt, immune
// to sliding) bounds any session — and any stolen token — to 90 days.
const SESSION_ABSOLUTE_MS = 3 * SESSION_MS;

// Promisified scrypt — the sync variant (~50-100ms of CPU) blocked the event
// loop on every login/register/password-check, stalling ALL concurrent
// requests on the node. The async form yields the thread while the KDF runs.
const scrypt = promisify(scryptCb) as (
  password: string,
  salt: string,
  keylen: number,
) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const hash = (await scrypt(password, salt, 64)).toString("hex");
  return `${salt}:${hash}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const [salt, hash] = stored.split(":");
    if (!salt || !hash) return false;
    const candidate = await scrypt(password, salt, 64);
    const expected = Buffer.from(hash, "hex");
    return candidate.length === expected.length && timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

export function newToken(): string {
  return randomBytes(32).toString("hex");
}

/**
 * Single-use email action token (VERIFY | RESET). Same trust model as
 * sessions: only SHA-256(token) is persisted; the raw token exists solely in
 * the emailed link. Caller sends the email fire-and-forget.
 */
export async function createEmailToken(
  userId: string,
  type: "VERIFY" | "RESET",
  ttlMs: number,
): Promise<string> {
  const token = newToken();
  await db.emailToken.create({
    data: { userId, type, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + ttlMs) },
  });
  return token;
}

/** Absolute base URL for links (APP_URL, falling back to the request origin). */
export async function baseUrl(): Promise<string> {
  if (APP_URL) return APP_URL;
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    if (host) {
      const proto = (h.get("x-forwarded-proto") ?? "http").split(",")[0]?.trim() ?? "http";
      return `${proto}://${host}`;
    }
  } catch {
    /* outside request scope */
  }
  return "http://localhost:3000";
}

/**
 * Sessions store only SHA-256(token) — a leaked DB file/backups yield useless
 * hashes, while the raw token lives solely in the httpOnly cookie.
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const hash = createHash("sha1").update(input + Date.now()).digest("hex").slice(0, 6);
  return `${base || "org"}-${hash}`;
}

/**
 * Dual-mode cookie flags, derived from the serving protocol:
 * - HTTPS (embedded preview iframes): SameSite=None + Secure — modern browsers
 *   drop Lax cookies inside cross-site third-party iframe contexts.
 * - Plain HTTP (local dev / HTTP deployments): SameSite=Lax + no Secure —
 *   browsers silently reject Secure/None cookies over HTTP, which broke login.
 * x-forwarded-proto is honored only under TRUST_PROXY (F-05 trust model — same
 * gate as clientIp() in ratelimit.ts; default true behind our gateway, so an
 * untrusted direct-exposure deployment can't be coaxed into Secure cookies).
 */
async function cookieFlags(): Promise<{ sameSite: "none" | "lax"; secure: boolean }> {
  if (TRUST_PROXY) {
    try {
      const h = await headers();
      const proto = (h.get("x-forwarded-proto") ?? "http").split(",")[0]?.trim() ?? "http";
      if (proto === "https") return { sameSite: "none", secure: true };
    } catch {
      /* headers() unavailable outside request scope — fall through to HTTP-safe flags */
    }
  }
  return { sameSite: "lax", secure: false };
}

export async function createSession(userId: string, userAgent?: string | null): Promise<string> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
  // Opportunistic sweep: expired sessions are only deleted lazily on access,
  // so abandoned sessions would otherwise grow the table unbounded.
  await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => {});
  // User-Agent hint for the "signed-in devices" list (ISSUE-046) — truncated
  // hard at 200 chars so a hostile UA can never bloat the row.
  await db.session.create({
    data: { tokenHash: hashToken(token), userId, expiresAt, userAgent: userAgent?.slice(0, 200) ?? null },
  });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    ...(await cookieFlags()),
    expires: expiresAt,
    path: "/",
  });
  return token;
}

/**
 * Session resolution — httpOnly cookie ONLY (ISSUE-013, D30: the
 * `Authorization: Bearer` fallback was REMOVED). It turned every guarded
 * route into a bearer-token sink and, paired with the client-side
 * localStorage copy, gave XSS a long-lived exfiltratable credential; the
 * httpOnly cookie is unreadable to script. The embedded-preview iframe case
 * is covered by the same-origin gateway (one origin serves the app and the
 * iframe shell, relative-path fetches only — eslint-gated), so cookies are
 * first-party there. See docs/decisions/DECISIONS.md D30 and
 * docs/SECURITY_THREAT_MODEL.md §4.
 *
 * `fromCookie` remains in the return shape so the sliding refresh knows a
 * cookie re-write is meaningful (it always is now, but the flag keeps the
 * refresh logic honest if a non-cookie transport is ever reintroduced via a
 * new ADR).
 */
async function readSessionToken(): Promise<{ token: string; fromCookie: boolean } | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  return token ? { token, fromCookie: true } : null;
}

export async function getSessionToken(): Promise<string | null> {
  return (await readSessionToken())?.token ?? null;
}

/** SHA-256 of the CURRENT request's session token (null if unauthenticated).
 *  Lets sensitive routes keep the caller's own session alive while revoking
 *  every other one (invalidateOtherSessions). */
export async function currentSessionTokenHash(): Promise<string | null> {
  const token = await getSessionToken();
  return token ? hashToken(token) : null;
}

export async function destroySession() {
  const token = await getSessionToken();
  if (token) {
    await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(ACTIVE_ORG_COOKIE);
}

/**
 * Sensitive-event revocation: after a password change / 2FA toggle, every
 * OTHER session of the user dies immediately (stolen sessions elsewhere do
 * not survive), while the current device stays signed in when its token hash
 * is supplied.
 */
export async function invalidateOtherSessions(userId: string, keepSessionHash?: string | null): Promise<number> {
  const result = await db.session.deleteMany({
    where: { userId, ...(keepSessionHash ? { tokenHash: { not: keepSessionHash } } : {}) },
  });
  return result.count;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const sessionInfo = await readSessionToken();
  if (!sessionInfo) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(sessionInfo.token) },
    include: { user: true },
  });
  if (!session || session.expiresAt < new Date()) {
    if (session) await db.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  // Absolute lifetime cap (F-04): createdAt-based, sliding cannot extend it.
  // Expired-above-cap sessions are deleted so the lazy sweep stays accurate.
  if (Date.now() - session.createdAt.getTime() > SESSION_ABSOLUTE_MS) {
    await db.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  // Sliding refresh: a session past the HALF-WAY mark of its lifetime is
  // extended by a full SESSION_DAYS window (bounded growth, one cheap indexed
  // update at most every ~15 days per session — active users never see their
  // session expire mid-work; abandoned ones still age out on schedule).
  const remaining = session.expiresAt.getTime() - Date.now();
  if (remaining < SESSION_MS / 2) {
    const newExpiresAt = new Date(Date.now() + SESSION_MS);
    await db.session
      .update({ where: { id: session.id }, data: { expiresAt: newExpiresAt } })
      .catch(() => {}); // row deleted concurrently — auth decision already made
    // Keep the browser cookie's expiry in sync — otherwise the cookie would
    // still die at the ORIGINAL 30-day mark and silently undo the slide.
    // Best-effort: cookies() throws during server-component render (caught).
    if (sessionInfo.fromCookie) {
      try {
        const jar = await cookies();
        jar.set(SESSION_COOKIE, sessionInfo.token, {
          httpOnly: true,
          ...(await cookieFlags()),
          expires: newExpiresAt,
          path: "/",
        });
      } catch {
        /* non-request/render scope — DB sliding is still in effect */
      }
    }
  }
  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    locale: session.user.locale,
    emailVerified: !!session.user.emailVerified,
    twoFactorEnabled: !!session.user.totpSecret,
    isPlatformAdmin: session.user.isPlatformAdmin,
  };
}

export async function getActiveOrgId(userId: string): Promise<string | null> {
  // 1) Explicit request header (set by the API client; membership-validated
  //    below, so a spoofed value can only select orgs the user belongs to).
  try {
    const h = await headers();
    const headerOrg = h.get("x-active-org");
    if (headerOrg) {
      const m = await db.membership.findUnique({
        where: { userId_orgId: { userId, orgId: headerOrg } },
      });
      if (m) return headerOrg;
    }
  } catch {
    /* headers() unavailable — ignore */
  }
  // 2) Cookie (standard same-site context).
  const jar = await cookies();
  const cookieOrg = jar.get(ACTIVE_ORG_COOKIE)?.value;
  if (cookieOrg) {
    const m = await db.membership.findUnique({
      where: { userId_orgId: { userId, orgId: cookieOrg } },
    });
    if (m) return cookieOrg;
  }
  // 3) Fall back to the user's first membership.
  const first = await db.membership.findFirst({ where: { userId }, orderBy: { createdAt: "asc" } });
  return first?.orgId ?? null;
}

export async function setActiveOrg(orgId: string) {
  const jar = await cookies();
  jar.set(ACTIVE_ORG_COOKIE, orgId, {
    httpOnly: true,
    ...(await cookieFlags()),
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });
}
