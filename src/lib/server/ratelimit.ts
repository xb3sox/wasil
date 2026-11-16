import "server-only";
import { TRUST_PROXY } from "./config";
import { memoryRateLimit } from "./ratelimit-async";

/**
 * Sync rate-limit facade (ISSUE-010 unified pair).
 *
 * This module exports the two limiter entry points by convention:
 * - `rateLimit(key, limit, windowMs)` — SYNC, in-memory sliding window. 20+
 *   call sites use it with a synchronous signature; it delegates to the ONE
 *   shared memory store in ./ratelimit-async (same bounded Map, same 5000-key
 *   ceiling, same sweep — no duplicate implementation).
 * - `rateLimitAsync` — re-exported from ./ratelimit-async (Redis fixed window
 *   with memory fallback + 30s breaker, selected via config.REDIS_URL).
 *
 * WHY THE SYNC PATH NEVER TOUCHES REDIS (D31): a Redis fixed window requires
 * an INCR round-trip (async I/O); forcing that onto 20+ sync call sites would
 * change every signature, and sync-over-Redis tricks would alter the latency
 * and failure posture of hot paths. With REDIS_URL configured, async limiters
 * become cluster-shared while sync limiters stay per-instance — the documented
 * incremental trade-off, not a silent divergence. Both files read REDIS_URL
 * from ./config ONLY.
 *
 * KEY REGISTRY: the single-source table (every limiter prefix, identity,
 * limit/window) lives in the ./ratelimit-async module docstring — add new
 * limiters there.
 */
export function rateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfterSec: number } {
  return memoryRateLimit(key, limit, windowMs);
}

export { rateLimitAsync } from "./ratelimit-async";

export function clientIp(req: Request): string {
  // PROXY TRUST MODEL (F-05): x-real-ip / x-forwarded-for are trusted because
  // Caddy is the ONLY ingress — it overwrites both headers per request, so a
  // client cannot spoof its IP by appending to XFF. TRUST_PROXY=false (env,
  // see config.ts) declares a direct-exposure deployment: header reads are
  // skipped and all callers share the "local" bucket — limits degrade to a
  // conservative global cap instead of becoming client-controlled.
  if (TRUST_PROXY) {
    const real = req.headers.get("x-real-ip");
    if (real) return real.trim();
    const fwd = req.headers.get("x-forwarded-for");
    if (fwd) {
      const parts = fwd.split(",").map((s) => s.trim()).filter(Boolean);
      if (parts.length) return parts[parts.length - 1];
    }
  }
  return "local";
}
