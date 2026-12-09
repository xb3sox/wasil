import {
  and,
  eq,
  inArray,
  isNull,
  notExists,
  notInArray,
  or,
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
import { SALLA_SOURCE_INTEGRATION } from "../integrations/salla/service";
import { isRemoteSource } from "./indexer";

/**
 * Scheduled re-sync of website sources (issue #46) and synced Salla stores
 * (issue #99). A source with an hourly, daily or weekly `syncSchedule` is
 * read again one interval after its last sync or its last attempt (a failed
 * run counts, so a broken site is not retried every tick). Only remote
 * sources are re-read: a stored file never changes.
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
  if (!isScheduledSync(source.syncSchedule) || !isRemoteSource(source)) {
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

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface ActiveSourceJobValues {
  workspaceId: string;
  sourceId: string;
  idempotencyKey: string;
  type?: (typeof ingestionJob.$inferInsert)["type"];
  payload?: Record<string, unknown> | null;
  /** Not claimed before this (a debounced run). */
  nextAttemptAt?: Date | null;
}

/**
 * Queues a run for a source unless one is already queued or running. The
 * partial unique index `ingestion_job_one_active_per_source_idx` is the guard:
 * a conflicting insert is skipped, not raised, so a caller that lost a race
 * (or forgot its own active-job check) reads `null` as "already queued".
 */
export async function insertActiveSourceJob(
  executor: typeof db | Transaction,
  values: ActiveSourceJobValues,
): Promise<{ id: string } | null> {
  const [job] = await executor
    .insert(ingestionJob)
    .values({ ...values, status: "queued", attempts: 0 })
    .onConflictDoNothing({
      target: ingestionJob.sourceId,
      where: sql`status in ('queued', 'processing')`,
    })
    .returning({ id: ingestionJob.id });
  return job ?? null;
}

/**
 * Plan entitlements, then the spend cap (only while embeddings are billed, as
 * on a manual re-sync). Scheduled re-sync is premium or higher, so a plan
 * without it (e.g. after a downgrade) keeps its schedule but gets no runs. A
 * workspace at or above its plan's storage gets none either, as a manual
 * crawl is refused there too.
 */
export async function isWorkspaceAllowedToResync(
  workspaceId: string,
): Promise<boolean> {
  const { limits } = await resolveWorkspaceEntitlements(workspaceId);
  if (!limits.allowScheduledResync) return false;
  return hasRoomForSourceRun(workspaceId, limits);
}

/**
 * What any run nobody started by hand needs: the spend cap (only while
 * embeddings are billed) and storage below the plan's.
 */
export async function hasRoomForSourceRun(
  workspaceId: string,
  limits: { maxStorageBytes: number },
): Promise<boolean> {
  if (isEmbeddingLive()) {
    const spend = await checkWorkspaceSpendCap(workspaceId);
    if (!spend.allowed) return false;
  }
  const usage = await getWorkspaceQuotaUsage(workspaceId);
  return usage.storageBytesUsed < limits.maxStorageBytes;
}

const SCHEDULED_SYNCS: ScheduledSync[] = ["hourly", "daily", "weekly"];

function dueSourceCondition(now: Date) {
  const nowSql = sql`${now.toISOString()}::timestamp`;
  const lastAttemptSql = sql`(select max(${ingestionJob.createdAt}) from ${ingestionJob} where ${ingestionJob.sourceId} = ${dataSource.id})`;
  const intervalSql = sql`(case ${dataSource.syncSchedule}
    when 'hourly' then ${SYNC_INTERVAL_MS.hourly / 1000}
    when 'daily' then ${SYNC_INTERVAL_MS.daily / 1000}
    else ${SYNC_INTERVAL_MS.weekly / 1000} end)::float8`;
  return and(
    inArray(dataSource.syncSchedule, SCHEDULED_SYNCS),
    inArray(dataSource.status, ["ready", "failed"]),
    eq(dataSource.type, "url"),
    isNull(dataSource.storagePath),
    // isRemoteSource: a website, or a store synced from Salla.
    or(
      sql`${dataSource.metadata}->>'seedUrl' is not null`,
      sql`${dataSource.metadata}->>'integration' = ${SALLA_SOURCE_INTEGRATION}`,
    ),
    notExists(
      db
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
  );
}

/**
 * Queues one due source in its own short transaction. The row lock is taken
 * with SKIP LOCKED, then the active-job check runs again as a new statement:
 * under READ COMMITTED it sees a run another replica or a manual re-sync
 * committed after this tick's scan, which the locking query's snapshot cannot.
 */
async function queueDueSource(sourceId: string, now: Date): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [source] = await tx
      .select({
        id: dataSource.id,
        workspaceId: dataSource.workspaceId,
        status: dataSource.status,
        contentHash: dataSource.contentHash,
      })
      .from(dataSource)
      .where(and(eq(dataSource.id, sourceId), dueSourceCondition(now)))
      .for("update", { of: dataSource, skipLocked: true });
    if (!source) return false;

    const [activeJob] = await tx
      .select({ id: ingestionJob.id })
      .from(ingestionJob)
      .where(
        and(
          eq(ingestionJob.sourceId, source.id),
          inArray(ingestionJob.status, ["queued", "processing"]),
        ),
      )
      .limit(1);
    if (activeJob) return false;

    const job = await insertActiveSourceJob(tx, {
      workspaceId: source.workspaceId,
      sourceId: source.id,
      idempotencyKey: `${source.id}:${source.contentHash}`,
    });
    // Another run was queued since the check above: already queued.
    if (!job) return false;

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
    return true;
  });
}

/**
 * One scheduler tick: queues an ingestion job for each due remote source.
 * Due sources are read without locks; each is then queued in its own short
 * transaction (see queueDueSource), so replicas and manual re-syncs queue a
 * source once and user actions never wait on a whole tick. Workspace checks
 * run outside any row lock. Refused workspaces are left out of the next page,
 * so their due sources cannot fill every batch and starve allowed workspaces.
 */
export async function enqueueDueSourceResyncs(
  options: SourceScheduleOptions = {},
): Promise<SourceScheduleResult> {
  const now = options.now ?? new Date();
  const isAllowed = options.isWorkspaceAllowed ?? isWorkspaceAllowedToResync;
  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;

  const allowed = new Map<string, boolean>();
  const denied: string[] = [];
  const seen: string[] = [];
  let enqueued = 0;
  let skipped = 0;

  // Each page holds only sources not seen yet in this tick, so this ends.
  while (enqueued < batchSize) {
    const due = await db
      .select({ id: dataSource.id, workspaceId: dataSource.workspaceId })
      .from(dataSource)
      .where(
        and(
          dueSourceCondition(now),
          options.workspaceId
            ? eq(dataSource.workspaceId, options.workspaceId)
            : undefined,
          denied.length > 0
            ? notInArray(dataSource.workspaceId, denied)
            : undefined,
          seen.length > 0 ? notInArray(dataSource.id, seen) : undefined,
        ),
      )
      .orderBy(dataSource.id)
      .limit(batchSize - enqueued);
    if (due.length === 0) break;

    for (const source of due) {
      seen.push(source.id);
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
      if (await queueDueSource(source.id, now)) enqueued += 1;
    }
  }

  return { enqueued, skipped };
}
