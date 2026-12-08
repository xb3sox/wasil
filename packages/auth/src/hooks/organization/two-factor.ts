import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from "better-auth/api";

import { eq } from "@workspace/db";
import { invitation } from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { isBlockedByOrganizationTwoFactorPolicy } from "../../lib/server";
import { OrganizationHooks } from "./types";

/**
 * Issue #151: Better Auth organization writes by an owner/admin without TOTP
 * are refused when the workspace requires 2FA for owners and admins.
 */
export const assertTwoFactorPolicy = async ({
  organizationId,
  userId,
}: {
  organizationId: string;
  userId: string;
}) => {
  if (
    await isBlockedByOrganizationTwoFactorPolicy({ organizationId, userId })
  ) {
    throw new APIError("FORBIDDEN", {
      code: "TWO_FACTOR_REQUIRED",
      message:
        "This workspace requires two-factor authentication for owners and admins. Enable it in your account security settings.",
    });
  }
};

export const twoFactorPolicyHooks = {
  beforeUpdateOrganization: async ({ user, member }) => {
    await assertTwoFactorPolicy({
      organizationId: member.organizationId,
      userId: user.id,
    });
  },
  beforeCreateInvitation: async ({ invitation }) => {
    await assertTwoFactorPolicy({
      organizationId: invitation.organizationId,
      userId: invitation.inviterId,
    });
  },
} satisfies OrganizationHooks;

/**
 * Better Auth organization endpoints that change a workspace, its members,
 * invitations, teams or roles. Reads, self-service (create, leave, accept,
 * set-active) and `has-permission` stay open.
 */
const TWO_FACTOR_GUARDED_PATHS = new Set([
  "/organization/update",
  "/organization/delete",
  "/organization/invite-member",
  "/organization/cancel-invitation",
  "/organization/remove-member",
  "/organization/update-member-role",
  "/organization/create-team",
  "/organization/update-team",
  "/organization/remove-team",
  "/organization/add-team-member",
  "/organization/remove-team-member",
  "/organization/create-role",
  "/organization/update-role",
  "/organization/delete-role",
]);

const readField = (source: unknown, key: string): unknown =>
  source && typeof source === "object" ? Reflect.get(source, key) : undefined;

const readString = (source: unknown, key: string): string | undefined => {
  const value = readField(source, key);
  return typeof value === "string" && value ? value : undefined;
};

const getInvitationOrganizationId = async (
  invitationId: string | undefined,
): Promise<string | undefined> => {
  if (!invitationId) return undefined;
  const [row] = await db
    .select({ organizationId: invitation.organizationId })
    .from(invitation)
    .where(eq(invitation.id, invitationId))
    .limit(1);
  return row?.organizationId;
};

/**
 * Issue #151: `hooks.before` for every Better Auth organization write, so an
 * owner/admin without TOTP cannot change members, invitations, teams or roles
 * of a workspace that requires 2FA. The target workspace is the explicit
 * `organizationId`, the invitation's workspace, or the active one.
 */
export const twoFactorPolicyBeforeHook = createAuthMiddleware(async (ctx) => {
  if (!TWO_FACTOR_GUARDED_PATHS.has(ctx.path)) return;

  const session = await getSessionFromCtx(ctx);
  if (!session) return;

  const organizationId =
    readString(ctx.body, "organizationId") ??
    // `update-team` names its workspace inside `data` (issue #478).
    readString(readField(ctx.body, "data"), "organizationId") ??
    readString(ctx.query, "organizationId") ??
    (ctx.path === "/organization/cancel-invitation"
      ? await getInvitationOrganizationId(readString(ctx.body, "invitationId"))
      : undefined) ??
    readString(session.session, "activeOrganizationId");
  if (!organizationId) return;

  await assertTwoFactorPolicy({ organizationId, userId: session.user.id });
});
