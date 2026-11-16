import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ISSUE-010 — unified rate-limit store contracts.
 *
 * Pins the post-unification behavior of the `ratelimit` / `ratelimit-async`
 * module pair WITHOUT a live Redis (none exists in this sandbox — the Redis
 * leg is recorded UNVERIFIED in D31; the adapter is exercised through a
 * node-redis stub instead):
 *
 *  (a) both entry points are exported from ./ratelimit (rateLimitAsync is a
 *      genuine re-export of the unified implementation, not a copy);
 *  (b) store selection derives ONLY from config.REDIS_URL (the zod-validated
 *      export — the modules never read process.env themselves, proven by
 *      mocking the config module and asserting which store each entry point
 *      hits: redis client touched ↔ REDIS_URL set, never for the sync pair);
 *  (c) the memory path still 429s after limit exhaustion and recovers once
 *      the window passes;
 *  (d) the bounded-Map opportunistic sweep still caps the shared store at
 *      MAX_BUCKETS (5000) and keeps live buckets (D18 OOM law);
 *  (e) the F-05 TRUST_PROXY degradation (shared "local" bucket) is unchanged;
 *  (f) dead Redis → memory fallback, no rejection, and the 30s circuit
 *      breaker prevents a reconnect storm (no unhandled rejections).
 *
 * config.ts is a module-level zod parse, so per existing test patterns the
 * config module itself is mocked (hoisted mutable namespace) instead of
 * mutating process.env — that is exactly the seam ISSUE-010 establishes:
 * the unit under test must only ever see config exports.
 */

const h = vi.hoisted(() => ({
  // Stand-in for the ./config module namespace (named-import bindings are
  // live property reads, so tests mutate these between scenarios).
  config: { REDIS_URL: "", TRUST_PROXY: true },
  // Stand-in for node-redis createClient — tests install implementations.
  createClient: vi.fn(),
}));

vi.mock("@/lib/server/config", () => h.config);
vi.mock("redis", () => ({ createClient: h.createClient }));

