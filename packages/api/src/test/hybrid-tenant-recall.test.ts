import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { inArray, sql } from "@workspace/db";
import {
  agent,
  dataSource,
  documentChunk,
  organization,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { generateId } from "@workspace/shared/utils";

import { createPgVectorStore } from "../modules/knowledge/vector-store";

// The store uses the shared `db`. For one test it is swapped for a pool whose
// sessions force the global HNSW index and stop its walk after 50 tuples, so
// the ANN pass comes back short and only the exact fallback can recover the
// small tenant's rows. The store's own SET LOCALs still apply on top.
const forcedPlan = vi.hoisted(() => ({ on: false }));
vi.mock("@workspace/db/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/db/server")>();
  const forced = actual.createDatabase(undefined, {
    max: 2,
    connection: {
      enable_seqscan: "off",
      enable_bitmapscan: "off",
      enable_sort: "off",
      "hnsw.max_scan_tuples": "50",
    },
  });
  return {
    ...actual,
    get db() {
      return forcedPlan.on ? forced : actual.db;
    },
  };
});

/**
 * BASE-13: one global HNSW index serves every tenant. A small tenant whose
 * chunks are all farther from the query than a big neighbour's must still
 * get its own top-k, which needs the tenant filter applied during the index
 * walk (pgvector iterative scan), not after ef_search neighbours are taken.
 */

const DIMS = 1536;
const NOISE_CHUNKS = 1500;
const SMALL_CHUNKS = 200;
const createdOrgIds: string[] = [];

// Deterministic PRNG so the geometry is identical on every run.
function prng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32 - 0.5;
  };
}

function unit(v: number[]): number[] {
  const n = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1;
  return v.map((x) => x / n);
}

const rand = prng(43);
const query = unit(Array.from({ length: DIMS }, () => rand()));
// cos(query, v) ≈ 1 / sqrt(1 + spread²·DIMS/12 / 1): small spread = close.
function near(spread: number): number[] {
  return unit(query.map((x) => x + spread * rand()));
}

async function seedTenant(label: string, vectors: number[][]) {
  const runId = generateId();
  const orgId = `org_${label}_${runId}`;
  const agentId = `agt_${label}_${runId}`;
  const sourceId = `src_${label}_${runId}`;
  await db.insert(organization).values({
    id: orgId,
    name: `Tenant recall ${label} ${runId}`,
    slug: `tenant-recall-${label}-${runId.toLowerCase()}`,
    createdAt: new Date(),
  });
  createdOrgIds.push(orgId);
  await db.insert(agent).values({
    id: agentId,
    workspaceId: orgId,
    name: label,
    slug: label,
    status: "active",
  });
  await db.insert(dataSource).values({
    id: sourceId,
    workspaceId: orgId,
    agentId,
    type: "text",
    name: `${label}.md`,
    status: "ready",
    contentHash: `tenant_${runId}`,
  });
  const ids: string[] = [];
  for (let i = 0; i < vectors.length; i += 250) {
    const rows = vectors.slice(i, i + 250).map((embedding, j) => {
      const id = generateId();
      ids.push(id);
      return {
        id,
        sourceId,
        workspaceId: orgId,
        agentId,
        chunkIndex: i + j,
        content: `${label} chunk ${i + j} delivery schedule`,
        tokenCount: 5,
        embedding,
      };
    });
    await db.insert(documentChunk).values(rows);
  }
  return { orgId, agentId, ids };
}

function cosine(a: number[], b: number[]): number {
  return a.reduce((sum, x, i) => sum + x * (b[i] ?? 0), 0);
}

