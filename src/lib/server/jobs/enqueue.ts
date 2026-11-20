import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { JobType } from "./types";
import { notifyWorker } from "./poke";

/**
 * ISSUE-126 (D38) — enqueue API for the durable job queue.
 *
 * Enqueueing is a single indexed insert (never a network hop), so moving
 * async work behind it shrinks the crash-loss window from the WORK's full
 * duration (up to ~60s of AI generation for a WhatsApp turn) to one local
 * insert. Callers that already hold a transaction pass it via `tx` so the
 * business change and the job land atomically — the transactional half of
 * D38's law (the takeover route does this).
 */

const ID_TS_WIDTH = 9; // base36 of ms-since-epoch — unique until year ~2170
const ID_SEQ_WIDTH = 4; // same-millisecond sequence — preserves FIFO inside a loop

let lastTs = 0;
let seq = 0;

/**
 * Monotonic job id: fixed-width timestamp + in-process counter + randomness.
 * createdAt has only millisecond precision, so jobs enqueued in the same
 * route-loop iteration (a multi-message WhatsApp payload) can TIE — the
 * worker's claim scan orders by id, and a lexicographically monotonic id
 * makes FIFO airtight where createdAt ordering would be a coin flip.
 * Exported for unit tests.
 */
export function monotonicJobId(now = Date.now()): string {
  seq = now <= lastTs ? seq + 1 : 0;
  lastTs = Math.max(lastTs, now);
  return (
    "j" +
    now.toString(36).padStart(ID_TS_WIDTH, "0") +
    seq.toString(36).padStart(ID_SEQ_WIDTH, "0") +
    randomBytes(5).toString("hex")
  );
}

export interface EnqueueJobOpts {
  orgId: string | null;
  type: JobType;
  payload: Record<string, unknown>;
  /** Execution budget before the job dead-letters (default 5). */
  maxAttempts?: number;
  /** First eligibility time (default now) — backoff rewrites this on retry. */
  runAt?: Date;
  /**
   * Enqueue inside the caller's transaction — the business change and the
   * job commit atomically. Without this, a crash between the caller's commit
   * and the insert still loses the job (window: one insert).
   */
  tx?: Prisma.TransactionClient;
}

/** Appends a durable job row and pokes the worker (no-op without one). */
export async function enqueueJob(opts: EnqueueJobOpts): Promise<string> {
  const id = monotonicJobId();
  const client = opts.tx ?? db;
  await client.job.create({
    data: {
      id,
      orgId: opts.orgId,
      type: opts.type,
      payload: JSON.stringify(opts.payload),
      maxAttempts: opts.maxAttempts ?? 5,
      runAt: opts.runAt ?? new Date(),
    },
  });
  notifyWorker();
  return id;
}
