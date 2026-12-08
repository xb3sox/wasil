import { startWorkspaceTrial } from "../../lib/server";
import { OrganizationHooks } from "./types";

/** Every new workspace starts its free trial (#71) when it is created. */
export const { afterCreateOrganization } = {
  afterCreateOrganization: async ({ organization, user }) => {
    await startWorkspaceTrial(
      organization.id,
      new Date(organization.createdAt),
      user.id,
    );
  },
} satisfies OrganizationHooks;
