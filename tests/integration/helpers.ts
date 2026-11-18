import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { SESSION_COOKIE, hashToken, newToken } from "@/lib/server/auth";
import { genPublicId } from "@/lib/server/agent-utils";
import { withRequestScope } from "../setup/next-context";

/**
 * ISSUE-031 integration helpers — seed the throwaway SQLite DB directly and
 * invoke route handlers as plain functions (no HTTP server, no dev :3000).
 *
 * Every handler call runs inside `withRequestScope`, which feeds the mocked
 * next/headers (see tests/setup/next-context.ts) — cookie session resolution
 * (the mocked cookie jar is seeded from the `cookie` request header) and the
 * active-org header both read the request scope, exactly like production.
 */

let seq = 0;

/** Collision-proof unique suffix (DB uniqueness + rate-limit bucket isolation). */
export function uniq(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${(seq++).toString(36)}_${randomBytes(3).toString("hex")}`;
}

/** Unique spoof-free client IP per call — isolates in-memory rate-limit buckets. */
export function uniqueIp(): string {
  return `10.${Math.floor(seq / 65025) % 256}.${Math.floor(seq / 255) % 256}.${(seq % 254) + 1}`;
}

export async function seedOrg(opts?: {
  plan?: string;
  trialEndsAt?: Date | null;
  suspendedAt?: Date | null;
  name?: string;
}) {
  return db.organization.create({
    data: {
      name: opts?.name ?? uniq("Org"),
      slug: uniq("org"),
      ...(opts?.plan ? { plan: opts.plan } : {}),
      ...(opts?.trialEndsAt !== undefined ? { trialEndsAt: opts.trialEndsAt } : {}),
      ...(opts?.suspendedAt ? { suspendedAt: opts.suspendedAt } : {}),
    },
  });
}

export async function seedUser(opts?: { isPlatformAdmin?: boolean }) {
  return db.user.create({
    data: {
      email: `${uniq("user")}@tests.local`,
      name: uniq("User"),
      // Never verified in tests — sessions are minted directly (below).
      passwordHash: "tests:never-verified",
      ...(opts?.isPlatformAdmin ? { isPlatformAdmin: true } : {}),
    },
  });
}

export async function seedMembership(userId: string, orgId: string, role: string) {
  return db.membership.create({ data: { userId, orgId, role } });
}

/** Mints a real session — raw token returned, only its SHA-256 stored (auth.ts:87).
 *  Passed to tests as the `wasil_session` cookie value (cookie-only auth, D30). */
export async function seedSessionFor(userId: string): Promise<string> {
  const token = newToken();
  await db.session.create({
    data: { tokenHash: hashToken(token), userId, expiresAt: new Date(Date.now() + 3_600_000) },
  });
  return token;
}

export async function seedAgent(
  orgId: string,
  overrides: {
    status?: string;
    publicId?: string;
    allowedOrigins?: string;
    name?: string;
    usageLimitMessages?: number | null;
  } = {},
) {
  return db.agent.create({
    data: {
      orgId,
      name: overrides.name ?? uniq("Agent"),
      publicId: overrides.publicId ?? genPublicId(),
      status: overrides.status ?? "ACTIVE",
      allowedOrigins: overrides.allowedOrigins ?? "[]",
      ...(overrides.usageLimitMessages !== undefined
        ? { usageLimitMessages: overrides.usageLimitMessages }
        : {}),
    },
  });
}

export async function seedConversation(
  orgId: string,
  agentId: string,
  sessionTokenHash: string,
  visitorId: string,
) {
  return db.conversation.create({
    data: {
      orgId,
      agentId,
      channel: "WIDGET",
      status: "AI_HANDLING",
      handlingMode: "AI",
      sessionTokenHash,
      visitorId,
    },
  });
}

/** Standard dashboard-actor headers: session cookie (cookie-only auth, D30)
 *  + server-resolved org + CSRF pass. */
export function authHeaders(token: string, orgId: string, ip: string, extra: Record<string, string> = {}) {
  return {
    cookie: `${SESSION_COOKIE}=${token}`,
    "x-active-org": orgId,
    "sec-fetch-site": "same-origin",
    "x-real-ip": ip,
    ...extra,
  };
}

export function buildRequest(
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string } = {},
): NextRequest {
  return new NextRequest(`http://localhost:3000${url}`, {
    method: init.method ?? "GET",
    headers: init.headers,
    ...(init.body !== undefined ? { body: init.body } : {}),
  });
}

type RouteHandler<P extends Record<string, string> = Record<string, string>> = (
  req: NextRequest,
  ctx: { params: Promise<P> },
) => Promise<Response>;

/**
 * Invokes a route handler inside a request scope. `scopeHeaders` feed the
 * mocked next/headers (CSRF proof, session bearer, active org); the Request
 * itself carries transport-level headers (content-type, signatures, IP).
 */
export function callRoute<P extends Record<string, string> = Record<string, string>>(
  handler: RouteHandler<P>,
  req: NextRequest,
  opts: { scopeHeaders?: Record<string, string>; params?: P } = {},
): Promise<Response> {
  return withRequestScope(opts.scopeHeaders ?? {}, () =>
    handler(req, { params: Promise.resolve(opts.params ?? ({} as P)) }),
  );
}

export async function jsonOf<T = Record<string, unknown>>(res: Response): Promise<T> {
  return (await res.json()) as T;
}
