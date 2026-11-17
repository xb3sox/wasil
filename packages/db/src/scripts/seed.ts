import { logger } from "@workspace/shared/logger";

import {
  agent,
  agentRelease,
  agentVersion,
  member,
  organization,
  user,
} from "../schema";
import { db } from "../server";

async function main() {
  const seedUserId = "seed_user_relluma";
  const seedOrgId = "seed_org_relluma";
  const seedAgentId = "seed_agent_support";
  const seedVersionId = "seed_agent_version_1";
  const seedReleaseId = "seed_agent_release_1";

  await db
    .insert(user)
    .values({
      id: seedUserId,
      name: "Relluma Seed Owner",
      email: "owner@relluma.local",
      emailVerified: true,
    })
    .onConflictDoNothing();

  await db
    .insert(organization)
    .values({
      id: seedOrgId,
      name: "Relluma Demo Workspace",
      slug: "relluma-demo",
      createdAt: new Date(),
    })
    .onConflictDoNothing();

  await db
    .insert(member)
    .values({
      id: "seed_member_relluma",
      organizationId: seedOrgId,
      userId: seedUserId,
      role: "owner",
      createdAt: new Date(),
    })
    .onConflictDoNothing();

  await db
    .insert(agent)
    .values({
      id: seedAgentId,
      workspaceId: seedOrgId,
      name: "Support Guide",
      slug: "support-guide",
      description: "Seeded grounded customer support agent",
      status: "active",
      currentReleaseId: seedReleaseId,
    })
    .onConflictDoNothing();

  await db
    .insert(agentVersion)
    .values({
      id: seedVersionId,
      agentId: seedAgentId,
      versionNumber: 1,
      systemPrompt:
        "You are a concise customer support assistant. Answer strictly from provided context.",
      modelProvider: "openai",
      modelName: "gpt-4o-mini",
      temperature: 0.2,
      maxTokens: 1000,
      refusalPhrase: "I could not verify that from the available sources.",
      createdBy: seedUserId,
    })
    .onConflictDoNothing();

  await db
    .insert(agentRelease)
    .values({
      id: seedReleaseId,
      agentId: seedAgentId,
      versionId: seedVersionId,
      publishedBy: seedUserId,
      changelog: "Initial seed release",
    })
    .onConflictDoNothing();

  logger.info("Database seeded successfully!");
  process.exit(0);
}

main().catch((error: unknown) => {
  logger.error({ error }, "Database seed failed");
  process.exit(1);
});
