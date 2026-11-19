import { createHash } from "node:crypto";

import { and, asc, desc, eq, gt, lt, sql } from "@workspace/db";
import { auditEvent } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { generateId } from "@workspace/shared/utils";

import {
  extractClientIp,
  extractClientIpFromContext,
} from "../abuse/rate-limiter";

import type { SelectAuditEvent } from "@workspace/db/schema";
import type { Context } from "hono";

export const GENESIS_AUDIT_HASH = "0".repeat(64);
const VERIFY_BATCH_SIZE = 1000;

export type AuditTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface AuditHashPayload {
  id: string;
  workspaceId: string;
  sequenceNumber: number;
  prevHash: string;
  actorType: "user" | "system" | "webhook";
  actorId?: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  diff?: Record<string, unknown> | null;
  createdAt: Date;
}

export interface RecordAuditEventInput {
  workspaceId: string;
  actorType?: "user" | "system" | "webhook";
  actorId?: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  diff?: Record<string, unknown> | null;
}

export interface AuditChainFailure {
  eventId: string;
  sequenceNumber: number;
  reason: "sequence_gap" | "prev_hash_mismatch" | "entry_hash_mismatch";
  expectedSequenceNumber?: number;
  expectedPrevHash?: string;
  actualPrevHash?: string;
  expectedEntryHash?: string;
  actualEntryHash?: string;
}

export interface AuditChainVerificationResult {
  workspaceId: string;
  valid: boolean;
  totalEvents: number;
  headSequenceNumber: number;
  headHash: string;
  firstFailure: AuditChainFailure | null;
  verifiedAt: string;
}

export interface ListAuditEventsInput {
  workspaceId: string;
  limit?: number;
  action?: string;
  resourceType?: string;
  order?: "asc" | "desc";
  cursorSequence?: number;
}

export interface ListAuditEventsResult {
  events: SelectAuditEvent[];
  nextCursorSequence: number | null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function canonicalizeRecord(
  record: Record<string, unknown>,
): Record<string, unknown> {
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) {
    const entry = record[key];
    if (entry !== undefined) {
      sorted[key] = canonicalizeJsonValue(entry);
    }
  }
  return sorted;
}

export function canonicalizeJsonValue(value: unknown): unknown {
  if (value === null) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string" || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeJsonValue(item));
  }
  if (isPlainRecord(value)) {
    return canonicalizeRecord(value);
  }
  return null;
}

export function computeAuditEntryHash(entry: AuditHashPayload): string {
  const canonical = {
    id: entry.id,
    workspaceId: entry.workspaceId,
    sequenceNumber: entry.sequenceNumber,
    prevHash: entry.prevHash,
    actorType: entry.actorType,
    actorId: entry.actorId ?? null,
    action: entry.action,
    resourceType: entry.resourceType,
    resourceId: entry.resourceId,
    ipAddress: entry.ipAddress ?? null,
    userAgent: entry.userAgent ?? null,
    diff: canonicalizeJsonValue(entry.diff ?? null),
    createdAt: entry.createdAt.toISOString(),
  };

  return createHash("sha256")
    .update(`relluma-audit-v1:${JSON.stringify(canonical)}`)
    .digest("hex");
}

export function extractRequestAuditMeta(input: Headers | Context): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  const isHeaders = input instanceof Headers;
  const clientIp = isHeaders
    ? extractClientIp(input)
    : extractClientIpFromContext(input);
  const ipAddress = clientIp ? clientIp.slice(0, 128) : null;

  const rawUa =
    (isHeaders
      ? input.get("user-agent")
      : input.req.raw.headers.get("user-agent")
    )?.trim() ?? "";
  const userAgent = rawUa.length > 0 ? rawUa.slice(0, 256) : null;

  return { ipAddress, userAgent };
}

