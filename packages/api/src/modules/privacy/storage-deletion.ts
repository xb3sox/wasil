/**
 * Durable deletion of stored objects whose rows are already gone (issue #76).
 *
 * Uploads use it too: a key is queued (due in an hour) before its PUT and
 * dequeued in the transaction that stores its attachment row.
 *
 * The PDPL erase writes one `storage_deletion` row per object in the same
 * transaction that deletes the attachment rows, then deletes the objects
 * right after commit. Whatever is left (storage down, a crash, a versioned
 * bucket) is retried by the worker with backoff, so neither a row pointing
 * at a missing file nor a file outliving its erase can result.
 *
 * Same claim pattern as the appointment notice outbox: a short transaction
 * claims a due row (SKIP LOCKED) and leases it, the storage call runs
 * outside any transaction, and the outcome is written afterwards.
 */
import { and, eq, sql } from "@workspace/db";
import { dbClockUtc, storageDeletion } from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { deleteStoredObject } from "../chat/attachments";

import type { AuditTx } from "../audit/service";
import type { SQL } from "@workspace/db";

/** How long a claimed deletion is leased to the attempt in flight. */
const LEASE_MS = 5 * 60_000;
/** Retry backoff: one minute, doubling, at most six hours. */
const BACKOFF_BASE_MS = 60_000;
const BACKOFF_MAX_MS = 6 * 60 * 60_000;
/** Deletions per sweep pass. */
const SWEEP_BATCH = 50;
/** Rows per queueing INSERT (well under the bind-parameter limit). */
const QUEUE_CHUNK = 1_000;

export interface StorageDeletionDependencies {
  /** Permanently deletes one object; succeeds when it is already gone. */
  deleteObject?: (path: string) => Promise<void>;
}

export interface StorageDeletionResult {
  deleted: number;
  failed: number;
}

const after = (ms: number): SQL =>
  sql`${dbClockUtc()} + make_interval(secs => ${ms / 1000})`;

export function storageDeletionBackoffMs(attempts: number): number {
  return Math.min(
    BACKOFF_BASE_MS * 2 ** Math.max(0, attempts - 1),
    BACKOFF_MAX_MS,
  );
}

/** Queues the objects inside the caller's transaction; returns their ids. */
export async function queueStorageDeletions(
  tx: AuditTx,
  input: { workspaceId: string; receiptId: string; paths: string[] },
): Promise<string[]> {
  const ids: string[] = [];
  // Chunked: one multi-row INSERT binds 3 parameters per row.
  for (let i = 0; i < input.paths.length; i += QUEUE_CHUNK) {
    const rows = await tx
      .insert(storageDeletion)
      .values(
        input.paths.slice(i, i + QUEUE_CHUNK).map((storagePath) => ({
          workspaceId: input.workspaceId,
          receiptId: input.receiptId,
          storagePath,
        })),
      )
      .onConflictDoUpdate({
        // Already queued (an upload's pending entry, an earlier erase): due
        // now, under this erase.
        target: storageDeletion.storagePath,
        set: { nextAttemptAt: dbClockUtc(), receiptId: input.receiptId },
      })
      .returning({ id: storageDeletion.id });
    ids.push(...rows.map((row) => row.id));
  }
  return ids;
}

async function claimNext(filter: SQL | undefined) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: storageDeletion.id,
        storagePath: storageDeletion.storagePath,
        attempts: storageDeletion.attempts,
      })
      .from(storageDeletion)
      .where(
        and(sql`${storageDeletion.nextAttemptAt} <= ${dbClockUtc()}`, filter),
      )
      .orderBy(storageDeletion.nextAttemptAt, storageDeletion.id)
      .limit(1)
      .for("update", { skipLocked: true });
    if (!row) return null;
    await tx
      .update(storageDeletion)
      .set({ attempts: row.attempts + 1, nextAttemptAt: after(LEASE_MS) })
      .where(eq(storageDeletion.id, row.id));
    return { ...row, attempts: row.attempts + 1 };
  });
}

/**
 * Deletes due queued objects (optionally only `ids`, or one workspace's).
 * A success removes the row; a failure keeps it with the error and the next
 * attempt time. Never throws for a storage failure.
 */
export async function processStorageDeletions(
  options: { ids?: string[]; workspaceId?: string; limit?: number } = {},
  deps: StorageDeletionDependencies = {},
): Promise<StorageDeletionResult> {
  const deleteObject = deps.deleteObject ?? deleteStoredObject;
  const filter = and(
    options.ids
      ? sql`${storageDeletion.id} = any(${sql.param(options.ids)}::text[])`
      : undefined,
    options.workspaceId
      ? eq(storageDeletion.workspaceId, options.workspaceId)
      : undefined,
  );
  if (options.ids?.length === 0) return { deleted: 0, failed: 0 };
  const result: StorageDeletionResult = { deleted: 0, failed: 0 };
  const limit = options.limit ?? options.ids?.length ?? SWEEP_BATCH;
  for (let i = 0; i < limit; i += 1) {
    const claim = await claimNext(filter);
    if (!claim) break;
    try {
      await deleteObject(claim.storagePath);
      await db.delete(storageDeletion).where(eq(storageDeletion.id, claim.id));
      result.deleted += 1;
    } catch (error) {
      // The key names workspace / conversation / attachment ids only.
      await db
        .update(storageDeletion)
        .set({
          lastError: error instanceof Error ? error.message : "unknown",
          nextAttemptAt: after(storageDeletionBackoffMs(claim.attempts)),
        })
        .where(eq(storageDeletion.id, claim.id));
      result.failed += 1;
    }
  }
  return result;
}

/** Objects of this erase still waiting for deletion. */
export async function pendingStorageDeletions(
  workspaceId: string,
  receiptId: string,
): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(storageDeletion)
    .where(
      and(
        eq(storageDeletion.workspaceId, workspaceId),
        eq(storageDeletion.receiptId, receiptId),
      ),
    );
  return row?.n ?? 0;
}
