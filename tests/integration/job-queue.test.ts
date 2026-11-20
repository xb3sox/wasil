import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { seedOrg } from "./helpers";
import { enqueueJob, monotonicJobId } from "@/lib/server/jobs/enqueue";
import {
  backoffDelayMs,
  claimNextJob,
  executeJob,
  recoverStalledJobs,
  runWorkerTick,
} from "@/lib/server/jobs/worker";
import { PermanentJobError, type JobType } from "@/lib/server/jobs/types";

/**
 * ISSUE-126 (D38) integration suite — durable job queue SEMANTICS.
 *
 * Handlers are mocked at the module boundary (the real chat.turn /
 * conversation.summary handlers get their own end-to-end file —
 * chat-turn-job.test.ts): this file pins the QUEUE's contract, not any one
 * handler's behavior:
 *  - monotonic ids keep FIFO airtight inside one millisecond;
 *  - claim is atomic + FIFO (attempts increment at claim);
 *  - success → DONE; transient failure → PENDING + backoff; budget
 *    exhausted or permanent error → DEAD (the DLQ);
 *  - unknown type / malformed payload dead-letter immediately;
 *  - visibility timeout returns stalled RUNNING rows to PENDING;
 *  - not-due jobs are never claimed; a tick drains the whole due backlog.
 */

const handlers = vi.hoisted(() => ({
  "test.ok": vi.fn(async () => {}),
  "test.boom": vi.fn(async () => {
    throw new Error("transient boom");
  }),
  "test.permanent": vi.fn(async () => {
    throw new PermanentJobError("permanent by design");
  }),
}));
vi.mock("@/lib/server/jobs/handlers", () => ({ JOB_HANDLERS: handlers }));

/** enqueueJob's `type` is the production union; tests inject queue-only types. */
async function enqueueTestJob(type: string, payload: Record<string, unknown>, opts?: { maxAttempts?: number; runAt?: Date; orgId?: string | null }) {
  return enqueueJob({
    orgId: opts?.orgId ?? null,
    type: type as JobType,
    payload,
    ...(opts?.maxAttempts !== undefined ? { maxAttempts: opts.maxAttempts } : {}),
    ...(opts?.runAt !== undefined ? { runAt: opts.runAt } : {}),
  });
}

beforeEach(async () => {
  for (const h of Object.values(handlers)) h.mockClear();
  // The claim scan and worker tick are GLOBAL across orgs — other suites
  // (takeover enqueues conversation.summary) legitimately leave due jobs
  // behind. Wipe the table so exact counts stay deterministic regardless of
  // file execution order; every test here seeds its own rows.
  await db.job.deleteMany({});
});

describe("monotonicJobId — FIFO inside one millisecond", () => {
  it("same-millisecond ids stay lexicographically ordered (payload-order law)", () => {
    const fixed = Date.now();
    const a = monotonicJobId(fixed);
    const b = monotonicJobId(fixed);
    const c = monotonicJobId(fixed);
    expect(a < b).toBe(true);
    expect(b < c).toBe(true);
  });

  it("later timestamps sort after earlier ones, regardless of counter", () => {
    const early = monotonicJobId(1_000);
    const late = monotonicJobId(2_000);
    expect(early < late).toBe(true);
  });
});

describe("claim + execute lifecycle", () => {
  it("claims the due job atomically: RUNNING, attempts=1, lockedBy stamped", async () => {
    const org = await seedOrg();
    await enqueueTestJob("test.ok", { n: 1 }, { orgId: org.id });

    const job = await claimNextJob();
    expect(job).not.toBeNull();
    expect(job!.status).toBe("RUNNING");
    expect(job!.attempts).toBe(1);
    expect(job!.lockedBy).toMatch(/^w_\d+_[0-9a-f]+$/);

    // A second claim finds nothing else due.
    expect(await claimNextJob()).toBeNull();

    const outcome = await executeJob(job!);
    expect(outcome).toBe("done");
    const row = await db.job.findUnique({ where: { id: job!.id } });
    expect(row!.status).toBe("DONE");
    expect(row!.finishedAt).not.toBeNull();
    expect(row!.lastError).toBeNull();
  });

  it("claims in FIFO order — the multi-message WhatsApp payload law", async () => {
    const org = await seedOrg();
    await enqueueTestJob("test.ok", { n: 1 }, { orgId: org.id });
    await enqueueTestJob("test.ok", { n: 2 }, { orgId: org.id });
    await enqueueTestJob("test.ok", { n: 3 }, { orgId: org.id });

    const seen: number[] = [];
    for (let i = 0; i < 3; i++) {
      const job = await claimNextJob();
      expect(job).not.toBeNull();
      seen.push((JSON.parse(job!.payload) as { n: number }).n);
      await executeJob(job!);
    }
    expect(seen).toEqual([1, 2, 3]);
    expect(await claimNextJob()).toBeNull();
  });

  it("never claims a job whose runAt is in the future", async () => {
    await enqueueTestJob("test.ok", {}, { runAt: new Date(Date.now() + 60_000) });
    expect(await claimNextJob()).toBeNull();
  });
});

