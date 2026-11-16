import "server-only";
import { REDIS_URL } from "./config";
import { logWarn } from "./logger";

/**
 * Unified rate-limit store (ISSUE-010) — ONE backend selection, ONE memory
 * window, ONE key registry for both limiter entry points.
 *
 * Store selection (single source of truth = `config.REDIS_URL`, the zod schema
 * in ./config — never read process.env here):
 * - REDIS_URL set   → lazily `await import("redis")` and connect a module-level
 *                     singleton client; fixed window via INCR + EXPIRE (TTL is
 *                     compared on every hit so the key can never outlive its
 *                     window). Any connect/command error degrades THAT call to
 *                     the local memory window and logs at most once per minute;
 *                     a failure also opens a 30s circuit breaker (UNHEALTHY_MS)
 *                     so in-flight traffic never stalls behind reconnects.
 * - REDIS_URL unset → the shared in-memory sliding window below (default
 *                     single-instance posture, D18 law: bounded Map, capped at
 *                     MAX_BUCKETS, opportunistic sweep).
 *
 * WHY THE SYNC PAIR STAYS IN-MEMORY (D31): `rateLimit` (./ratelimit) serves
 * 20+ call sites with a synchronous signature — Redis fixed-window INCR needs
 * an await, and sync-over-Redis hacks (deasync/queued handoff) would change
 * the latency and failure characteristics of every hot path. So Redis is
 * reachable ONLY via `rateLimitAsync`; the sync pair keeps the unchanged
 * in-memory semantics. With REDIS_URL set, async limiters are cluster-shared
 * while sync limiters stay per-instance — a documented, incremental trade-off,
 * not a silent divergence: both entry points live in this module pair and read
 * the same config.
 *
 * ── KEY REGISTRY (single source — every limiter prefix in the codebase) ─────
 * Backed by Redis keys `rl:<prefix><identity>` when REDIS_URL is set, else the
 * shared memory Map. Identity comes from `clientIp` (F-05 TRUST_PROXY model),
 * the authed ctx (userId/orgId), a WhatsApp connection id, or a raw email.
 *
 * | prefix                       | limit                      | identity          | hits / window      | entry |
 * |------------------------------|----------------------------|-------------------|--------------------|-------|
 * | wcfg:                        | widget config fetch        | clientIp          | 30 / 60s           | sync  |
 * | wpoll:                       | widget message poll        | clientIp          | 60 / 60s           | sync  |
 * | wmsg:                        | widget chat burst          | clientIp          | 30 / 5min          | sync  |
 * | wmsg:<ip>:<day>              | widget msgs/day (Riyadh)   | clientIp + day    | 100 / 24h          | sync  |
 * | worg:                        | widget org msgs/day        | orgId + day       | max(100, m/30)/24h | sync  |
 * | wsession:                    | widget session handshake   | clientIp          | 10 / 60s           | sync  |
 * | wsession:daily:<ip>:<day>    | widget sessions/day        | clientIp + day    | 100 / 24h          | sync  |
 * | worg:daily:<orgId>:<day>     | widget org sessions/day    | orgId + day       | max(100, m/30)/24h | sync  |
 * | wrate:                       | widget rating              | clientIp          | 20 / 60s           | sync  |
 * | reply:                       | conversation reply         | userId            | 60 / 60s           | sync  |
 * | suggest:                     | AI suggest-reply           | userId            | 10 / 60s           | sync  |
 * | summarize:                   | AI conversation summary    | userId            | 10 / 60s           | sync  |
 * | csv-convs:                   | conversations CSV export   | orgId             | 5 / 60min          | sync  |
 * | csv-leads:                   | leads CSV export           | orgId             | 5 / 60min          | sync  |
 * | export:                      | data export                | orgId             | 5 / 60min          | sync  |
 * | kadd:                        | knowledge add/reprocess    | userId            | 20 / 60s           | sync  |
 * | pg:                          | agents playground          | userId            | 30 / 60s           | sync  |
 * | invite:                      | team invite                | orgId             | 10 / 60min         | sync  |
 * | transfer:                    | ownership transfer         | clientIp          | 5 / 10min          | sync  |
 * | sim:                         | WhatsApp simulate send     | userId            | 10 / 60s           | sync  |
 * | wa-verify:                   | webhook GET verify         | clientIp          | 30 / 60s           | sync  |
 * | wa-hook:                     | inbound webhook/conn       | connection id     | 240 / 60s          | sync  |
 * | apiv1:                       | /api/v1 messages           | clientIp          | 30 / 60s           | sync  |
 * | login:                       | login per-IP               | clientIp          | 10 / 5min          | async |
 * | login:email:                 | login per-email            | email             | 10 / 5min          | async |
 * | register:                    | signup per-IP              | clientIp          | 8 / 10min          | async |
 * | reset:                       | reset-password per-IP      | clientIp          | 10 / 60min         | async |
 * | pwchange:                    | password change (authed)   | userId            | 5 / 15min          | async |
 * | forgot:                      | forgot-password per-IP     | clientIp          | 5 / 15min          | async |
 * | forgot:email:                | forgot-password per-email  | email             | 3 / 60min          | async |
 * | verify:                      | resend verification        | userId            | 3 / 60min          | async |
 * | verify:                      | email-verify per-IP        | clientIp          | 10 / 60s           | sync  |
 * | 2fa:                         | TOTP challenge             | userId            | 15 / 10min         | async |
 * | demo:                        | demo login                 | clientIp          | 12 / 10min         | sync  |
 * | sessrev:                     | session revoke             | userId            | 10 / 15min         | async |
 * | sesslist:                    | session list               | userId            | 30 / 60s           | async |
 *
 * Note: `verify:` is intentionally reused by two independent limiter policies
 * (resend-verification per-userId 3/60min async; verify-email per-IP 10/60s
 * sync) — identities never collide (userId vs IP). Add new limiters HERE.
 */

export interface RateLimitResult {
  ok: boolean;
  retryAfterSec: number;
}

// Shared defensive knobs.
const MAX_BUCKETS = 5000; // bounded map — the D18 OOM law for the shared store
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
// Shared in-memory sliding window — THE one memory store for both entry
// points (sync facade ./ratelimit delegates here; no second Map, no duplicate
// implementation — the ISSUE-010 pitfall resolved by unification).
// ---------------------------------------------------------------------------
const buckets = new Map<string, number[]>();

/**
 * Sliding-window limiter over the shared bounded Map. Exported for the sync
 * facade in ./ratelimit; `rateLimitAsync` uses it as the Redis fallback.
 */
export function memoryRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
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

/** Diagnostics/test probe: buckets currently tracked by the shared store. */
export function __memoryStoreSize(): number {
  return buckets.size;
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
 * @param key      bucket key, already namespaced by the caller — see the KEY
 *                 REGISTRY in this module docstring before adding a new one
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

  // Store selection reads the zod-validated config export ONLY (ISSUE-010) —
  // no direct process.env access outside ./config.
  const url = REDIS_URL;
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
