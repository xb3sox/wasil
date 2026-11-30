import { eq, sql } from "@workspace/db";
import { dataSource, messageAttachment } from "@workspace/db/schema";
import { db } from "@workspace/db/server";

/** The database, or a transaction to read inside it. */
export type StorageExecutor = Pick<typeof db, "select">;

/**
 * Bytes a workspace stores: knowledge sources plus message attachments. Kept
 * free of billing-provider imports so the worker can check it too.
 */
export async function workspaceStorageBytes(
  workspaceId: string,
  executor: StorageExecutor = db,
): Promise<number> {
  const [[sourceStorageAgg], [attachmentStorageAgg]] = await Promise.all([
    executor
      .select({
        bytes: sql<number>`COALESCE(SUM(CASE WHEN (${dataSource.metadata}->>'sizeBytes') ~ '^[0-9]+$' THEN (${dataSource.metadata}->>'sizeBytes')::bigint ELSE 0 END), 0)::float8`,
      })
      .from(dataSource)
      .where(eq(dataSource.workspaceId, workspaceId)),
    executor
      .select({
        bytes: sql<number>`COALESCE(SUM(${messageAttachment.sizeBytes}), 0)::float8`,
      })
      .from(messageAttachment)
      .where(eq(messageAttachment.workspaceId, workspaceId)),
  ]);
  return (sourceStorageAgg?.bytes ?? 0) + (attachmentStorageAgg?.bytes ?? 0);
}