async function acquireWorkspaceAuditLock(
  executor: AuditTx,
  workspaceId: string,
): Promise<void> {
  const lockKey = `audit_chain:${workspaceId}`;
  await executor.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`,
  );
}

async function insertChainedAuditEvent(
  executor: AuditTx,
  input: RecordAuditEventInput,
): Promise<SelectAuditEvent> {
  await acquireWorkspaceAuditLock(executor, input.workspaceId);

  const [latest] = await executor
    .select({
      sequenceNumber: auditEvent.sequenceNumber,
      entryHash: auditEvent.entryHash,
    })
    .from(auditEvent)
    .where(eq(auditEvent.workspaceId, input.workspaceId))
    .orderBy(desc(auditEvent.sequenceNumber))
    .limit(1);

  const sequenceNumber = (latest?.sequenceNumber ?? 0) + 1;
  const prevHash = latest?.entryHash ?? GENESIS_AUDIT_HASH;
  const id = generateId();
  const createdAt = new Date();
  const actorType = input.actorType ?? "user";
  const actorId = input.actorId ?? null;
  const ipAddress = input.ipAddress ?? null;
  const userAgent = input.userAgent ?? null;
  const normalizedDiff =
    input.diff === undefined || input.diff === null
      ? null
      : canonicalizeRecord(input.diff);

  const entryHash = computeAuditEntryHash({
    id,
    workspaceId: input.workspaceId,
    sequenceNumber,
    prevHash,
    actorType,
    actorId,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    ipAddress,
    userAgent,
    diff: normalizedDiff,
    createdAt,
  });

  const [inserted] = await executor
    .insert(auditEvent)
    .values({
      id,
      workspaceId: input.workspaceId,
      sequenceNumber,
      prevHash,
      entryHash,
      actorType,
      actorId,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      ipAddress,
      userAgent,
      diff: normalizedDiff,
      createdAt,
    })
    .returning();

  if (!inserted) {
    throw new Error("Failed to insert audit event");
  }

  return inserted;
}

export async function recordAuditEvent(
  input: RecordAuditEventInput,
  tx?: AuditTx,
): Promise<SelectAuditEvent> {
  if (tx) {
    return insertChainedAuditEvent(tx, input);
  }
  return db.transaction((innerTx) => insertChainedAuditEvent(innerTx, input));
}

/**
 * Recomputes sequential hash-chain values for any workspace containing unhashed
 * or pre-migration rows (sequenceNumber = 0 or entryHash = "").
 */
export async function backfillLegacyAuditEvents(
  workspaceId: string,
): Promise<number> {
  return db.transaction(async (tx) => {
    await acquireWorkspaceAuditLock(tx, workspaceId);

    const rows = await tx
      .select()
      .from(auditEvent)
      .where(eq(auditEvent.workspaceId, workspaceId))
      .orderBy(asc(auditEvent.createdAt), asc(auditEvent.id));

    if (rows.length === 0) {
      return 0;
    }

    let prevHash = GENESIS_AUDIT_HASH;
    let updatedCount = 0;

    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      if (!row) continue;

      const seq = index + 1;
      const truncatedCreatedAt = new Date(row.createdAt.getTime());
      const expectedHash = computeAuditEntryHash({
        id: row.id,
        workspaceId: row.workspaceId,
        sequenceNumber: seq,
        prevHash,
        actorType: row.actorType,
        actorId: row.actorId,
        action: row.action,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        ipAddress: row.ipAddress,
        userAgent: row.userAgent,
        diff: row.diff,
        createdAt: truncatedCreatedAt,
      });

      if (
        row.sequenceNumber !== seq ||
        row.prevHash !== prevHash ||
        row.entryHash !== expectedHash
      ) {
        await tx
          .update(auditEvent)
          .set({
            sequenceNumber: seq,
            prevHash,
            entryHash: expectedHash,
            createdAt: truncatedCreatedAt,
          })
          .where(
            and(
              eq(auditEvent.id, row.id),
              eq(auditEvent.workspaceId, workspaceId),
            ),
          );
        updatedCount += 1;
      }

      prevHash = expectedHash;
    }

    return updatedCount;
  });
}

export async function verifyWorkspaceAuditChain(
  workspaceId: string,
): Promise<AuditChainVerificationResult> {
  const [countRow] = await db
    .select({ count: sql<number>`COUNT(*)::int` })
    .from(auditEvent)
    .where(eq(auditEvent.workspaceId, workspaceId));

  const totalEvents = countRow?.count ?? 0;
  let cursorSeq = -1;
  let expectedSeq = 1;
  let expectedPrevHash = GENESIS_AUDIT_HASH;
  let firstFailure: AuditChainFailure | null = null;
  let headSequenceNumber = 0;
  let headHash = GENESIS_AUDIT_HASH;

  while (true) {
    const batch = await db
      .select()
      .from(auditEvent)
      .where(
        and(
          eq(auditEvent.workspaceId, workspaceId),
          gt(auditEvent.sequenceNumber, cursorSeq),
        ),
      )
      .orderBy(asc(auditEvent.sequenceNumber), asc(auditEvent.id))
      .limit(VERIFY_BATCH_SIZE);

    if (batch.length === 0) {
      break;
    }

    for (const row of batch) {
      cursorSeq = row.sequenceNumber;
      headSequenceNumber = row.sequenceNumber;
      headHash = row.entryHash;

      if (row.sequenceNumber !== expectedSeq) {
        firstFailure = {
          eventId: row.id,
          sequenceNumber: row.sequenceNumber,
          reason: "sequence_gap",
          expectedSequenceNumber: expectedSeq,
        };
        break;
      }

      if (row.prevHash !== expectedPrevHash) {
        firstFailure = {
          eventId: row.id,
          sequenceNumber: row.sequenceNumber,
          reason: "prev_hash_mismatch",
          expectedPrevHash,
          actualPrevHash: row.prevHash,
        };
        break;
      }

      const expectedEntryHash = computeAuditEntryHash({
        id: row.id,
        workspaceId: row.workspaceId,
        sequenceNumber: row.sequenceNumber,
        prevHash: row.prevHash,
        actorType: row.actorType,
        actorId: row.actorId,
        action: row.action,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        ipAddress: row.ipAddress,
        userAgent: row.userAgent,
        diff: row.diff,
        createdAt: row.createdAt,
      });

      if (row.entryHash !== expectedEntryHash) {
        firstFailure = {
          eventId: row.id,
          sequenceNumber: row.sequenceNumber,
          reason: "entry_hash_mismatch",
          expectedEntryHash,
          actualEntryHash: row.entryHash,
        };
        break;
      }

      expectedSeq += 1;
      expectedPrevHash = row.entryHash;
    }

    if (firstFailure || batch.length < VERIFY_BATCH_SIZE) {
      break;
    }
  }

  return {
    workspaceId,
    valid: firstFailure === null,
    totalEvents,
    headSequenceNumber,
    headHash,
    firstFailure,
    verifiedAt: new Date().toISOString(),
  };
}

export async function listWorkspaceAuditEvents(
  input: ListAuditEventsInput,
): Promise<ListAuditEventsResult> {
  const limit = input.limit ?? 50;
  const order = input.order ?? "desc";
  const conditions = [eq(auditEvent.workspaceId, input.workspaceId)];

  if (input.action) {
    conditions.push(eq(auditEvent.action, input.action));
  }
  if (input.resourceType) {
    conditions.push(eq(auditEvent.resourceType, input.resourceType));
  }
  if (input.cursorSequence !== undefined) {
    conditions.push(
      order === "asc"
        ? gt(auditEvent.sequenceNumber, input.cursorSequence)
        : lt(auditEvent.sequenceNumber, input.cursorSequence),
    );
  }

  const orderByClause =
    order === "asc"
      ? [asc(auditEvent.sequenceNumber), asc(auditEvent.id)]
      : [desc(auditEvent.sequenceNumber), desc(auditEvent.id)];

  const rows = await db
    .select()
    .from(auditEvent)
    .where(and(...conditions))
    .orderBy(...orderByClause)
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const events = hasMore ? rows.slice(0, limit) : rows;
  const lastEvent = events[events.length - 1];

  return {
    events,
    nextCursorSequence: hasMore && lastEvent ? lastEvent.sequenceNumber : null,
  };
}
