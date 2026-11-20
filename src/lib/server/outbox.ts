import "server-only";
import { db } from "@/lib/db";
import { deliverToEndpoint } from "./integrations";
import { logWarn } from "./logger";

/**
 * ISSUE-126 (D38) — outbox dispatcher.
 *
 * Drains undelivered OutboxEvent rows to every matching ACTIVE endpoint of
 * the owning org. Delivery semantics (documented in D38):
 *
 * - At-least-once dispatch: a crash mid-dispatch redelivers the event on the
 *   next pass — the webhook body `id` is the outbox row id, CONSTANT across
 *   passes, so receivers can dedupe redeliveries of the same logical event.
 * - Retry law: an event retries with backoff ONLY while ≥1 endpoint matched
 *   AND ALL of them failed. A single healthy endpoint marks the event
 *   delivered — sibling endpoints are governed by their own failCount
 *   quarantine (unchanged pre-126 semantics), never re-spammed for another
 *   endpoint's outage.
 * - Dead letters: attempts exhausted → deliveredAt set + lastError dead-letter
 *   note (deliveredAt = "removed from queue"; the distinction is lastError).
 *   Per-endpoint delivery ledgers are the documented follow-up.
 */

const OUTBOX_BACKOFF_BASE_MS = 30_000;
const OUTBOX_BACKOFF_CAP_MS = 15 * 60_000;

interface OutboxRow {
  id: string;
  orgId: string;
  event: string;
  payload: string;
  attempts: number;
  maxAttempts: number;
  createdAt: Date;
}

/** Retry delay after dispatch pass N fails: 30s, 1m, 2m, 4m… capped 15min. */
export function outboxBackoffMs(attempts: number): number {
  return Math.min(OUTBOX_BACKOFF_BASE_MS * 2 ** Math.max(0, attempts - 1), OUTBOX_BACKOFF_CAP_MS);
}

/**
 * Dispatches up to `limit` due events (oldest first). Called by the worker
 * tick; safe to call directly (manual drains, tests). Returns the number of
 * events this pass touched.
 */
export async function dispatchDueOutboxEvents(limit: number): Promise<number> {
  const due = await db.outboxEvent.findMany({
    where: { deliveredAt: null, nextAttemptAt: { lte: new Date() } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  for (const ev of due) {
    await dispatchOutboxEvent(ev);
  }
  return due.length;
}

async function dispatchOutboxEvent(ev: OutboxRow): Promise<void> {
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(ev.payload) as Record<string, unknown>;
  } catch {
    // emitWebhooks always writes valid JSON — a corrupt row is dead on
    // arrival; remove it from the queue with the reason instead of retrying.
    await db.outboxEvent.update({
      where: { id: ev.id },
      data: { deliveredAt: new Date(), lastError: "dead-lettered: payload is not valid JSON" },
    });
    logWarn("[outbox] dead-lettered event with corrupt payload", { id: ev.id, orgId: ev.orgId });
    return;
  }

  const endpoints = await db.webhookEndpoint.findMany({
    where: { orgId: ev.orgId, active: true },
  });
  const matching = endpoints.filter((e) => {
    try {
      return (JSON.parse(e.events) as string[]).includes(ev.event);
    } catch {
      return false;
    }
  });

  const statuses: number[] = [];
  for (const endpoint of matching) {
    // Sequential: bounds per-tick work; each delivery already carries its
    // own 5s abort timeout.
    statuses.push(
      await deliverToEndpoint(ev.orgId, endpoint, ev.event, data, ev.id, ev.createdAt),
    );
  }

  const allFailed = matching.length > 0 && statuses.every((s) => s < 200 || s >= 300);
  const attempts = ev.attempts + 1;
  const lastStatus = statuses.length ? statuses[statuses.length - 1] : 0;

  if (allFailed && attempts < ev.maxAttempts) {
    await db.outboxEvent.update({
      where: { id: ev.id },
      data: {
        attempts,
        nextAttemptAt: new Date(Date.now() + outboxBackoffMs(attempts)),
        lastError: `all ${matching.length} endpoint(s) failed (last status ${lastStatus})`,
      },
    });
    return;
  }
  await db.outboxEvent.update({
    where: { id: ev.id },
    data: {
      attempts,
      deliveredAt: new Date(),
      lastError: allFailed
        ? `dead-lettered after ${attempts} dispatch attempts (last status ${lastStatus})`
        : null,
    },
  });
}
