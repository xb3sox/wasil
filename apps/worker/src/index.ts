import {
  processNextWhatsAppSendJob,
  sweepWhatsAppOutbox,
} from "@workspace/api/whatsapp-outbox";
import { claimAndProcessNextJob } from "@workspace/api/worker";
import { and, eq, gte, inArray, lt } from "@workspace/db";
import { dataSource, ingestionJob } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { logger } from "@workspace/shared/logger";

import type {
  WhatsAppOutboxDependencies,
  WhatsAppSendOutcome,
} from "@workspace/api/whatsapp-outbox";
import type {
  IndexerDependencies,
  IngestionOutcome,
} from "@workspace/api/worker";

const MAX_ATTEMPTS = 3;
const DEFAULT_STALE_AFTER_MS = 15 * 60 * 1000;
const DEFAULT_POLL_INTERVAL_MS = 2_000;
const DEFAULT_MAX_RSS_MB = 512;
const DEFAULT_OUTBOX_SWEEP_INTERVAL_MS = 60_000;

export interface EnqueueIngestionJobInput {
  workspaceId: string;
  sourceId: string;
  idempotencyKey: string;
}

export interface JobQueueOptions {
  workspaceId?: string;
}

export interface IJobQueue {
  enqueue(input: EnqueueIngestionJobInput): Promise<{ jobId: string }>;
  claimAndProcessNext(
    deps?: IndexerDependencies,
    options?: JobQueueOptions,
  ): Promise<IngestionOutcome | null>;
  reapStaleJobs(
    staleAfterMs?: number,
    options?: JobQueueOptions,
  ): Promise<{ requeued: number; failed: number }>;
}

export async function reapStaleIngestionJobs(
  staleAfterMs = DEFAULT_STALE_AFTER_MS,
  options: JobQueueOptions = {},
): Promise<{ requeued: number; failed: number }> {
  const cutoff = new Date(Date.now() - staleAfterMs);
  const workspaceCond = options.workspaceId
    ? eq(ingestionJob.workspaceId, options.workspaceId)
    : undefined;
  const sourceWorkspaceCond = options.workspaceId
    ? eq(dataSource.workspaceId, options.workspaceId)
    : undefined;

  return db.transaction(async (tx) => {
    const requeuedRows = await tx
      .update(ingestionJob)
      .set({
        status: "queued",
        startedAt: null,
        errorMessage: "Requeued after stale processing timeout",
      })
      .where(
        and(
          eq(ingestionJob.status, "processing"),
          lt(ingestionJob.startedAt, cutoff),
          lt(ingestionJob.attempts, MAX_ATTEMPTS),
          workspaceCond,
        ),
      )
      .returning({ id: ingestionJob.id, sourceId: ingestionJob.sourceId });

    const requeuedSourceIds = requeuedRows.map((r) => r.sourceId);
    if (requeuedSourceIds.length > 0) {
      await tx
        .update(dataSource)
        .set({ status: "pending" })
        .where(
          and(
            inArray(dataSource.id, requeuedSourceIds),
            eq(dataSource.status, "indexing"),
            sourceWorkspaceCond,
          ),
        );
    }

    const failedRows = await tx
      .update(ingestionJob)
      .set({
        status: "failed",
        completedAt: new Date(),
        errorMessage:
          "Exceeded maximum attempts after stale processing timeout",
      })
      .where(
        and(
          eq(ingestionJob.status, "processing"),
          lt(ingestionJob.startedAt, cutoff),
          gte(ingestionJob.attempts, MAX_ATTEMPTS),
          workspaceCond,
        ),
      )
      .returning({ id: ingestionJob.id, sourceId: ingestionJob.sourceId });

    const failedSourceIds = failedRows.map((r) => r.sourceId);
    if (failedSourceIds.length > 0) {
      await tx
        .update(dataSource)
        .set({ status: "failed" })
        .where(
          and(
            inArray(dataSource.id, failedSourceIds),
            inArray(dataSource.status, ["pending", "indexing"]),
            sourceWorkspaceCond,
          ),
        );
    }

    return {
      requeued: requeuedRows.length,
      failed: failedRows.length,
    };
  });
}

export function createPostgresJobQueue(): IJobQueue {
  return {
    async enqueue(input: EnqueueIngestionJobInput): Promise<{ jobId: string }> {
      const [row] = await db
        .insert(ingestionJob)
        .values({
          workspaceId: input.workspaceId,
          sourceId: input.sourceId,
          idempotencyKey: input.idempotencyKey,
          status: "queued",
          attempts: 0,
        })
        .returning({ id: ingestionJob.id });

      if (!row) {
        throw new Error("Failed to enqueue ingestion job");
      }

      return { jobId: row.id };
    },

    async claimAndProcessNext(
      deps: IndexerDependencies = {},
      options: JobQueueOptions = {},
    ): Promise<IngestionOutcome | null> {
      return claimAndProcessNextJob(deps, options);
    },

    async reapStaleJobs(
      staleAfterMs = DEFAULT_STALE_AFTER_MS,
      options: JobQueueOptions = {},
    ): Promise<{ requeued: number; failed: number }> {
      return reapStaleIngestionJobs(staleAfterMs, options);
    },
  };
}