/** Fresh module instances per scenario (reset Maps, singleton, breaker). */
async function load(): Promise<{
  rl: typeof import("@/lib/server/ratelimit");
  rla: typeof import("@/lib/server/ratelimit-async");
}> {
  vi.resetModules();
  const rl = await import("@/lib/server/ratelimit");
  const rla = await import("@/lib/server/ratelimit-async");
  return { rl, rla };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const uniq = () => `t-${Math.random().toString(36).slice(2)}`;

beforeEach(() => {
  h.config.REDIS_URL = "";
  h.config.TRUST_PROXY = true;
  h.createClient.mockReset();
  // Keep the throttled [ratelimit-async] warnings out of the test output.
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("unified entry pair (ratelimit.ts re-exports)", () => {
  it("exports rateLimit, rateLimitAsync and clientIp; rateLimitAsync is the unified implementation", async () => {
    const { rl, rla } = await load();
    expect(typeof rl.rateLimit).toBe("function");
    expect(typeof rl.rateLimitAsync).toBe("function");
    expect(typeof rl.clientIp).toBe("function");
    expect(typeof rla.rateLimitAsync).toBe("function");
    // Genuine re-export, not a divergent copy (ISSUE-010 acceptance: no
    // call site imports two divergent limiters).
    expect(rl.rateLimitAsync).toBe(rla.rateLimitAsync);
  });
});

describe("memory path (REDIS_URL unset — the sandbox default posture)", () => {
  it("sync rateLimit 429s after limit exhaustion and recovers after the window", async () => {
    const { rl } = await load();
    const key = uniq();
    for (let i = 0; i < 3; i++) expect(rl.rateLimit(key, 3, 40).ok).toBe(true);
    const denied = rl.rateLimit(key, 3, 40);
    expect(denied.ok).toBe(false);
    expect(denied.retryAfterSec).toBeGreaterThanOrEqual(1);
    await sleep(70); // > window (40ms)
    expect(rl.rateLimit(key, 3, 40).ok).toBe(true);
  });

  it("async rateLimitAsync stays in memory and never touches redis when REDIS_URL is empty", async () => {
    h.config.REDIS_URL = "";
    h.createClient.mockImplementation(() => {
      throw new Error("redis must not be imported when REDIS_URL is unset");
    });
    const { rla } = await load();
    const key = uniq();
    for (let i = 0; i < 2; i++) expect((await rla.rateLimitAsync(key, 2, 40)).ok).toBe(true);
    const denied = await rla.rateLimitAsync(key, 2, 40);
    expect(denied.ok).toBe(false);
    expect(denied.retryAfterSec).toBeGreaterThanOrEqual(1);
    await sleep(70);
    expect((await rla.rateLimitAsync(key, 2, 40)).ok).toBe(true);
    expect(h.createClient).not.toHaveBeenCalled();
  });

  it("sync path stays in-memory even with REDIS_URL set (documented D31 trade-off)", async () => {
    h.config.REDIS_URL = "redis://localhost:6379";
    h.createClient.mockImplementation(() => {
      throw new Error("sync path must never touch redis");
    });
    const { rl } = await load();
    const key = uniq();
    for (let i = 0; i < 2; i++) expect(rl.rateLimit(key, 2, 60_000).ok).toBe(true);
    expect(rl.rateLimit(key, 2, 60_000).ok).toBe(false);
    expect(h.createClient).not.toHaveBeenCalled();
  });
});

describe("Redis leg (config-driven selection, node-redis stubbed)", () => {
  it("REDIS_URL set → async path uses the rl: fixed window via INCR + TTL re-arm", async () => {
    h.config.REDIS_URL = "redis://localhost:6379";
    let count = 0;
    let ttl = -1; // first hit reports a lost TTL → must be re-armed
    const client = {
      on: vi.fn(),
      connect: vi.fn(async () => undefined),
      incr: vi.fn(async () => ++count),
      ttl: vi.fn(async () => ttl),
      expire: vi.fn(async (_key: string, sec: number) => {
        ttl = sec;
        return 1;
      }),
    };
    h.createClient.mockImplementation(() => client);
    const { rla } = await load();

    const first = await rla.rateLimitAsync("login:203.0.113.5", 2, 60_000);
    expect(first).toEqual({ ok: true, retryAfterSec: 0 });
    expect(client.incr).toHaveBeenCalledWith("rl:login:203.0.113.5");
    expect(client.expire).toHaveBeenCalledWith("rl:login:203.0.113.5", 60);

    expect((await rla.rateLimitAsync("login:203.0.113.5", 2, 60_000)).ok).toBe(true);
    const over = await rla.rateLimitAsync("login:203.0.113.5", 2, 60_000);
    expect(over).toEqual({ ok: false, retryAfterSec: 60 });
    // Singleton client reused across calls — one connect, no churn.
    expect(h.createClient).toHaveBeenCalledTimes(1);
    expect(client.connect).toHaveBeenCalledTimes(1);
  });

  it("dead Redis → memory fallback, resolves (no rejection), breaker prevents a reconnect storm", async () => {
    h.config.REDIS_URL = "redis://dead.invalid:6379";
    const connect = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    });
    h.createClient.mockImplementation(() => ({ on: vi.fn(), connect }));
    const { rla } = await load();

    const ok1 = await rla.rateLimitAsync("bf:1", 1, 60_000);
    expect(ok1).toEqual({ ok: true, retryAfterSec: 0 }); // fell back to memory
    const ok2 = await rla.rateLimitAsync("bf:2", 1, 60_000);
    expect(ok2.ok).toBe(true);
    // Within the 30s breaker window the failing connect is NOT retried.
    expect(h.createClient).toHaveBeenCalledTimes(1);
    // The fallback counted the first hit — the memory window still enforces.
    expect((await rla.rateLimitAsync("bf:1", 1, 60_000)).ok).toBe(false);
  });
});

describe("bounded-Map store (D18 law)", () => {
  it("opportunistic sweep caps the shared store and keeps live buckets", async () => {
    const { rl, rla } = await load();
    // Fill just under the 5000 ceiling with keys whose 10ms window lapses.
    // (Existing sweep semantics: the check compares hits against the CURRENT
    // call's window, so the triggering call must use the same window class.)
    for (let i = 0; i < 4999; i++) rl.rateLimit(`bulk:${i}`, 1, 10);
    await sleep(40); // every bulk hit is now older than the 10ms window
    rl.rateLimit("fresh:a", 1, 10);
    rl.rateLimit("fresh:b", 1, 10); // size crosses MAX_BUCKETS → sweep
    expect(rla.__memoryStoreSize()).toBeLessThanOrEqual(3); // expired bulk dropped
    expect(rl.rateLimit("fresh:a", 1, 10_000).ok).toBe(false); // live buckets survive
  });
});

describe("clientIp trust model (F-05, unchanged by the unification)", () => {
  it("trusts gateway-overwritten headers only when TRUST_PROXY, else the shared 'local' bucket", async () => {
    h.config.TRUST_PROXY = true;
    const { rl } = await load();
    expect(rl.clientIp(new Request("https://app.test/api", { headers: { "x-real-ip": "203.0.113.9" } }))).toBe(
      "203.0.113.9",
    );
    // XFF: the LAST hop wins (Caddy overwrites, client-appended prefixes are ignored).
    expect(
      rl.clientIp(
        new Request("https://app.test/api", { headers: { "x-forwarded-for": "10.0.0.1, 198.51.100.7" } }),
      ),
    ).toBe("198.51.100.7");
    expect(rl.clientIp(new Request("https://app.test/api"))).toBe("local");

    h.config.TRUST_PROXY = false;
    const { rl: rlNoTrust } = await load();
    expect(
      rlNoTrust.clientIp(new Request("https://app.test/api", { headers: { "x-real-ip": "203.0.113.9" } })),
    ).toBe("local");
  });
});
