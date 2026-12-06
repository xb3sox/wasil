import { isSubscriptionActive } from "@workspace/billing";
import { getCustomersWithPurchasesByReferenceId } from "@workspace/billing/server";

import { assertTwoFactorPolicy } from "./two-factor";
import { OrganizationHooks } from "./types";

export const { beforeDeleteOrganization } = {
  beforeDeleteOrganization: async ({ organization, user }) => {
    await assertTwoFactorPolicy({
      organizationId: organization.id,
      userId: user.id,
    });

    const customers = await getCustomersWithPurchasesByReferenceId(
      organization.id,
    );
    const activeSubscriptions = customers.flatMap((customer) =>
      customer.subscriptions.filter(isSubscriptionActive),
    );

    if (activeSubscriptions.length > 0) {
      throw new Error(
        "You cannot delete this organization because it has active subscriptions.",
      );
    }
  },
} satisfies OrganizationHooks;
