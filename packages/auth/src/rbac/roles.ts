import {
  adminAc,
  memberAc,
  ownerAc,
} from "better-auth/plugins/organization/access";

import { ac } from "./permissions";

const member = ac.newRole({
  billing: ["read"],
  agent: ["read"],
  knowledge: ["read"],
  ...memberAc.statements,
});

const admin = ac.newRole({
  billing: ["create", "read"],
  agent: ["read", "create", "update"],
  knowledge: ["read", "create", "sync", "delete"],
  apikey: ["read"],
  audit: ["read"],
  ...adminAc.statements,
});

const owner = ac.newRole({
  billing: ["create", "read", "update", "delete"],
  agent: ["read", "create", "update", "publish", "delete", "tools"],
  knowledge: ["read", "create", "sync", "delete"],
  apikey: ["read", "create", "revoke"],
  audit: ["read"],
  ...ownerAc.statements,
});

export const roles = {
  member,
  admin,
  owner,
} as const;
