import "server-only";
import { logWarn } from "./logger";

/**
 * Async rate limiter — Redis fixed-window with automatic in-memory fallback.
 *
 * Companion to ./ratelimit, which stays synchronous for existing callers:
 * - REDIS_URL set   → lazily `await import("redis")` and connect a module-level
 *                     singleton client; fixed window via INCR + EXPIRE (TTL is
 *                     compared on every hit so the key can never outlive its
 *                     window). Any connect/command error degrades THAT call to
 *                     the local memory window and logs at most once per minute.
 * - REDIS_URL unset → self-contained in-memory sliding window (same shape and
 *                     defensive posture as ./ratelimit — bounded map, opportunistic
 *                     cleanup — but a separate implementation so the two files
 *                     stay independent).
 */

export interface RateLimitResult {
  ok: boolean;
  retryAfterSec: number;
}

// Shared defensive knobs.
const MAX_BUCKETS = 5000; // bounded map, same ceiling as ./ratelimit
const WARN_EVERY_MS = 60_000; // warn throttle: at most one Redis warning/minute
const CONNECT_TIMEOUT_MS = 2_000; // a dead Redis must never hang the request
const UNHEALTHY_MS = 30_000; // circuit breaker: after a failure skip Redis for 30s

let lastWarnAt = 0;
function warnThrottled(msg: string): void {
  const now = Date.now();
  if (now - lastWarnAt < WARN_EVERY_MS) return;
  lastWarnAt = now;
  logWarn(`[ratelimit-async] ${msg}`);
}

// ---------------------------------------------------------------------------
// In-memory fallback (self-contained; intentionally does NOT import ./ratelimit)
// ---------------------------------------------------------------------------
const buckets = new Map<string, number[]>();

function memoryRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const window = Math.max(1, windowMs);
  const arr = (buckets.get(key) ?? []).filter((t) => now - t < window);
  if (arr.length >= limit) {
    const retryAfterSec = arr.length
      ? Math.max(1, Math.ceil((window - (now - arr[0])) / 1000))
      : Math.ceil(window / 1000);
    buckets.set(key, arr);
    return { ok: false, retryAfterSec };
  }
  arr.push(now);
  buckets.set(key, arr);
  if (buckets.size > MAX_BUCKETS) {
    // Opportunistic cleanup — drop buckets whose every hit has expired.
    for (const [k, v] of buckets) {
      if (v.every((t) => now - t > window)) buckets.delete(k);
    }
  }
  return { ok: true, retryAfterSec: 0 };
}

// ---------------------------------------------------------------------------
// Redis singleton (lazy dynamic import + lazy connect, errors never throw out)
// ---------------------------------------------------------------------------
// Exactly the type `createClient()` returns (RedisClientType's declared
// defaults are <{}, {}, {}, 3, {}> — written bare to stay lint-clean).
type RedisClient = import("redis").RedisClientType;

let clientPromise: Promise<RedisClient> | null = null;
let unhealthyUntil = 0; // circuit-breaker deadline while Redis is unreachable

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout after ${ms}ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

function describeError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function getRedisClient(url: string): Promise<RedisClient> {
  if (clientPromise) return clientPromise;
  const attempt = (async () => {
    const { createClient } = await import("redis");
    const client = createClient({
      url,
      disableOfflineQueue: true,
      // Bound background reconnects: without this node-redis retries forever,
      // keeping sockets/event-loop churn alive while Redis is down. After the
      // cap the attempt rejects, the singleton resets, and the next call
      // retries the connection fresh.
      socket: {
        reconnectStrategy: (retries: number) =>
          retries > 10 ? new Error("redis reconnect limit reached") : Math.min(100 * (retries + 1), 2_000),
      },
    });
    // node-redis emits 'error' on the socket — without a listener an async
    // reconnect failure could escape as an unhandled event and crash the process.
    client.on("error", (err: unknown) => warnThrottled(`redis client error: ${describeError(err)}`));
    await client.connect();
    return client;
  })();
  clientPromise = attempt;
  // If connect fails, drop the singleton so the NEXT call retries the
  // connection instead of caching a dead client forever (this call itself
  // falls back to memory in rateLimitAsync) and open the breaker briefly so
  // in-flight traffic is not stalled behind reconnect attempts.
  attempt.catch(() => {
    if (clientPromise === attempt) clientPromise = null;
    unhealthyUntil = Date.now() + UNHEALTHY_MS;
  });
  return attempt;
}

/**
 * Fixed-window rate limit.
 * @param key      bucket key, already namespaced by the caller (e.g. `csv-leads:<orgId>`)
 * @param limit    max hits allowed per window (<= 0 → always denied)
 * @param windowMs window length in milliseconds
 * @returns ok=false with the remaining-window seconds once the limit is hit
 */
export async function rateLimitAsync(
  key: string,
  limit: number,
  windowMs: number,
): Promise<{ ok: boolean; retryAfterSec: number }> {
  const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
  // Defensive inputs: empty key or non-positive limit denies without NaN math.
  if (!key || limit <= 0) return { ok: false, retryAfterSec: windowSec };

  const url = process.env.REDIS_URL;
  if (!url) return memoryRateLimit(key, limit, windowMs);
  // Circuit breaker: while Redis just failed, serve from memory immediately
  // instead of paying the connect timeout on every request; the breaker
  // re-arms (unhealthyUntil passes) so Redis is retried periodically.
  if (Date.now() < unhealthyUntil) return memoryRateLimit(key, limit, windowMs);

  let client: RedisClient;
  try {
    client = await withTimeout(getRedisClient(url), CONNECT_TIMEOUT_MS);
  } catch (err) {
    unhealthyUntil = Date.now() + UNHEALTHY_MS;
    warnThrottled(`redis unavailable (${describeError(err)}) — memory fallback`);
    return memoryRateLimit(key, limit, windowMs);
  }

  try {
    const redisKey = `rl:${key}`;
    const count = await client.incr(redisKey);
    // Compare TTL on every hit: re-arm the expiry if it was ever lost
    // (TTL -1 = no expire, -2 = missing) so the key can never outlive the window.
    let ttl = await client.ttl(redisKey);
    if (ttl < 0) {
      await client.expire(redisKey, windowSec);
      ttl = windowSec;
    }
    return count <= limit
      ? { ok: true, retryAfterSec: 0 }
      : { ok: false, retryAfterSec: Math.max(1, ttl) };
  } catch (err) {
    unhealthyUntil = Date.now() + UNHEALTHY_MS;
    warnThrottled(`redis command failed (${describeError(err)}) — memory fallback`);
    return memoryRateLimit(key, limit, windowMs);
  }
}
