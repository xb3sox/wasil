import "server-only";
import { db } from "@/lib/db";
import { getCurrentUser, getActiveOrgId } from "./auth";
import { HttpError, assertSameOrigin } from "./http";
import { API_ERROR_CODES, type Role } from "@/lib/types";

// Role hierarchy — higher number includes lower capabilities.
const ROLE_LEVEL: Record<string, number> = {
  VIEWER: 1,
  SUPPORT_AGENT: 2,
  AGENT_MANAGER: 3,
  ADMIN: 4,
  OWNER: 5,
};

/**
 * CANONICAL ROLES MATRIX (client `can()` in store.ts + NAV table in
 * app-shell.tsx mirror this — keep all three in sync when changing gates).
 *
 * | View / capability        | Nav minRole    | Server gate (requireAuth)         |
 * |--------------------------|----------------|-----------------------------------|
 * | overview (KPIs, charts)  | VIEWER         | analytics/usage/onboarding VIEWER |
 * | analytics                | VIEWER         | VIEWER (agents table embedded)    |
 * | notifications bell       | VIEWER         | VIEWER (click → inbox only SA+)   |
 * | inbox (read + reply)     | SUPPORT_AGENT  | SUPPORT_AGENT (list/detail/msg)   |
 * | leads / appointments     | SUPPORT_AGENT  | SUPPORT_AGENT (incl. export)      |
 * | agent playground         | (in detail)    | SUPPORT_AGENT                     |
 * | agents (create/publish)  | AGENT_MANAGER  | AGENT_MANAGER (delete = ADMIN)    |
 * | knowledge (sources/FAQ)  | AGENT_MANAGER  | AGENT_MANAGER (reindex = ADMIN)   |
 * | conversations CSV export | (in analytics) | AGENT_MANAGER                     |
 * | channels                 | ADMIN          | ADMIN (connect/simulate/disconnect)|
 * | billing / subscribe      | ADMIN          | ADMIN                             |
 * | settings (org/team/audit)| ADMIN          | ADMIN (team read tightened)       |
 * | data export              | (in settings)  | ADMIN                             |
 * | ownership transfer       | (in settings)  | OWNER                             |
 * | data delete-all          | (in settings)  | OWNER                             |
 * | platform console         | VIEWER + staff | requirePlatformAdmin (orthogonal) |
 *
 * Landing view per role: overview (deep-link guard + role-change guard both
 * bounce there; the notification bell routes below-SUPPORT_AGENT to overview).
 * Platform staff boot inside the seeded Wasil-HQ workspace so the shell's
 * active-org requirement is always satisfied (see demo.ts).
 */

export function roleAtLeast(role: string, min: Role): boolean {
  return (ROLE_LEVEL[role] ?? 0) >= (ROLE_LEVEL[min] ?? 99);
}

export interface AuthContext {
  userId: string;
  userName: string;
  orgId: string;
  role: string;
}

/**
 * Server-enforced authorization: resolves the session user and their active
 * organization membership. Clients can never choose authorization scope by
 * supplying an organization id — it always comes from the server-side session.
 */
export async function requireAuth(minRole: Role = "VIEWER"): Promise<AuthContext> {
  await assertSameOrigin(); // CSRF proof for every cookie-authenticated route
  const user = await getCurrentUser();
  if (!user) throw new HttpError(API_ERROR_CODES.UNAUTHORIZED, "Authentication required", 401);
  const orgId = await getActiveOrgId(user.id);
  if (!orgId) throw new HttpError(API_ERROR_CODES.FORBIDDEN, "No active organization", 403);
  const membership = await db.membership.findUnique({
    where: { userId_orgId: { userId: user.id, orgId } },
    include: { user: true, org: { select: { suspendedAt: true } } },
  });
  if (!membership) throw new HttpError(API_ERROR_CODES.FORBIDDEN, "Not a member of this organization", 403);
  // Platform-level suspension cuts dashboard access for EVERYONE in the org.
  // The platform console itself is not org-scoped, so staff keep access.
  if (membership.org.suspendedAt) {
    throw new HttpError(API_ERROR_CODES.FORBIDDEN, "هذه المساحة معلّقة من إدارة المنصة — تواصل مع الدعم", 403);
  }
  if (!roleAtLeast(membership.role, minRole)) {
    throw new HttpError(API_ERROR_CODES.FORBIDDEN, "Insufficient permissions", 403);
  }
  return { userId: user.id, userName: user.name, orgId, role: membership.role };
}

/**
 * Wasil-staff gate for /api/platform/* — entirely orthogonal to org roles:
 * a platform admin manages ANY tenant without being (or becoming) a member.
 * Status codes stay RESTful (ISSUE-110 phase 2): 401 when NO session is
 * presented, 403 when the caller is authenticated but not staff — both
 * remain blocked identically.
 */
export async function requirePlatformAdmin() {
  await assertSameOrigin();
  const user = await getCurrentUser();
  if (!user) throw new HttpError(API_ERROR_CODES.UNAUTHORIZED, "Authentication required", 401);
  if (!user.isPlatformAdmin) {
    throw new HttpError(API_ERROR_CODES.FORBIDDEN, "Platform staff only", 403);
  }
  return user;
}

/** Lightweight auth for endpoints that only need the user (no org). */
export async function requireUser() {
  await assertSameOrigin(); // CSRF proof (login CSRF, bodyless logout POST, …)
  const user = await getCurrentUser();
  if (!user) throw new HttpError(API_ERROR_CODES.UNAUTHORIZED, "Authentication required", 401);
  return user;
}
