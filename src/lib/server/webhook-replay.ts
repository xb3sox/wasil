import "server-only";

/**
 * ISSUE-012 replay-tolerance helpers for the WhatsApp webhook.
 *
 * Single-node in-memory cache (same caveat as ratelimit.ts — ISSUE-010 owns
 * the Redis path). The durable backstop is the Message.providerMessageId
 * unique dedupe: a cold cache is always safe, it only widens the cheap-skip
 * window. The cache covers Meta's redelivery burst (minutes); the DB covers
 * forever.
 */

/** Payloads older than this are acked (200) but not acted on. */
export const REPLAY_WINDOW_SEC = 300;

const seen = new Map<string, number>();

/**
 * Records a message id and reports whether it was ALREADY seen inside the
 * replay window. Call it only on the webhook's success path — transient skips
 * (rate limit, unroutable tenant) must stay unmarked so Meta's redelivery of
 * that message is still processed.
 */
export function markReplaySeen(id: string): boolean {
  const now = Date.now();
  if (seen.size > 10_000) {
    // opportunistic cleanup (mirrors ratelimit.ts sweep)
    for (const [k, t] of seen) if (now - t > REPLAY_WINDOW_SEC * 1000) seen.delete(k);
  }
  const t = seen.get(id);
  if (t !== undefined && now - t < REPLAY_WINDOW_SEC * 1000) return true;
  seen.set(id, now); // TTL anchored at first sight — no refresh on re-see
  return false;
}

/** Test-only cache reset — keeps the replay suites hermetic between cases. */
export function resetReplayCacheForTests(): void {
  seen.clear();
}

/**
 * Cloud API message envelopes carry a unix-seconds `timestamp` string. Older
 * than the tolerance → stale (ack, don't act). Absent or unparseable → NOT
 * stale: the seen-cache + providerMessageId dedupe remain the backstops.
 */
export function isStaleWaTimestamp(timestamp: string | undefined, nowMs: number = Date.now()): boolean {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || ts <= 0) return false;
  return nowMs / 1000 - ts > REPLAY_WINDOW_SEC;
}
