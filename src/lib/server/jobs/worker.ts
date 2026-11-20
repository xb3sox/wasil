import "server-only";
import { randomBytes } from "node:crypto";
import type { Job } from "@prisma/client";
import { db } from "@/lib/db";
import { logError, logInfo, logWarn } from "../logger";
import { JOB_HANDLERS } from "./handlers";
import { PermanentJobError } from "./types";
import { setWorkerPoke } from "./poke";
import { dispatchDueOutboxEvents } from "../outbox";

/**
 * ISSUE-126 (D38) — the queue worker.
 *
 * One in-process poller (booted from instrumentation.ts) with a debounced
 * poke channel so enqueues execute within ~50ms instead of waiting a full
 * poll interval (WhatsApp answer latency stays near the pre-126 after()
 * behavior). Every tick:
 *   1. recover stalled RUNNING rows (visibility timeout — a crashed run
 *      returns to PENDING; attempts already counted it, so repeated crashes
 *      converge to DEAD),
 *   2. claim + execute due jobs one at a time, FIFO by monotonic id,
 *   3. drain due outbox events (webhook dispatch, see outbox.ts).
 *
 * Claiming is an optimistic transaction: read PENDING+due → conditional
 * updateMany(WHERE status=PENDING) → count check. SQLite serializes writers;
 * the same shape is portable to PostgreSQL (D31 path: SKIP LOCKED), which is
 * why the claim is NOT a raw UPDATE…RETURNING. Swapping to Redis/BullMQ
 * later means re-implementing claimNextJob + the tick loop only — enqueue
 * and handler contracts stay untouched.
 */

const WORKER_ID = `w_${process.pid}_${randomBytes(3).toString("hex")}`;
const TICK_INTERVAL_MS = 3_000;
const JOBS_PER_TICK = 25;
const OUTBOX_PER_TICK = 20;
const VISIBILITY_TIMEOUT_MS = 5 * 60_000; // stalled RUNNING → PENDING
const BACKOFF_BASE_MS = 5_000;
const BACKOFF_CAP_MS = 10 * 60_000;
const LAST_ERROR_MAX = 500;

/** Retry delay after attempt N fails: 5s, 10s, 20s, 40s… capped at 10min. */
export function backoffDelayMs(attempts: number): number {
  return Math.min(BACKOFF_BASE_MS * 2 ** Math.max(0, attempts - 1), BACKOFF_CAP_MS);
}

function clipError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.length > LAST_ERROR_MAX ? `${message.slice(0, LAST_ERROR_MAX)}…` : message;
}

// ───────────────────────── Claim / execute / recover ─────────────────────────

/**
 * Atomically claims the next due job (FIFO by monotonic id) or returns null.
 * The conditional updateMany re-checks PENDING so a concurrent claimer that
 * flipped the row first wins and this call loses cleanly — never executes
 * the same job twice from one row state.
 */
export async function claimNextJob(): Promise<Job | null> {
  const now = new Date();
  return db.$transaction(async (tx) => {
    const due = await tx.job.findFirst({
      where: { status: "PENDING", runAt: { lte: now } },
      orderBy: { id: "asc" },
    });
    if (!due) return null;
    const claim = await tx.job.updateMany({
      where: { id: due.id, status: "PENDING" },
      data: { status: "RUNNING", lockedAt: now, lockedBy: WORKER_ID, attempts: { increment: 1 } },
    });
    if (claim.count !== 1) return null; // lost the race — next tick retries
    return {
      ...due,
      status: "RUNNING",
      attempts: due.attempts + 1,
      lockedAt: now,
      lockedBy: WORKER_ID,
    } satisfies Job;
  });
}

export type ExecuteOutcome = "done" | "retry" | "dead";

/**
 * Runs a claimed job's handler and settles the row: DONE on success, PENDING
 * with backoff on a transient failure, DEAD on permanent failure or when the
 * attempt budget is exhausted. The job row passed in must already be RUNNING
 * with attempts incremented (claimNextJob's contract).
 */
