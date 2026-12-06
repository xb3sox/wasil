import { APIError } from "better-auth/api";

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
