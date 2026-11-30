import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { claimAndProcessNextJob, retryDelayMs } from "@workspace/api/worker";
import { eq, inArray } from "@workspace/db";
import {
  agent,
  dataSource,
  ingestionJob,
  organization,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { generateId } from "@workspace/shared/utils";

import {
  createPostgresJobQueue,
  reapStaleIngestionJobs,
  runWorker,
} from "../index";

import type { IndexerDependencies } from "@workspace/api/worker";

const RUN_ID = crypto.randomUUID().slice(0, 8);
const ORG_ID = `wrk_lease_${RUN_ID}`;
const AGENT_ID = `wrk_lease_agt_${RUN_ID}`;

/** Scoped to this org, no Moyasar pass, no liveness file. */
const quietLoop = {
  workspaceId: ORG_ID,
  pollIntervalMs: 10,
  billingReconcile: null,
  livenessFile: null,
};

async function waitFor(check: () => Promise<boolean> | boolean) {
  const deadline = Date.now() + 10_000;
  while (!(await check()) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 25));
  }
}

async function seedSource(status: "pending" | "indexing" = "pending") {
  const id = generateId();
  await db.insert(dataSource).values({
    id,
    workspaceId: ORG_ID,
    agentId: AGENT_ID,
    type: "text",
    name: `${id}.txt`,
    status,
    storagePath: `${ORG_ID}/worker/${id}.txt`,
    contentHash: `lease_${id}`,
    metadata: { contentType: "text/plain", sizeBytes: 10 },
  });
  return id;
}

/** A parser that hangs until released, then fails. */
function stalledParser() {
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const state = { started: false };
  const deps: IndexerDependencies = {
    parser: {
      supportsContentType: () => true,
      async parse() {
        state.started = true;
        await gate;
        throw new Error("released");
      },
    },
  };
  return { deps, state, release: () => release?.() };
}

/** Parks a job as terminal so later claims in this org see an empty queue. */
async function retire(jobIds: string[]) {
  await db
    .update(ingestionJob)
    .set({ status: "failed" })
    .where(inArray(ingestionJob.id, jobIds));
}

