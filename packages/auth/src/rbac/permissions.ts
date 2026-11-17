import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/organization/access";

const billing = ["create", "read", "update", "delete"] as const;
const agent = [
  "read",
  "create",
  "update",
  "publish",
  "delete",
  "tools",
] as const;
const knowledge = ["read", "create", "sync", "delete"] as const;
const apikey = ["read", "create", "revoke"] as const;
const audit = ["read"] as const;

export const ac = createAccessControl({
  ...defaultStatements,
  billing,
  agent,
  knowledge,
  apikey,
  audit,
});
