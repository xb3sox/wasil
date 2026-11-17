import { describe, expect, it } from "vitest";

import { roles } from "../roles";

describe("Workspace RBAC roles", () => {
  it("grants member read-only agent, knowledge, and billing access", () => {
    expect(roles.member.authorize({ agent: ["read"] }).success).toBe(true);
    expect(roles.member.authorize({ knowledge: ["read"] }).success).toBe(true);
    expect(roles.member.authorize({ billing: ["read"] }).success).toBe(true);

    expect(roles.member.authorize({ agent: ["create"] }).success).toBe(false);
    expect(roles.member.authorize({ knowledge: ["create"] }).success).toBe(
      false,
    );
    expect(roles.member.authorize({ audit: ["read"] }).success).toBe(false);
  });

  it("grants admin create/update/knowledge/audit read, but restricts publish/delete/tools to owner", () => {
    expect(
      roles.admin.authorize({
        agent: ["read", "create", "update"],
        knowledge: ["read", "create", "sync", "delete"],
        apikey: ["read"],
        audit: ["read"],
        billing: ["create", "read"],
      }).success,
    ).toBe(true);

    expect(roles.admin.authorize({ agent: ["publish"] }).success).toBe(false);
    expect(roles.admin.authorize({ agent: ["delete"] }).success).toBe(false);
    expect(roles.admin.authorize({ agent: ["tools"] }).success).toBe(false);
    expect(roles.admin.authorize({ apikey: ["create"] }).success).toBe(false);
    expect(roles.admin.authorize({ billing: ["delete"] }).success).toBe(false);
  });

  it("grants owner full permissions including publish, delete, tools, and apikey management", () => {
    expect(
      roles.owner.authorize({
        agent: ["read", "create", "update", "publish", "delete", "tools"],
        knowledge: ["read", "create", "sync", "delete"],
        apikey: ["read", "create", "revoke"],
        audit: ["read"],
        billing: ["create", "read", "update", "delete"],
      }).success,
    ).toBe(true);
  });
});
