import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { buildEmbedding, invalidateRagCache, retrieve } from "@/lib/server/rag";
import { seedAgent, seedOrg, uniq } from "./helpers";

/**
 * R3 (PF-1 / TQ-4): the RAG vector cache was keyed by orgId ALONE — a warm
 * entry populated for agent A (fetch filtered to A's sources + org-wide ones)
 * was served to agent B for one TTL window, so B answered without its own
 * sources whenever A's turn warmed the cache first. Pins the per-agent cache
 * key: B's retrieve INSIDE the TTL must return B's own chunk.
 */

describe("retrieve (rag.ts) — per-agent vector cache key", () => {
  it("agent B sees its own chunks inside the TTL after agent A warmed the cache", async () => {
    const org = await seedOrg({ plan: "STARTER" });
    const agentA = await seedAgent(org.id);
    const agentB = await seedAgent(org.id);

    const srcA = await db.knowledgeSource.create({
      data: { orgId: org.id, agentId: agentA.id, type: "TEXT", title: uniq("SrcA"), status: "READY" },
    });
    const srcB = await db.knowledgeSource.create({
      data: { orgId: org.id, agentId: agentB.id, type: "TEXT", title: uniq("SrcB"), status: "READY" },
    });

    const contentA = "عقد إيجار عقاري سنوي بدفعة شهرية ثابتة";
    const contentB = "بوليصة تأمين سيارات شاملة ضد الحوادث";
    const embA = buildEmbedding(contentA);
    const embB = buildEmbedding(contentB);
    await db.knowledgeChunk.create({
      data: {
        sourceId: srcA.id,
        orgId: org.id,
        agentId: agentA.id,
        idx: 0,
        content: contentA,
        embedding: JSON.stringify(embA.vector),
        terms: embA.terms,
        hash: uniq("hashA"),
      },
    });
    const chunkB = await db.knowledgeChunk.create({
      data: {
        sourceId: srcB.id,
        orgId: org.id,
        agentId: agentB.id,
        idx: 0,
        content: contentB,
        embedding: JSON.stringify(embB.vector),
        terms: embB.terms,
        hash: uniq("hashB"),
      },
    });

    invalidateRagCache(org.id);
    // Agent A's turn warms the (per-agent) cache entry.
    const hitsA = await retrieve(org.id, agentA.id, "عقد الإيجار");
    expect(hitsA.some((c) => c.content === contentA)).toBe(true);

    // Agent B's turn inside the TTL window — the org-keyed bug served A's
    // cached chunk set here and B's own chunk was missing.
    const hitsB = await retrieve(org.id, agentB.id, "تأمين السيارات");
    expect(hitsB.some((c) => c.chunkId === chunkB.id)).toBe(true);
    expect(hitsB.some((c) => c.content === contentA)).toBe(false);
  });
});
