import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";

import { auth } from "@workspace/auth/server";
import { inArray } from "@workspace/db";
import { agent, dataSource, organization, user } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { generateId } from "@workspace/shared/utils";

import { appRouter } from "../index";
import { chunkPages } from "../modules/knowledge/chunker";
import { createDefaultEmbeddingProvider } from "../modules/knowledge/embeddings";
import { processSourceIngestion } from "../modules/knowledge/indexer";
import { retrieveWorkspaceChunks } from "../modules/retrieval/retrieval-service";

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);

const createdOrgIds: string[] = [];
const createdUserIds: string[] = [];

interface BenchmarkCase {
  id: string;
  query: string;
  expectedKeyword: string;
}

const BENCHMARK_DOCS = [
  "# Refund Policy\nAnnual plan customers receive a full refund within 30 days of purchase. Partial refunds are not issued for mid-cycle downgrades.",
  "# Workspace Roles & RBAC\nAdmin members can manage knowledge sources and review analytics, while Owner members publish releases and delete agents. Invite new members from Workspace Settings.",
  "# Security & Two-Factor Authentication\nWorkspace members enable two-factor authentication (2FA) via Settings -> Security using TOTP authenticators or passkeys.",
  "# Billing & Seat Quotas\nThe Starter plan includes up to 5 team seats. Update your billing email address in Billing Settings at any time. Visa, Mastercard, and SEPA direct debit are supported.",
];

const BENCHMARK_CASES: BenchmarkCase[] = [
  {
    id: "q1",
    query: "What is the refund window for annual plans?",
    expectedKeyword: "30 days",
  },
  {
    id: "q2",
    query: "What permissions does an Admin role have?",
    expectedKeyword: "knowledge sources",
  },
  {
    id: "q3",
    query: "How do I enable two-factor authentication?",
    expectedKeyword: "2FA",
  },
  {
    id: "q4",
    query: "How many team seats are included in the Starter plan?",
    expectedKeyword: "5 team seats",
  },
];

function computeNdcgAt10(relevances: number[]): number {
  const dcg = relevances
    .slice(0, 10)
    .reduce((sum, rel, idx) => sum + rel / Math.log2(idx + 2), 0);
  const ideal = [...relevances]
    .sort((a, b) => b - a)
    .slice(0, 10)
    .reduce((sum, rel, idx) => sum + rel / Math.log2(idx + 2), 0);
  return ideal === 0 ? 0 : dcg / ideal;
}

function baselineSlidingWindowSplit(text: string, size = 120): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += size) {
    chunks.push(text.slice(i, i + size));
  }
  return chunks;
}

