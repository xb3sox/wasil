import { createHash } from "node:crypto";

import { and, desc, eq, inArray, sql } from "@workspace/db";
import { agent, dataSource, ingestionJob } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { generateId, HttpException } from "@workspace/shared/utils";

import { assertWorkspaceSpendCap } from "../../abuse/service";
import { isEmbeddingLive } from "../../ai/provider";
import { recordAuditEvent } from "../../audit/service";
import {
  assertWorkspaceStorageQuota,
  resolveWorkspaceEntitlements,
} from "../../billing/entitlements";
import { agentEmbeddingModel } from "../../knowledge/indexer";
import {
  hasRoomForSourceRun,
  insertActiveSourceJob,
} from "../../knowledge/schedule";
import { isSallaConnected, sallaSourceCondition } from "./connection";
import { SALLA_SOURCE_INTEGRATION } from "./service";

import type { AuditTx } from "../../audit/service";

/**
 * The store catalog as an agent's knowledge source (issue #99). One source
 * per agent; syncing again re-reads the store into the same source. The
 * worker reads it (see `readSallaCatalogSource`), and the scheduler reads
 * it again daily on plans with scheduled re-sync.
 */

/**
 * How often a new synced store is read again on plans with scheduled
 * re-sync; on the others it is re-read by hand (as a website would be).
 */
export const SALLA_SYNC_SCHEDULE = "daily";
/** Shown until the first reading names the source by the store's address. */
const PLACEHOLDER_NAME = "Salla store";

export interface QueuedSallaSync {
  jobId: string;
  sourceId: string;
  status: "queued";
}

async function activeJobId(sourceId: string): Promise<string | undefined> {
  const [active] = await db
    .select({ id: ingestionJob.id })
    .from(ingestionJob)
    .where(
      and(
        eq(ingestionJob.sourceId, sourceId),
        inArray(ingestionJob.status, ["queued", "processing"]),
      ),
    )
    .limit(1);
  return active?.id;
}

async function findSallaSourceId(
  workspaceId: string,
  agentId: string,
): Promise<string | undefined> {
  const [source] = await db
    .select({ id: dataSource.id })
    .from(dataSource)
    .where(
      and(sallaSourceCondition(workspaceId), eq(dataSource.agentId, agentId)),
    )
    .limit(1);
  return source?.id;
}

/**
 * Queues a sync of the workspace's store into the agent's knowledge,
 * creating the agent's Salla source the first time. A sync already queued
 * or running is answered as is (a retried click never queues twice).
 */
export async function queueSallaCatalogSync(input: {
  workspaceId: string;
  agentId: string;
  userId: string;
  auditMeta: { ipAddress: string | null; userAgent: string | null };
}): Promise<QueuedSallaSync> {
  const { workspaceId, agentId } = input;
  const [found] = await db
    .select({ id: agent.id })
    .from(agent)
    .where(and(eq(agent.id, agentId), eq(agent.workspaceId, workspaceId)))
    .limit(1);
  if (!found) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.not_found",
      message: "Agent not found",
    });
  }
  if (!(await isSallaConnected(workspaceId))) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "salla.not_connected",
      message: "Salla is not connected for this workspace",
    });
  }

  const existingId = await findSallaSourceId(workspaceId, agentId);
  const running = existingId ? await activeJobId(existingId) : undefined;
  if (existingId && running) {
    return { jobId: running, sourceId: existingId, status: "queued" };
  }

  if (isEmbeddingLive()) {
    await assertWorkspaceSpendCap({
      workspaceId,
      agentId,
      channel: "knowledge_salla",
    });
  }
  // Fail fast with 402 if workspace storage is already at/above quota.
  await assertWorkspaceStorageQuota(workspaceId, 1);
  const { limits } = await resolveWorkspaceEntitlements(workspaceId);

  return db.transaction(async (tx) => {
    // One source-adding request per agent at a time (as the knowledge
    // routes), so parallel syncs cannot add two Salla sources.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${`knowledge-sources:${agentId}`}))`,
    );
    const sources = await tx
      .select({
        id: dataSource.id,
        status: dataSource.status,
        contentHash: dataSource.contentHash,
        integration: sql<string | null>`${dataSource.metadata}->>'integration'`,
      })
      .from(dataSource)
      .where(
        and(
          eq(dataSource.workspaceId, workspaceId),
          eq(dataSource.agentId, agentId),
        ),
      );
    let source = sources.find(
      (row) => row.integration === SALLA_SOURCE_INTEGRATION,
    );
    if (!source) {
      if (sources.length >= limits.maxSourcesPerAgent) {
        throw new HttpException(HttpStatusCode.BAD_REQUEST, {
          code: "knowledge.source_limit_reached",
          message: `Maximum ${limits.maxSourcesPerAgent} sources per agent for current plan`,
        });
      }
      const id = generateId();
      const contentHash = createHash("sha256")
        .update(`${workspaceId}:${id}:${SALLA_SOURCE_INTEGRATION}`)
        .digest("hex");
      const inheritedModel = await agentEmbeddingModel(workspaceId, agentId);
      await tx.insert(dataSource).values({
        id,
        workspaceId,
        agentId,
        type: "url",
        name: PLACEHOLDER_NAME,
        status: "pending",
        ...(inheritedModel ? { embeddingModel: inheritedModel } : {}),
        contentHash,
        syncSchedule: limits.allowScheduledResync
          ? SALLA_SYNC_SCHEDULE
          : "manual",
        metadata: {
          contentType: "text/markdown",
          integration: SALLA_SOURCE_INTEGRATION,
        },
      });
      source = { id, status: "pending", contentHash, integration: null };
    }

    const job = await insertActiveSourceJob(tx, {
      workspaceId,
      sourceId: source.id,
      type: "crawl",
      idempotencyKey: `${source.id}:${source.contentHash}`,
    });
    if (!job) {
      // A run committed since the check above: answer with it.
      const queuedId = await activeJobId(source.id);
      if (queuedId) {
        return { jobId: queuedId, sourceId: source.id, status: "queued" };
      }
      throw new HttpException(HttpStatusCode.CONFLICT, {
        code: "knowledge.already_indexing",
        message: "Source already has an active ingestion job",
      });
    }
    // A ready source keeps serving its chunks until the new run replaces them.
    if (source.status !== "ready") {
      await tx
        .update(dataSource)
        .set({ status: "pending" })
        .where(eq(dataSource.id, source.id));
    }
    await recordAuditEvent(
      {
        workspaceId,
        actorType: "user",
        actorId: input.userId,
        action: "knowledge.job_enqueued",
        resourceType: "data_source",
        resourceId: source.id,
        ...input.auditMeta,
        diff: { jobId: job.id, integration: SALLA_SOURCE_INTEGRATION },
      },
      tx,
    );
    return { jobId: job.id, sourceId: source.id, status: "queued" };
  });
}

