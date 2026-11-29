import { sql, TransactionRollbackError } from "drizzle-orm";

import { logger } from "@workspace/shared/logger";

import { rateLimitBucket } from "./schema";

import type { db } from "./server";

export type RateLimitDatabase = typeof db;

export interface RateLimitBucketInput {
  scope: string;
  key: string;
  limit: number;
  windowMs: number;
}

export interface RateLimitBucketState extends RateLimitBucketInput {
  allowed: boolean;
  /** Count in the current window after this request (limit when denied). */
  count: number;
  resetAtMs: number;
}

/**
 * Chance that a write also prunes expired rows, in bounded batches. A write
 * adds at most a few rows while a sweep removes up to CLEANUP_BATCH_SIZE, so
 * the table cannot grow without bound while it is in use. SKIP LOCKED lets
 * sweeps on different replicas run side by side without contending.
 */
const CLEANUP_PROBABILITY = 0.01;
const CLEANUP_BATCH_SIZE = 1000;

/**
 * Records one hit in every bucket, all or nothing, using fixed windows.
 * Fixed windows can admit up to twice a limit across a window boundary; that
 * is the accepted cost of a single-statement shared counter.
 *
 * Each bucket is a single atomic `INSERT ... ON CONFLICT DO UPDATE ... WHERE
 * count < max_count RETURNING`, so concurrent requests on any number of app
 * instances can never push a bucket past its limit. When several buckets are
 * given they run in one transaction (locked in a stable order); if any bucket
 * is full the transaction rolls back, so a denied request consumes nothing.
 */
export async function consumeRateLimitBuckets(
  database: RateLimitDatabase,
  buckets: RateLimitBucketInput[],
  nowMs = Date.now(),
  options: { cleanupProbability?: number } = {},
): Promise<RateLimitBucketState[]> {
  const windowStarts = buckets.map(
    (bucket) => Math.floor(nowMs / bucket.windowMs) * bucket.windowMs,
  );
  const states = buckets.map<RateLimitBucketState>((bucket, i) => ({
    ...bucket,
    allowed: false,
    count: bucket.limit,
    resetAtMs: (windowStarts[i] ?? nowMs) + bucket.windowMs,
  }));

  if (buckets.length === 0 || buckets.some((bucket) => bucket.limit < 1)) {
    return states;
  }

  const rows = buckets
    .map((bucket, i) => {
      const windowStartMs = windowStarts[i] ?? nowMs;
      return {
        scope: bucket.scope,
        key: bucket.key,
        windowStartMs,
        count: 1,
        maxCount: bucket.limit,
        expiresAt: new Date(windowStartMs + bucket.windowMs),
      };
    })
    .sort(
      (a, b) =>
        a.scope.localeCompare(b.scope) ||
        a.key.localeCompare(b.key) ||
        a.windowStartMs - b.windowStartMs,
    );

  const upsert = (executor: Pick<RateLimitDatabase, "insert">) =>
    executor
      .insert(rateLimitBucket)
      .values(rows)
      .onConflictDoUpdate({
        target: [
          rateLimitBucket.scope,
          rateLimitBucket.key,
          rateLimitBucket.windowStartMs,
        ],
        set: {
          count: sql`${rateLimitBucket.count} + 1`,
          maxCount: sql`excluded.max_count`,
        },
        setWhere: sql`${rateLimitBucket.count} < excluded.max_count`,
      })
      .returning({
        scope: rateLimitBucket.scope,
        key: rateLimitBucket.key,
        count: rateLimitBucket.count,
      });

  let returned: Awaited<ReturnType<typeof upsert>> = [];
  if (rows.length === 1) {
    returned = await upsert(database);
  } else {
    try {
      await database.transaction(async (tx) => {
        returned = await upsert(tx);
        if (returned.length < rows.length) {
          tx.rollback();
        }
      });
    } catch (error) {
      if (!(error instanceof TransactionRollbackError)) {
        throw error;
      }
    }
  }

  for (const state of states) {
    const hit = returned.find(
      (row) => row.scope === state.scope && row.key === state.key,
    );
    if (hit) {
      state.allowed = true;
      state.count = hit.count;
    }
  }

  const cleanupProbability = options.cleanupProbability ?? CLEANUP_PROBABILITY;
  if (Math.random() < cleanupProbability) {
    void database
      .execute(
        sql`DELETE FROM ${rateLimitBucket} WHERE ctid IN (
          SELECT ctid FROM ${rateLimitBucket}
          WHERE ${rateLimitBucket.expiresAt} < now()
          LIMIT ${CLEANUP_BATCH_SIZE}
          FOR UPDATE SKIP LOCKED
        )`,
      )
      .catch((error: unknown) => {
        logger.warn("Failed to prune expired rate-limit buckets", error);
      });
  }

  return states;
}
