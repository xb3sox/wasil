import * as addMember from "./add-member";
import * as deleteOrganization from "./delete";
import * as removeMember from "./remove-member";
import * as trial from "./trial";
import { twoFactorPolicyHooks } from "./two-factor";
import { OrganizationHooks } from "./types";

export const organization = {
  ...addMember,
  ...removeMember,
  ...trial,
  ...deleteOrganization,
  ...twoFactorPolicyHooks,
} satisfies OrganizationHooks;
