import {
  and,
  eq,
  inArray,
  isNull,
  notExists,
  notInArray,
  sql,
} from "@workspace/db";
import { dataSource, ingestionJob } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { logger } from "@workspace/shared/logger";

import { checkWorkspaceSpendCap } from "../abuse/service";
import { isEmbeddingLive } from "../ai/provider";
import { recordAuditEvent } from "../audit/service";
import {
  getWorkspaceQuotaUsage,
  resolveWorkspaceEntitlements,
} from "../billing/entitlements";
import { isCrawlSource } from "./indexer";

/**
 * Scheduled re-sync of website sources (issue #46). A source with an hourly,
 * daily or weekly `syncSchedule` is read again one interval after its last
 * sync or its last attempt (a failed run counts, so a broken site is not
 * retried every tick). Only websites are re-read: a stored file never changes.
 */
export const SYNC_INTERVAL_MS = {
  hourly: 60 * 60 * 1000,
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
} as const;

type ScheduledSync = keyof typeof SYNC_INTERVAL_MS;

/** At most this many sources are queued per tick (per replica). */
const DEFAULT_BATCH_SIZE = 50;

function isScheduledSync(value: string | null): value is ScheduledSync {
  return value !== null && Object.hasOwn(SYNC_INTERVAL_MS, value);
}

export interface ScheduledSourceFields {
  type: string;
  storagePath: string | null;
  metadata: Record<string, unknown> | null;
  syncSchedule: string | null;
  lastSyncedAt: Date | null;
  createdAt: Date;
}

/**
 * When the scheduler next queues the source, or null if it never does.
 * `lastAttemptAt` is the creation time of its latest ingestion run.
 */
export function nextSyncAt(
  source: ScheduledSourceFields,
  lastAttemptAt?: Date | null,
): Date | null {
  if (!isScheduledSync(source.syncSchedule) || !isCrawlSource(source)) {
    return null;
  }
  const from = Math.max(
    source.createdAt.getTime(),
    source.lastSyncedAt?.getTime() ?? 0,
    lastAttemptAt?.getTime() ?? 0,
  );
  return new Date(from + SYNC_INTERVAL_MS[source.syncSchedule]);
}

export interface SourceScheduleDependencies {
  /** Whether the workspace may start billable runs now. */
  isWorkspaceAllowed?: (workspaceId: string) => Promise<boolean>;
}

export interface SourceScheduleOptions extends SourceScheduleDependencies {
  workspaceId?: string;
  now?: Date;
  batchSize?: number;
}

export interface SourceScheduleResult {
  enqueued: number;
  /**
   * Due sources seen and left for a later tick: spend cap or plan limits
   * reached. Once a workspace is refused, its other sources are not counted.
   */
  skipped: number;
}

/**
 * Spend cap (only while embeddings are billed, as on a manual re-sync) and
 * plan entitlements: a workspace above its plan's storage (e.g. after a
 * downgrade) gets no automatic runs.
 */
export async function isWorkspaceAllowedToResync(
  workspaceId: string,
): Promise<boolean> {
  if (isEmbeddingLive()) {
    const spend = await checkWorkspaceSpendCap(workspaceId);
    if (!spend.allowed) return false;
  }
  const [{ limits }, usage] = await Promise.all([
    resolveWorkspaceEntitlements(workspaceId),
    getWorkspaceQuotaUsage(workspaceId),
  ]);
  return usage.storageBytesUsed <= limits.maxStorageBytes;
}

/**
 * One scheduler tick: queues an ingestion job for each due website source.
 * Rows are locked with SKIP LOCKED, and a source with a queued or running job
 * is never due, so replicas ticking together queue each source once.
 * Refused workspaces are left out of the next page, so their due sources
 * cannot fill every batch and starve allowed workspaces.
 */