/** Product changes that can hide, remove or change what the agent offers. */
const PRODUCT_EVENTS = new Set([
  "product.updated",
  "product.status.updated",
  "product.deleted",
]);

export function isSallaProductEventName(event: string): boolean {
  return PRODUCT_EVENTS.has(event);
}

/**
 * A product change waits this long before the store is read again, so a
 * burst of changes (a bulk edit) is read once.
 */
export const SALLA_PRODUCT_RESYNC_DELAY_MS = 2 * 60 * 1000;

/**
 * After Salla reports a product change (hidden, deleted or edited): queues
 * a re-read of the workspace's synced stores, so the agent stops offering
 * what the store no longer sells. A source with a run already queued or
 * running is left as is; that run reads the change. On every plan (a
 * hidden product must not stay in the agent's answers), within the spend
 * cap and storage, as a manual sync. Runs in the webhook's transaction,
 * which holds the store's marker. Returns how many runs it queued.
 */
export async function queueSallaProductResync(
  tx: AuditTx,
  workspaceId: string,
): Promise<number> {
  const sources = await tx
    .select({
      id: dataSource.id,
      status: dataSource.status,
      contentHash: dataSource.contentHash,
    })
    .from(dataSource)
    .where(sallaSourceCondition(workspaceId));
  const active = sources.length
    ? await tx
        .select({ sourceId: ingestionJob.sourceId })
        .from(ingestionJob)
        .where(
          and(
            inArray(
              ingestionJob.sourceId,
              sources.map((source) => source.id),
            ),
            inArray(ingestionJob.status, ["queued", "processing"]),
          ),
        )
    : [];
  const busy = new Set(active.map((job) => job.sourceId));
  const idle = sources.filter((source) => !busy.has(source.id));
  if (idle.length === 0) return 0;
  const { limits } = await resolveWorkspaceEntitlements(workspaceId);
  if (!(await hasRoomForSourceRun(workspaceId, limits))) return 0;

  const nextAttemptAt = new Date(Date.now() + SALLA_PRODUCT_RESYNC_DELAY_MS);
  let queued = 0;
  for (const source of idle) {
    const job = await insertActiveSourceJob(tx, {
      workspaceId,
      sourceId: source.id,
      type: "crawl",
      idempotencyKey: `${source.id}:${source.contentHash}`,
      nextAttemptAt,
    });
    // A run was queued since the check above: it reads the change.
    if (!job) continue;
    // A ready source keeps serving its chunks until the new run replaces them.
    if (source.status !== "ready") {
      await tx
        .update(dataSource)
        .set({ status: "pending" })
        .where(eq(dataSource.id, source.id));
    }
    await recordAuditEvent(
      {
        workspaceId,
        actorType: "webhook",
        action: "knowledge.job_enqueued",
        resourceType: "data_source",
        resourceId: source.id,
        diff: { jobId: job.id, trigger: "salla_product" },
      },
      tx,
    );
    queued += 1;
  }
  return queued;
}

/** The workspace's synced stores, one per agent, for the dashboard card. */
export async function listSallaSources(workspaceId: string) {
  const rows = await db
    .select({
      id: dataSource.id,
      agentId: dataSource.agentId,
      agentName: agent.name,
      status: dataSource.status,
      lastSyncedAt: dataSource.lastSyncedAt,
      syncSchedule: dataSource.syncSchedule,
      totalChunks: dataSource.totalChunks,
      productsCount: sql<
        string | null
      >`${dataSource.metadata}->>'productsCount'`,
    })
    .from(dataSource)
    .innerJoin(
      agent,
      and(eq(agent.id, dataSource.agentId), eq(agent.workspaceId, workspaceId)),
    )
    .where(sallaSourceCondition(workspaceId))
    .orderBy(desc(dataSource.createdAt));
  const jobs = rows.length
    ? await db
        .select({
          sourceId: ingestionJob.sourceId,
          status: ingestionJob.status,
        })
        .from(ingestionJob)
        .where(
          and(
            eq(ingestionJob.workspaceId, workspaceId),
            inArray(
              ingestionJob.sourceId,
              rows.map((row) => row.id),
            ),
            inArray(ingestionJob.status, ["queued", "processing"]),
          ),
        )
    : [];
  const syncing = new Set(jobs.map((job) => job.sourceId));
  return rows.map(({ productsCount, ...row }) => ({
    ...row,
    productsCount: productsCount === null ? null : Number(productsCount),
    isSyncing: syncing.has(row.id),
  }));
}
