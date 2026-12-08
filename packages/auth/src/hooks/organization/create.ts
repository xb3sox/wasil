import { logger } from "@workspace/shared/logger";

import { seedDefaultCannedResponses } from "../../lib/canned-defaults";
import { OrganizationHooks } from "./types";

export const { afterCreateOrganization } = {
  /**
   * Issue #64: every new workspace starts with the Arabic saved replies.
   * Best effort: the workspace is already created and usable without them,
   * and the seed is idempotent, so a failure is logged instead of failing
   * the create request.
   */
  afterCreateOrganization: async ({ organization }) => {
    try {
      await seedDefaultCannedResponses(organization.id);
    } catch (error) {
      logger.error(
        `Failed to seed default canned responses for workspace ${organization.id}`,
        error,
      );
    }
  },
} satisfies OrganizationHooks;