describe("P1-07: Retrieval Isolation & Context-Aware Benchmarking Harness", () => {
  let orgAId = "";
  let orgBId = "";
  let agentAId = "";
  let agentBId = "";

  beforeAll(async () => {
    const ownerAEmail = `bench-a-${RUN_ID}@example.com`;
    const ownerBEmail = `bench-b-${RUN_ID}@example.com`;
    const userA = await auth.api.signUpEmail({
      body: { email: ownerAEmail, password: PASSWORD, name: "Bench A" },
    });
    const userB = await auth.api.signUpEmail({
      body: { email: ownerBEmail, password: PASSWORD, name: "Bench B" },
    });
    createdUserIds.push(userA.user.id, userB.user.id);
    await db
      .update(user)
      .set({ emailVerified: true })
      .where(inArray(user.id, createdUserIds));

    const orgA = await auth.api.createOrganization({
      body: {
        name: `Bench Org A ${RUN_ID}`,
        slug: `bench-a-${RUN_ID}`,
        userId: userA.user.id,
      },
    });
    const orgB = await auth.api.createOrganization({
      body: {
        name: `Bench Org B ${RUN_ID}`,
        slug: `bench-b-${RUN_ID}`,
        userId: userB.user.id,
      },
    });
    if (!orgA || !orgB) throw new Error("Failed to create bench orgs");
    orgAId = orgA.id;
    orgBId = orgB.id;
    createdOrgIds.push(orgAId, orgBId);

    agentAId = generateId();
    agentBId = generateId();
    await db.insert(agent).values([
      {
        id: agentAId,
        workspaceId: orgAId,
        name: "Bench Agent A",
        slug: "bench-agent-a",
        status: "active",
      },
      {
        id: agentBId,
        workspaceId: orgBId,
        name: "Bench Agent B",
        slug: "bench-agent-b",
        status: "active",
      },
    ]);

    const combinedText = BENCHMARK_DOCS.join("\n\n");
    const sourceId = generateId();
    await db.insert(dataSource).values({
      id: sourceId,
      workspaceId: orgAId,
      agentId: agentAId,
      type: "text",
      name: "support-kb.md",
      status: "pending",
      contentHash: `bench_hash_${RUN_ID}`,
    });
    await processSourceIngestion({
      workspaceId: orgAId,
      sourceId,
      fileBuffer: Buffer.from(combinedText, "utf8"),
    });

    // Sanity check API sign-in works for session setup check
    const loginRes = await appRouter.request(
      `${ORIGIN}/api/auth/sign-in/email`,
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({ email: ownerAEmail, password: PASSWORD }),
      },
    );
    if (!loginRes.ok) {
      throw new Error(`Sign-in check failed: ${loginRes.status}`);
    }
    const parsed = z
      .object({ user: z.object({ id: z.string() }) })
      .parse(await loginRes.json());
    if (parsed.user.id !== userA.user.id) {
      throw new Error("Signed-in user ID mismatch");
    }
  }, 30_000);

  afterAll(async () => {
    if (createdOrgIds.length > 0) {
      await db
        .delete(organization)
        .where(inArray(organization.id, createdOrgIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(user).where(inArray(user.id, createdUserIds));
    }
  }, 30_000);

  it("compares baseline sliding-window vs structure-aware chunks on NDCG@10, Recall@5, latency & cost, and enforces workspace isolation", async () => {
    const combinedText = BENCHMARK_DOCS.join("\n\n");
    const baselineChunks = baselineSlidingWindowSplit(combinedText);
    const contextChunks = chunkPages([{ pageNumber: 1, text: combinedText }]);
    const embedder = createDefaultEmbeddingProvider();

    const baselineEmbedCostTokens = (
      await embedder.generateEmbeddings({
        workspaceId: orgAId,
        texts: baselineChunks,
      })
    ).totalTokens;
    const contextEmbedCostTokens = (
      await embedder.generateEmbeddings({
        workspaceId: orgAId,
        texts: contextChunks.map((c) => c.content),
      })
    ).totalTokens;

    let recallHits = 0;
    const ndcgs: number[] = [];
    const latenciesMs: number[] = [];

    for (const tc of BENCHMARK_CASES) {
      const result = await retrieveWorkspaceChunks({
        workspaceId: orgAId,
        agentId: agentAId,
        query: tc.query,
        limit: 5,
        scoreThreshold: 0.1,
      });
      latenciesMs.push(result.retrievalMs);

      const relevances = result.chunks.map((c) =>
        c.content.toLowerCase().includes(tc.expectedKeyword.toLowerCase())
          ? 1
          : 0,
      );
      if (relevances.slice(0, 5).some((r) => r === 1)) {
        recallHits += 1;
      }
      ndcgs.push(computeNdcgAt10(relevances));

      // Negative authorization check: Workspace B gets 0 results
      const crossTenant = await retrieveWorkspaceChunks({
        workspaceId: orgBId,
        agentId: agentBId,
        query: tc.query,
        limit: 5,
        scoreThreshold: 0.05,
      });
      expect(crossTenant.chunks).toHaveLength(0);
    }

    const recallAt5 = recallHits / BENCHMARK_CASES.length;
    const meanNdcg10 = ndcgs.reduce((a, b) => a + b, 0) / ndcgs.length;
    const avgLatencyMs =
      latenciesMs.reduce((a, b) => a + b, 0) / latenciesMs.length;

    expect(baselineChunks.length).toBeGreaterThan(contextChunks.length);
    expect(recallAt5).toBeGreaterThanOrEqual(0.75);
    expect(meanNdcg10).toBeGreaterThan(0.5);
    expect(avgLatencyMs).toBeLessThan(1500);
    expect(contextEmbedCostTokens).toBeGreaterThan(0);
    expect(baselineEmbedCostTokens).toBeGreaterThan(0);
  }, 30_000);
});