export async function executeJob(job: Job): Promise<ExecuteOutcome> {
  try {
    const handler = JOB_HANDLERS[job.type];
    if (!handler) {
      throw new PermanentJobError(`no handler registered for job type "${job.type}"`);
    }
    let payload: unknown;
    try {
      payload = JSON.parse(job.payload);
    } catch {
      throw new PermanentJobError("payload is not valid JSON");
    }
    await handler(payload);
    await db.job.update({
      where: { id: job.id },
      data: { status: "DONE", finishedAt: new Date(), lastError: null },
    });
    return "done";
  } catch (err) {
    const permanent = err instanceof PermanentJobError;
    const message = clipError(err);
    if (permanent || job.attempts >= job.maxAttempts) {
      await db.job.update({
        where: { id: job.id },
        data: { status: "DEAD", finishedAt: new Date(), lastError: message },
      });
      logWarn(
        permanent ? "[jobs] job dead-lettered (permanent failure)" : "[jobs] job dead-lettered (max attempts)",
        { id: job.id, type: job.type, attempts: job.attempts, err: message },
      );
      return "dead";
    }
    await db.job.update({
      where: { id: job.id },
      data: {
        status: "PENDING",
        runAt: new Date(Date.now() + backoffDelayMs(job.attempts)),
        lastError: message,
      },
    });
    return "retry";
  }
}

/**
 * Visibility-timeout recovery: RUNNING rows whose lock predates the cutoff
 * belong to runs that died with their process (the tick loop never leaves
 * RUNNING rows behind on a clean exit path). Returning them to PENDING is
 * safe because attempts counted the stalled run — a job that keeps crashing
 * its worker converges to DEAD instead of looping forever.
 */
export async function recoverStalledJobs(): Promise<number> {
  const cutoff = new Date(Date.now() - VISIBILITY_TIMEOUT_MS);
  const res = await db.job.updateMany({
    where: { status: "RUNNING", lockedAt: { lt: cutoff } },
    data: { status: "PENDING" },
  });
  if (res.count > 0) {
    logWarn("[jobs] recovered stalled RUNNING jobs", { count: res.count, workerId: WORKER_ID });
  }
  return res.count;
}

// ───────────────────────── Tick loop / boot ─────────────────────────

let tickRunning = false;

export interface TickResult {
  jobs: number;
  outbox: number;
}

/**
 * One worker pass: recover → claim/execute up to JOBS_PER_TICK due jobs →
 * drain up to OUTBOX_PER_TICK outbox events. Never overlaps itself (the poke
 * channel and the interval share this guard). Exported for integration tests
 * and manual drains.
 */
export async function runWorkerTick(): Promise<TickResult> {
  if (tickRunning) return { jobs: 0, outbox: 0 };
  tickRunning = true;
  let jobs = 0;
  let outbox = 0;
  try {
    await recoverStalledJobs();
    for (let i = 0; i < JOBS_PER_TICK; i++) {
      const job = await claimNextJob();
      if (!job) break;
      jobs++;
      await executeJob(job);
    }
    outbox = await dispatchDueOutboxEvents(OUTBOX_PER_TICK);
  } catch (err) {
    // A tick-level failure (DB hiccup) must never kill the interval — the
    // next tick retries everything idempotently.
    logError("[jobs] worker tick failed", { err });
  } finally {
    tickRunning = false;
  }
  return { jobs, outbox };
}

/**
 * Boots the poller: 3s interval (unref'd — Next owns process lifetime) plus
 * a debounced poke so fresh enqueues run within ~50ms. JOBS_DISABLED=1 is
 * the kill-switch (ops can boot a web-only instance; the poll interval is
 * the backstop for anything the poke misses).
 */
export function startJobWorker(): void {
  if (process.env.JOBS_DISABLED === "1") {
    logInfo("[jobs] worker disabled (JOBS_DISABLED=1)");
    return;
  }
  let pokeTimer: ReturnType<typeof setTimeout> | null = null;
  setWorkerPoke(() => {
    if (pokeTimer) return; // debounced — a burst of enqueues wakes one tick
    pokeTimer = setTimeout(() => {
      pokeTimer = null;
      void runWorkerTick();
    }, 50);
    pokeTimer.unref?.();
  });
  const timer = setInterval(() => void runWorkerTick(), TICK_INTERVAL_MS);
  timer.unref?.();
  // First tick shortly after boot — catches anything queued while down.
  setTimeout(() => void runWorkerTick(), 5_000).unref?.();
  logInfo("[jobs] worker started", { workerId: WORKER_ID, tickMs: TICK_INTERVAL_MS });
}
