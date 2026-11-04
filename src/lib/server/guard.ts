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
 */
export async function requirePlatformAdmin() {
  await assertSameOrigin();
  const user = await getCurrentUser();
  if (!user?.isPlatformAdmin) {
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

export async function optionalAuth() {
  return getCurrentUser();
}