describe("hybrid search keeps a small tenant's top-k next to a big neighbour", () => {
  let noise: Awaited<ReturnType<typeof seedTenant>>;
  let small: Awaited<ReturnType<typeof seedTenant>>;
  let tiny: Awaited<ReturnType<typeof seedTenant>>;
  let exactTop5: string[] = [];

  beforeAll(async () => {
    // Big neighbour: 1500 chunks very close to the query (cos ≈ 0.9).
    noise = await seedTenant(
      "noise",
      Array.from({ length: NOISE_CHUNKS }, () => near(0.03)),
    );
    // Small tenant: 200 chunks, all farther than every noise chunk
    // (cos ≈ 0.6), so a post-filtered top-ef_search scan finds none of them.
    const smallVectors = Array.from({ length: SMALL_CHUNKS }, () => near(0.1));
    small = await seedTenant("small", smallVectors);
    exactTop5 = small.ids
      .map((id, i) => ({ id, cos: cosine(query, smallVectors[i] ?? []) }))
      .sort((a, b) => b.cos - a.cos)
      .slice(0, 5)
      .map((x) => x.id);
    // Tiny tenant: fewer chunks than the dense candidate limit, which takes
    // the exact-scan fallback path.
    tiny = await seedTenant(
      "tiny",
      Array.from({ length: 3 }, () => near(0.1)),
    );
    await db.execute(sql`ANALYZE document_chunk`);
  }, 120_000);

  afterAll(async () => {
    forcedPlan.on = false;
    if (createdOrgIds.length > 0) {
      await db
        .delete(organization)
        .where(inArray(organization.id, createdOrgIds));
    }
  }, 60_000);

  async function forcedHnswTop5(iterative: "off" | "relaxed_order") {
    return db.transaction(async (tx) => {
      // Force the global HNSW index (the plan a big table gets) so this
      // control does not depend on planner statistics.
      await tx.execute(
        sql`SELECT set_config('enable_seqscan', 'off', true), set_config('enable_bitmapscan', 'off', true), set_config('enable_sort', 'off', true), set_config('hnsw.iterative_scan', ${iterative}, true)`,
      );
      const rows = await tx.execute(sql`
        SELECT dc.id FROM document_chunk dc
        WHERE dc.workspace_id = ${small.orgId} AND dc.agent_id = ${small.agentId}
        ORDER BY dc.embedding <=> ${`[${query.join(",")}]`}::vector
        LIMIT 5
      `);
      return rows.map((r) => String(r.id));
    });
  }

  it("control: a post-filtered HNSW scan starves the small tenant, iterative scan does not", async () => {
    expect(await forcedHnswTop5("off")).toHaveLength(0);
    expect(await forcedHnswTop5("relaxed_order")).toHaveLength(5);
  });

  it("vector store returns the small tenant's own exact top-k, and only its own", async () => {
    const store = createPgVectorStore();
    const denseOnly = await store.search({
      workspaceId: small.orgId,
      agentId: small.agentId,
      denseVector: query,
      limit: 5,
      scoreThreshold: 0.1,
    });
    expect(denseOnly.map((r) => r.chunkId)).toEqual(exactTop5);

    const tinyResults = await store.search({
      workspaceId: tiny.orgId,
      agentId: tiny.agentId,
      denseVector: query,
      limit: 5,
      scoreThreshold: 0.1,
    });
    expect(new Set(tinyResults.map((r) => r.chunkId))).toEqual(
      new Set(tiny.ids),
    );

    const smallIds = new Set(small.ids);
    const hybrid = await store.search({
      workspaceId: small.orgId,
      agentId: small.agentId,
      denseVector: query,
      queryText: "delivery schedule",
      limit: 5,
      scoreThreshold: 0.1,
    });
    expect(hybrid).toHaveLength(5);
    for (const r of hybrid) expect(smallIds.has(r.chunkId)).toBe(true);

    const noiseIds = new Set(noise.ids);
    const neighbour = await store.search({
      workspaceId: noise.orgId,
      agentId: noise.agentId,
      denseVector: query,
      queryText: "delivery schedule",
      limit: 5,
      scoreThreshold: 0.1,
    });
    expect(neighbour).toHaveLength(5);
    for (const r of neighbour) expect(noiseIds.has(r.chunkId)).toBe(true);
  });

  it("recovers the small tenant's exact top-k when the HNSW walk comes back short", async () => {
    const store = createPgVectorStore();
    forcedPlan.on = true;
    try {
      // Same forced plan, ANN query alone: the 50-tuple walk mostly sees
      // neighbour rows, so the ANN pass comes back short for the small tenant.
      expect((await forcedHnswTop5("relaxed_order")).length).toBeLessThan(5);
      const results = await store.search({
        workspaceId: small.orgId,
        agentId: small.agentId,
        denseVector: query,
        limit: 5,
        scoreThreshold: 0.1,
      });
      expect(results.map((r) => r.chunkId)).toEqual(exactTop5);
    } finally {
      forcedPlan.on = false;
    }
  });
});