describe("worker lease, backoff and shutdown", () => {
  beforeAll(async () => {
    await db.insert(organization).values({
      id: ORG_ID,
      name: `Lease Org ${RUN_ID}`,
      slug: `lease-org-${RUN_ID}`,
      createdAt: new Date(),
    });
    await db.insert(agent).values({
      id: AGENT_ID,
      workspaceId: ORG_ID,
      name: "Lease Test Agent",
      slug: `lease-agent-${RUN_ID}`,
      status: "draft",
    });
  }, 30_000);

  afterAll(async () => {
    await db.delete(organization).where(eq(organization.id, ORG_ID));
  }, 30_000);

  it("backs off exponentially up to a ceiling", () => {
    expect(retryDelayMs(1)).toBe(30_000);
    expect(retryDelayMs(2)).toBe(60_000);
    expect(retryDelayMs(3)).toBe(120_000);
    expect(retryDelayMs(20)).toBe(15 * 60_000);
  });

  it("never reaps a job whose heartbeat is fresh, however old its start", async () => {
    const liveSource = await seedSource("indexing");
    const deadSource = await seedSource("indexing");
    const longAgo = new Date(Date.now() - 60 * 60_000);
    const [live] = await db
      .insert(ingestionJob)
      .values({
        workspaceId: ORG_ID,
        sourceId: liveSource,
        idempotencyKey: `live_${liveSource}`,
        status: "processing",
        attempts: 1,
        startedAt: longAgo,
        heartbeatAt: new Date(),
      })
      .returning({ id: ingestionJob.id });
    const [dead] = await db
      .insert(ingestionJob)
      .values({
        workspaceId: ORG_ID,
        sourceId: deadSource,
        idempotencyKey: `dead_${deadSource}`,
        status: "processing",
        attempts: 1,
        startedAt: longAgo,
        heartbeatAt: new Date(Date.now() - 20 * 60_000),
      })
      .returning({ id: ingestionJob.id });

    const reaped = await reapStaleIngestionJobs(15 * 60_000, {
      workspaceId: ORG_ID,
    });
    expect(reaped).toEqual({ requeued: 1, failed: 0 });

    const rows = await db
      .select({ id: ingestionJob.id, status: ingestionJob.status })
      .from(ingestionJob)
      .where(inArray(ingestionJob.id, [live!.id, dead!.id]));
    const statusOf = (id: string) => rows.find((r) => r.id === id)?.status;
    expect(statusOf(live!.id)).toBe("processing");
    expect(statusOf(dead!.id)).toBe("queued");
    await retire([live!.id, dead!.id]);
  }, 30_000);

  it("refreshes the heartbeat while a job runs", async () => {
    const sourceId = await seedSource();
    const { jobId } = await createPostgresJobQueue().enqueue({
      workspaceId: ORG_ID,
      sourceId,
      idempotencyKey: `hb_${sourceId}`,
    });
    const leaseOf = async () => {
      const [row] = await db
        .select({
          startedAt: ingestionJob.startedAt,
          heartbeatAt: ingestionJob.heartbeatAt,
        })
        .from(ingestionJob)
        .where(eq(ingestionJob.id, jobId));
      return {
        startedAt: row?.startedAt?.getTime() ?? Number.POSITIVE_INFINITY,
        heartbeatAt: row?.heartbeatAt?.getTime() ?? 0,
      };
    };
    const stall = stalledParser();
    const run = claimAndProcessNextJob(stall.deps, {
      workspaceId: ORG_ID,
      heartbeatIntervalMs: 20,
    });
    try {
      await waitFor(() => stall.state.started);
      await waitFor(async () => {
        const lease = await leaseOf();
        return lease.heartbeatAt > lease.startedAt;
      });
      const lease = await leaseOf();
      expect(lease.heartbeatAt).toBeGreaterThan(lease.startedAt);
    } finally {
      stall.release();
      await run;
    }
    await retire([jobId]);
  }, 30_000);

  it("exits 1 under memory pressure instead of looping, and closes the pool", async () => {
    let poolClosed = 0;
    const exitCode = await runWorker({
      ...quietLoop,
      maxRssMb: 0,
      closePool: async () => {
        poolClosed += 1;
      },
    });
    expect(exitCode).toBe(1);
    expect(poolClosed).toBe(1);
  }, 30_000);

  it("drains cleanly on shutdown and writes the liveness file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "wasil-worker-"));
    const livenessFile = join(dir, "alive");
    const controller = new AbortController();
    let poolClosed = 0;
    try {
      const run = runWorker({
        ...quietLoop,
        livenessFile,
        signal: controller.signal,
        closePool: async () => {
          poolClosed += 1;
        },
      });
      const exists = async () =>
        stat(livenessFile).then(
          () => true,
          () => false,
        );
      await waitFor(exists);
      expect(await exists()).toBe(true);
      controller.abort();
      expect(await run).toBe(0);
      expect(poolClosed).toBe(1);
    } finally {
      controller.abort();
      await rm(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it("gives up after the drain deadline when a job hangs, and still closes the pool", async () => {
    const sourceId = await seedSource();
    const { jobId } = await createPostgresJobQueue().enqueue({
      workspaceId: ORG_ID,
      sourceId,
      idempotencyKey: `drain_${sourceId}`,
    });
    const stall = stalledParser();
    const controller = new AbortController();
    let poolClosed = 0;
    const run = runWorker({
      ...quietLoop,
      deps: stall.deps,
      drainTimeoutMs: 50,
      signal: controller.signal,
      closePool: async () => {
        poolClosed += 1;
      },
    });
    try {
      await waitFor(() => stall.state.started);
      expect(stall.state.started).toBe(true);
      const abortedAt = Date.now();
      controller.abort();
      expect(await run).toBe(1);
      expect(Date.now() - abortedAt).toBeLessThan(5_000);
      expect(poolClosed).toBe(1);
    } finally {
      controller.abort();
      stall.release();
      await run;
    }
    // Let the released job settle before parking it.
    await waitFor(async () => {
      const [row] = await db
        .select({ status: ingestionJob.status })
        .from(ingestionJob)
        .where(eq(ingestionJob.id, jobId));
      return row?.status !== "processing";
    });
    await retire([jobId]);
  }, 30_000);
});