describe("failure semantics — retry, backoff, dead-letter", () => {
  it("a transient failure returns the job to PENDING with backoff + lastError", async () => {
    const org = await seedOrg();
    await enqueueTestJob("test.boom", {}, { orgId: org.id });

    const job = await claimNextJob();
    expect(await executeJob(job!)).toBe("retry");

    const row = await db.job.findUnique({ where: { id: job!.id } });
    expect(row!.status).toBe("PENDING");
    expect(row!.attempts).toBe(1);
    expect(row!.lastError).toContain("transient boom");
    // Backoff: first retry ≈ 5s out (bounded window, not exact-clock pinned).
    const delay = row!.runAt.getTime() - Date.now();
    expect(delay).toBeGreaterThan(3_000);
    expect(delay).toBeLessThanOrEqual(5_000);
    // The claim scan is GLOBAL — remove this row so its backoff window can
    // never mature mid-suite and get executed by a later test's tick.
    await db.job.delete({ where: { id: job!.id } });
  });

  it("exhausting the attempt budget dead-letters the job", async () => {
    const org = await seedOrg();
    await enqueueTestJob("test.boom", {}, { orgId: org.id, maxAttempts: 2 });

    const first = await claimNextJob();
    await executeJob(first!); // retry (attempts 1 < 2)

    // Make the backoff elapsed so the job is claimable again.
    await db.job.update({ where: { id: first!.id }, data: { runAt: new Date(Date.now() - 1_000) } });
    const second = await claimNextJob();
    expect(second!.attempts).toBe(2);
    expect(await executeJob(second!)).toBe("dead");

    const row = await db.job.findUnique({ where: { id: first!.id } });
    expect(row!.status).toBe("DEAD");
    expect(row!.finishedAt).not.toBeNull();
    expect(row!.lastError).toContain("transient boom");
    // DEAD rows are never claimed again.
    expect(await claimNextJob()).toBeNull();
  });

  it("a PermanentJobError dead-letters immediately — no backoff burn", async () => {
    const org = await seedOrg();
    await enqueueTestJob("test.permanent", {}, { orgId: org.id });

    const job = await claimNextJob();
    expect(await executeJob(job!)).toBe("dead");
    const row = await db.job.findUnique({ where: { id: job!.id } });
    expect(row!.status).toBe("DEAD");
    expect(row!.attempts).toBe(1);
  });

  it("an UNKNOWN job type dead-letters with the reason", async () => {
    const org = await seedOrg();
    const id = await db.job.create({
      data: { id: monotonicJobId(), orgId: org.id, type: "test.never-registered", payload: "{}" },
    }).then((j) => j.id);
    const job = await db.job.findUnique({ where: { id } });
    expect(await executeJob(job!)).toBe("dead");
    const row = await db.job.findUnique({ where: { id } });
    expect(row!.lastError).toContain("no handler registered");
  });

  it("a malformed JSON payload dead-letters as permanent", async () => {
    const org = await seedOrg();
    const id = await db.job.create({
      data: { id: monotonicJobId(), orgId: org.id, type: "test.ok", payload: "not-json{{" },
    }).then((j) => j.id);
    const job = await db.job.findUnique({ where: { id } });
    expect(await executeJob(job!)).toBe("dead");
    const row = await db.job.findUnique({ where: { id } });
    expect(row!.lastError).toContain("not valid JSON");
  });
});

describe("visibility timeout — crashed runs recover", () => {
  it("a RUNNING row with a stale lock returns to PENDING", async () => {
    const org = await seedOrg();
    await enqueueTestJob("test.ok", {}, { orgId: org.id });
    const job = await claimNextJob();
    expect(job!.status).toBe("RUNNING");

    // Simulate the worker dying mid-run: lock predates the timeout window.
    await db.job.update({
      where: { id: job!.id },
      data: { lockedAt: new Date(Date.now() - 6 * 60_000) },
    });
    expect(await recoverStalledJobs()).toBe(1);

    const row = await db.job.findUnique({ where: { id: job!.id } });
    expect(row!.status).toBe("PENDING");
    // Attempts counted the stalled run — recovery converges to DEAD, not a loop.
    expect(row!.attempts).toBe(1);

    // The recovered job is claimable again and completes.
    const reclaimed = await claimNextJob();
    expect(reclaimed!.id).toBe(job!.id);
    expect(await executeJob(reclaimed!)).toBe("done");
  });

  it("a FRESHLY locked RUNNING row is not recovered", async () => {
    const org = await seedOrg();
    await enqueueTestJob("test.ok", {}, { orgId: org.id });
    await claimNextJob();
    expect(await recoverStalledJobs()).toBe(0);
  });
});

describe("runWorkerTick — one pass drains the due backlog", () => {
  it("executes every due job in one tick and reports the count", async () => {
    const org = await seedOrg();
    for (let i = 1; i <= 3; i++) await enqueueTestJob("test.ok", { n: i }, { orgId: org.id });
    // A future-dated job must NOT run this tick.
    await enqueueTestJob("test.ok", { n: 99 }, { runAt: new Date(Date.now() + 60_000), orgId: org.id });

    const result = await runWorkerTick();
    expect(result.jobs).toBe(3);
    expect(handlers["test.ok"]).toHaveBeenCalledTimes(3);
    // Org-scoped: earlier tests legitimately leave PENDING rows (future-dated
    // never-claim probes) — only THIS org's future-dated job may remain.
    const pending = await db.job.findMany({ where: { status: "PENDING", orgId: org.id } });
    expect(pending).toHaveLength(1); // only the future-dated one
  });

  it("backoff schedule: 5s → 10s → 20s → … capped at 10 minutes", () => {
    expect(backoffDelayMs(1)).toBe(5_000);
    expect(backoffDelayMs(2)).toBe(10_000);
    expect(backoffDelayMs(3)).toBe(20_000);
    expect(backoffDelayMs(4)).toBe(40_000);
    expect(backoffDelayMs(20)).toBe(10 * 60_000);
    expect(backoffDelayMs(100)).toBe(10 * 60_000);
  });
});
