import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { inArray } from "@workspace/db";
import { agent, allowedDomain, organization } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { generateId } from "@workspace/shared/utils";

import { getHostedChatAllowedDomains } from "../lib/hosted-chat-frame";

const RUN_ID = crypto.randomUUID().slice(0, 8);
const orgA = { id: generateId(), slug: `frame-a-${RUN_ID}` };
const orgB = { id: generateId(), slug: `frame-b-${RUN_ID}` };
const shared = `frame-shared-${RUN_ID}`;
const unique = `frame-unique-${RUN_ID}`;
const draft = `frame-draft-${RUN_ID}`;

describe("getHostedChatAllowedDomains", () => {
  beforeAll(async () => {
    await db.insert(organization).values(
      [orgA, orgB].map((org) => ({
        ...org,
        name: org.slug,
        createdAt: new Date(),
      })),
    );
    const agents = {
      aShared: generateId(),
      bShared: generateId(),
      aUnique: generateId(),
      aDraft: generateId(),
    };
    await db.insert(agent).values([
      {
        id: agents.aShared,
        workspaceId: orgA.id,
        slug: shared,
        status: "active",
        name: "A",
      },
      {
        id: agents.bShared,
        workspaceId: orgB.id,
        slug: shared,
        status: "active",
        name: "B",
      },
      {
        id: agents.aUnique,
        workspaceId: orgA.id,
        slug: unique,
        status: "active",
        name: "U",
      },
      {
        id: agents.aDraft,
        workspaceId: orgA.id,
        slug: draft,
        status: "draft",
        name: "D",
      },
    ]);
    await db.insert(allowedDomain).values([
      { agentId: agents.aShared, domain: "a.example.com" },
      { agentId: agents.bShared, domain: "b.example.com" },
      { agentId: agents.aUnique, domain: "*.unique.example.com" },
      { agentId: agents.aDraft, domain: "draft.example.com" },
    ]);
  });

  afterAll(async () => {
    // Agents and their domains cascade with the workspace.
    await db
      .delete(organization)
      .where(inArray(organization.id, [orgA.id, orgB.id]));
  });

  it("returns only the addressed workspace agent's domains", async () => {
    expect(
      await getHostedChatAllowedDomains({
        agentSlug: shared,
        workspaceSlug: orgA.slug,
      }),
    ).toEqual(["a.example.com"]);
    expect(
      await getHostedChatAllowedDomains({
        agentSlug: shared,
        workspaceSlug: orgB.slug,
      }),
    ).toEqual(["b.example.com"]);
  });

  it("resolves a bare slug only when one active agent has it", async () => {
    expect(await getHostedChatAllowedDomains({ agentSlug: unique })).toEqual([
      "*.unique.example.com",
    ]);
    // Two workspaces share the slug: nobody's domains are used.
    expect(await getHostedChatAllowedDomains({ agentSlug: shared })).toEqual(
      [],
    );
  });

  it("ignores inactive, unknown and mismatched agents", async () => {
    expect(await getHostedChatAllowedDomains({ agentSlug: draft })).toEqual([]);
    expect(
      await getHostedChatAllowedDomains({ agentSlug: `missing-${RUN_ID}` }),
    ).toEqual([]);
    expect(
      await getHostedChatAllowedDomains({
        agentSlug: unique,
        workspaceSlug: orgB.slug,
      }),
    ).toEqual([]);
  });
});
