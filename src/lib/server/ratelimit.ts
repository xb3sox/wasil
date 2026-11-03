import "server-only";

// In-memory sliding-window rate limiter (single-node sandbox; swap for Redis in prod clusters).
const buckets = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfterSec: number } {
  const now = Date.now();
  const arr = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= limit) {
    const retryAfterSec = Math.ceil((windowMs - (now - arr[0])) / 1000);
    buckets.set(key, arr);
    return { ok: false, retryAfterSec };
  }
  arr.push(now);
  buckets.set(key, arr);
  if (buckets.size > 5000) {
    // opportunistic cleanup
    for (const [k, v] of buckets) {
      if (v.every((t) => now - t > windowMs)) buckets.delete(k);
    }
  }
  return { ok: true, retryAfterSec: 0 };
}

export function clientIp(req: Request): string {
  // PROXY TRUST MODEL: x-real-ip / x-forwarded-for are trusted because Caddy is
  // the ONLY ingress — it overwrites both headers per request, so a client
  // cannot spoof its IP by appending to XFF. If this app is ever exposed
  // directly (no Caddy in front), set TRUST_PROXY=false and gate these header
  // reads on it — otherwise every rate-limit key here becomes client-controlled.
  // x-real-ip is set by our trusted gateway (last hop) and cannot be spoofed
  // by appending to x-forwarded-for. Fall back to the LAST XFF entry (also
  // appended by the gateway) — never the first, which clients control.
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim();
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const parts = fwd.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return "local";
}
