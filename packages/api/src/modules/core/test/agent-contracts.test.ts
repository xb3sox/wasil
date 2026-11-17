import { afterAll, describe, expect, it } from "vitest";

import { eq, inArray, sql } from "@workspace/db";
import {
  agent,
  agentRelease,
  agentVersion,
  allowedDomain,
  insertAgentReleaseSchema,
  insertAgentSchema,
  insertAgentVersionSchema,
  insertAllowedDomainSchema,
  organization,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

const RUN_ID = crypto.randomUUID().slice(0, 8);
const createdOrgIds: string[] = [];
const createdUserIds: string[] = [];

describe("P1-02: Agent and Release Database Contracts", () => {
  afterAll(async () => {
    if (createdOrgIds.length > 0) {
      await db
        .delete(organization)
        .where(inArray(organization.id, createdOrgIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(user).where(inArray(user.id, createdUserIds));
    }
  });

  it("validates insert schemas via drizzle-zod", () => {
    expect(
      insertAgentSchema.safeParse({
        workspaceId: "org_1",
        name: "Support Bot",
        slug: "support-bot",
      }).success,
    ).toBe(true);

    expect(
      insertAgentSchema.safeParse({
        name: "Missing Workspace",
        slug: "missing-ws",
      }).success,
    ).toBe(false);

    expect(
      insertAgentVersionSchema.safeParse({
        agentId: "agt_1",
        versionNumber: 1,
        systemPrompt: "Answer only from context.",
        refusalPhrase: "I could not verify that from the available sources.",
        createdBy: "usr_1",
      }).success,
    ).toBe(true);

    expect(
      insertAgentReleaseSchema.safeParse({
        agentId: "agt_1",
        versionId: "agv_1",
        publishedBy: "usr_1",
      }).success,
    ).toBe(true);

    expect(
      insertAllowedDomainSchema.safeParse({
        agentId: "agt_1",
        domain: "*.example.com",
      }).success,
    ).toBe(true);
  });

  it("enforces pgvector extension, unique constraints, and cascade deletes", async () => {
    const extRows = await db.execute(
      sql`SELECT extname FROM pg_extension WHERE extname = 'vector'`,
    );
    expect(extRows.length).toBe(1);

    const userId = `p1-02-usr-${RUN_ID}`;
    const orgId = `p1-02-org-${RUN_ID}`;
    createdUserIds.push(userId);
    createdOrgIds.push(orgId);

    await db.insert(user).values({
      id: userId,
      name: "P1-02 Owner",
      email: `p1-02-${RUN_ID}@example.com`,
      emailVerified: true,
    });

    await db.insert(organization).values({
      id: orgId,
      name: `P1-02 Org ${RUN_ID}`,
      slug: `p1-02-org-${RUN_ID}`,
      createdAt: new Date(),
    });

    const [createdAgent] = await db
      .insert(agent)
      .values({
        workspaceId: orgId,
        name: "Support Agent",
        slug: "support-agent",
      })
      .returning();

    expect(createdAgent?.status).toBe("draft");

    await expect(
      db.insert(agent).values({
        workspaceId: orgId,
        name: "Duplicate Slug",
        slug: "support-agent",
      }),
    ).rejects.toThrow(/Failed query|agent_workspace_slug_idx|duplicate key/i);

    const [v1] = await db
      .insert(agentVersion)
      .values({
        agentId: createdAgent!.id,
        versionNumber: 1,
        systemPrompt: "Be helpful.",
        refusalPhrase: "I could not verify that from the available sources.",
        createdBy: userId,
      })
      .returning();

    const [rel1] = await db
      .insert(agentRelease)
      .values({
        agentId: createdAgent!.id,
        versionId: v1!.id,
        publishedBy: userId,
      })
      .returning();

    await db.insert(allowedDomain).values({
      agentId: createdAgent!.id,
      domain: "app.example.com",
    });

    await db
      .update(agent)
      .set({ currentReleaseId: rel1!.id, status: "active" })
      .where(eq(agent.id, createdAgent!.id));

    await db.delete(organization).where(eq(organization.id, orgId));

    const remainingAgents = await db
      .select()
      .from(agent)
      .where(eq(agent.id, createdAgent!.id));
    expect(remainingAgents.length).toBe(0);
  });
});
