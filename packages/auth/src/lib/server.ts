import {
  isSubscriptionActive,
  BillingType,
  findVariantById,
  getActivePlan,
  resolveEntitlements,
  trialEndsAtFrom,
} from "@workspace/billing";
import * as web from "@workspace/billing-web/server";
import {
  getCustomersWithPurchasesByReferenceId,
  getOrganizationBillableSeatsCount,
  getWorkspaceTrialEndsAt,
} from "@workspace/billing/server";
import { and, eq, sql } from "@workspace/db";
import { member, organization, user } from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { MemberRole } from "../types";
import { isBlockedByTwoFactorPolicy } from "./utils";

/**
 * Starts the workspace's free trial (#71) from when it was created: one trial
 * per user, so creating more workspaces does not stack trial spend.
 */
export const startWorkspaceTrial = async (
  organizationId: string,
  createdAt: Date,
  userId: string,
) => {
  const [earlierTrial] = await db
    .select({ id: organization.id })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(
      and(
        eq(member.userId, userId),
        eq(member.role, MemberRole.OWNER),
        sql`${organization.id} <> ${organizationId}`,
        sql`${organization.trialEndsAt} IS NOT NULL`,
      ),
    )
    .limit(1);
  if (earlierTrial) return;
  await db
    .update(organization)
    .set({ trialEndsAt: trialEndsAtFrom(createdAt) })
    .where(eq(organization.id, organizationId));
};

/** Members the workspace's plan (or running trial) allows (#71). */
export const getOrganizationMembershipLimit = async (
  organizationId: string,
) => {
  const [customers, trialEndsAt] = await Promise.all([
    getCustomersWithPurchasesByReferenceId(organizationId),
    getWorkspaceTrialEndsAt(organizationId),
  ]);
  return resolveEntitlements({ plan: getActivePlan(customers), trialEndsAt })
    .limits.maxMembers;
};

export const syncSubscriptionSeats = async (organizationId: string) => {
  const summary = await getCustomersWithPurchasesByReferenceId(organizationId);

  const activePerSeatSubscriptions = summary
    .flatMap((customer) => customer.subscriptions)
    .filter(
      (subscription) =>
        isSubscriptionActive(subscription) &&
        findVariantById(subscription.variantId)?.type === BillingType.PER_SEAT,
    );

  if (!activePerSeatSubscriptions.length) {
    return;
  }

  const seats = await getOrganizationBillableSeatsCount(organizationId);

  await Promise.all(
    activePerSeatSubscriptions.map(async (subscription) =>
      web.updateSubscription(subscription.externalId, {
        quantity: seats,
      }),
    ),
  );
};

export const getOrganizationsBlockingAccountDeletion = ({
  userId,
}: {
  userId: string;
}) => {
  return db
    .select({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
    })
    .from(organization)
    .innerJoin(
      member,
      and(
        eq(member.organizationId, organization.id),
        eq(member.userId, userId),
        eq(member.role, MemberRole.OWNER),
      ),
    )
    .where(
      eq(
        sql<number>`(
          select count(*)
          from ${member} as owners
          where owners.organization_id = ${organization.id}
            and owners.role = ${MemberRole.OWNER}
        )`,
        1,
      ),
    );
};

export const canLeaveOrganization = async ({
  organizationId,
  userId,
}: {
  organizationId: string;
  userId: string;
}) => {
  const otherOwners = await db.query.member.findMany({
    where: (member, { eq, and, not }) =>
      and(
        eq(member.organizationId, organizationId),
        eq(member.role, MemberRole.OWNER),
        not(eq(member.userId, userId)),
      ),
  });

  return otherOwners.length > 0;
};

/**
 * Issue #151: true when the workspace requires 2FA for owners/admins and this
 * user is an owner/admin of it without TOTP enabled. Non-members: false.
 */
export const isBlockedByOrganizationTwoFactorPolicy = async ({
  organizationId,
  userId,
}: {
  organizationId: string;
  userId: string;
}): Promise<boolean> => {
  const [row] = await db
    .select({
      required: organization.requireTwoFactor,
      role: member.role,
      twoFactorEnabled: user.twoFactorEnabled,
    })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .innerJoin(user, eq(user.id, member.userId))
    .where(
      and(eq(member.organizationId, organizationId), eq(member.userId, userId)),
    )
    .limit(1);

  return row ? isBlockedByTwoFactorPolicy(row) : false;
};