export async function enqueueDueSourceResyncs(
  options: SourceScheduleOptions = {},
): Promise<SourceScheduleResult> {
  const now = options.now ?? new Date();
  const isAllowed = options.isWorkspaceAllowed ?? isWorkspaceAllowedToResync;
  const nowSql = sql`${now.toISOString()}::timestamp`;
  const lastAttemptSql = sql`(select max(${ingestionJob.createdAt}) from ${ingestionJob} where ${ingestionJob.sourceId} = ${dataSource.id})`;
  const intervalSql = sql`(case ${dataSource.syncSchedule}
    when 'hourly' then ${SYNC_INTERVAL_MS.hourly / 1000}
    when 'daily' then ${SYNC_INTERVAL_MS.daily / 1000}
    else ${SYNC_INTERVAL_MS.weekly / 1000} end)::float8`;

  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;

  return db.transaction(async (tx) => {
    const allowed = new Map<string, boolean>();
    const denied: string[] = [];
    let enqueued = 0;
    let skipped = 0;

    // Each page either queues a source or refuses a new workspace (queued
    // sources drop out through the active-job check), so this ends.
    while (enqueued < batchSize) {
      const due = await tx
        .select({
          id: dataSource.id,
          workspaceId: dataSource.workspaceId,
          status: dataSource.status,
          contentHash: dataSource.contentHash,
        })
        .from(dataSource)
        .where(
          and(
            inArray(dataSource.syncSchedule, ["hourly", "daily", "weekly"]),
            inArray(dataSource.status, ["ready", "failed"]),
            eq(dataSource.type, "url"),
            isNull(dataSource.storagePath),
            sql`${dataSource.metadata}->>'seedUrl' is not null`,
            options.workspaceId
              ? eq(dataSource.workspaceId, options.workspaceId)
              : undefined,
            denied.length > 0
              ? notInArray(dataSource.workspaceId, denied)
              : undefined,
            notExists(
              tx
                .select({ id: ingestionJob.id })
                .from(ingestionJob)
                .where(
                  and(
                    eq(ingestionJob.sourceId, dataSource.id),
                    inArray(ingestionJob.status, ["queued", "processing"]),
                  ),
                ),
            ),
            sql`greatest(${dataSource.createdAt}, ${dataSource.lastSyncedAt}, ${lastAttemptSql}) + make_interval(secs => ${intervalSql}) <= ${nowSql}`,
          ),
        )
        .orderBy(dataSource.id)
        .limit(batchSize - enqueued)
        .for("update", { of: dataSource, skipLocked: true });
      if (due.length === 0) break;

      for (const source of due) {
        let isAllowedNow = allowed.get(source.workspaceId);
        if (isAllowedNow === undefined) {
          try {
            isAllowedNow = await isAllowed(source.workspaceId);
          } catch (error) {
            logger.error(
              { errorName: error instanceof Error ? error.name : "Error" },
              "Scheduled re-sync check failed",
            );
            isAllowedNow = false;
          }
          allowed.set(source.workspaceId, isAllowedNow);
          if (!isAllowedNow) denied.push(source.workspaceId);
        }
        if (!isAllowedNow) {
          skipped += 1;
          continue;
        }

        const [job] = await tx
          .insert(ingestionJob)
          .values({
            workspaceId: source.workspaceId,
            sourceId: source.id,
            idempotencyKey: `${source.id}:${source.contentHash}`,
            status: "queued",
            attempts: 0,
          })
          .returning({ id: ingestionJob.id });
        if (!job) throw new Error("Ingestion job was not created");

        // A ready source keeps serving its chunks until the new run replaces them.
        if (source.status !== "ready") {
          await tx
            .update(dataSource)
            .set({ status: "pending" })
            .where(eq(dataSource.id, source.id));
        }

        await recordAuditEvent(
          {
            workspaceId: source.workspaceId,
            actorType: "system",
            action: "knowledge.job_enqueued",
            resourceType: "data_source",
            resourceId: source.id,
            diff: { jobId: job.id, trigger: "schedule" },
          },
          tx,
        );
        enqueued += 1;
      }
    }

    return { enqueued, skipped };
  });
}