export async function runWorkerTick(
  deps: IndexerDependencies = {},
  staleAfterMs = DEFAULT_STALE_AFTER_MS,
  options: JobQueueOptions = {},
): Promise<{
  outcome: IngestionOutcome | null;
  reaped: { requeued: number; failed: number };
}> {
  const reaped = await reapStaleIngestionJobs(staleAfterMs, options);
  const outcome = await claimAndProcessNextJob(deps, options);
  return { outcome, reaped };
}

/** Sends at most one due WhatsApp message. */
export function runWhatsAppOutboxTick(
  deps: WhatsAppOutboxDependencies = {},
  options: JobQueueOptions = {},
): Promise<WhatsAppSendOutcome | null> {
  return processNextWhatsAppSendJob(deps, options);
}

/** Driver errors embed query parameters (phone numbers, message text). */
function safeErrorSummary(error: unknown): { errorName: string } {
  return { errorName: error instanceof Error ? error.name : "Error" };
}

/** Outbox backfill + unconfirmed-send sweep; failures are logged only. */
async function sweepOutboxSafely(options: JobQueueOptions): Promise<void> {
  try {
    const swept = await sweepWhatsAppOutbox(options);
    if (swept.enqueued + swept.expired + swept.unconfirmed > 0) {
      logger.info(swept, "WhatsApp outbox swept");
    }
  } catch (error) {
    logger.error(safeErrorSummary(error), "WhatsApp outbox sweep failed");
  }
}

function waitWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface WorkerLoopOptions {
  pollIntervalMs?: number;
  staleAfterMs?: number;
  maxRssMb?: number;
  maxIterations?: number;
  workspaceId?: string;
  signal?: AbortSignal;
  deps?: IndexerDependencies;
  whatsappDeps?: WhatsAppOutboxDependencies;
  outboxSweepIntervalMs?: number;
}

/**
 * Ingestion and the WhatsApp outbox run as two independent loops in one
 * process, so slow or failing indexing never delays outbound replies.
 */
export async function startWorkerLoop(
  options: WorkerLoopOptions = {},
): Promise<{ processedCount: number }> {
  const [ingested, sent] = await Promise.all([
    runIngestionLoop(options),
    runWhatsAppOutboxLoop(options),
  ]);
  return { processedCount: ingested + sent };
}

async function runIngestionLoop(options: WorkerLoopOptions): Promise<number> {
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const staleAfterMs = options.staleAfterMs ?? DEFAULT_STALE_AFTER_MS;
  const maxRssMb = options.maxRssMb ?? DEFAULT_MAX_RSS_MB;

  let processedCount = 0;
  let iterations = 0;

  while (!options.signal?.aborted) {
    if (
      options.maxIterations !== undefined &&
      iterations >= options.maxIterations
    ) {
      break;
    }
    iterations += 1;

    const rssMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
    if (rssMb > maxRssMb) {
      logger.error(
        { rssMb, maxRssMb },
        "Ingestion worker RSS exceeded configured budget; pausing poll interval",
      );
      await waitWithSignal(pollIntervalMs * 2, options.signal);
      continue;
    }

    try {
      const { outcome } = await runWorkerTick(options.deps, staleAfterMs, {
        workspaceId: options.workspaceId,
      });
      if (outcome) {
        processedCount += 1;
        continue;
      }
    } catch (error) {
      logger.error({ error }, "Ingestion worker tick failed");
    }

    await waitWithSignal(pollIntervalMs, options.signal);
  }

  return processedCount;
}

async function runWhatsAppOutboxLoop(
  options: WorkerLoopOptions,
): Promise<number> {
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const sweepIntervalMs =
    options.outboxSweepIntervalMs ?? DEFAULT_OUTBOX_SWEEP_INTERVAL_MS;
  const scope = { workspaceId: options.workspaceId };
  // First sweep at start: backfills messages left pending before a deploy.
  let lastSweepAt = Number.NEGATIVE_INFINITY;
  let processedCount = 0;
  let iterations = 0;

  while (!options.signal?.aborted) {
    if (
      options.maxIterations !== undefined &&
      iterations >= options.maxIterations
    ) {
      break;
    }
    iterations += 1;

    if (Date.now() - lastSweepAt >= sweepIntervalMs) {
      lastSweepAt = Date.now();
      await sweepOutboxSafely(scope);
    }

    try {
      if (await runWhatsAppOutboxTick(options.whatsappDeps, scope)) {
        processedCount += 1;
        continue;
      }
    } catch (error) {
      logger.error(safeErrorSummary(error), "WhatsApp send job failed");
    }

    await waitWithSignal(pollIntervalMs, options.signal);
  }

  return processedCount;
}
