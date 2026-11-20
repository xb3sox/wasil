import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // HSTS is a no-op over plain HTTP but future-proofs HTTPS deployments.
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  // NOTE: no CSP here — ISSUE-009 moved the Content-Security-Policy header to
  // src/proxy.ts (formerly middleware.ts, renamed per the Next 16 convention —
  // ISSUE-119) + src/lib/csp.ts (per-request nonce + 'strict-dynamic'
  // in prod; pinned by tests/unit/csp.test.ts). Keeping a second CSP in this
  // list made the middleware-removed/narrowed failure mode silently fall back
  // to 'unsafe-inline' — one source of truth only. Also no
  // X-Frame-Options / frame-ancestors — the app is intentionally embeddable
  // (preview panel + customer widget previews; opt-in via EMBED_FRAME_ANCESTORS,
  // root SECURITY.md §8 — threat model).
];

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  // ISSUE-094 follow-up: the standalone file trace pulls in
  // `node_modules/typescript` (~20MB raw) although nothing requires it at
  // runtime (server chunks only carry path-string artifacts). Excluding it
  // shrinks the publish tarball; verified by coordinated rebuild + boot test.
  outputFileTracingExcludes: {
    "*": ["node_modules/typescript/**"],
  },
  // Mission Control (ISSUE-098/D27): /api/mission reads mission/state.json via
  // fs at runtime — dynamic reads are not auto-traced, so include it explicitly
  // or the standalone artifact would 500 on /api/mission (dev reads repo cwd).
  outputFileTracingIncludes: {
    "/api/mission": ["./mission/**"],
  },
  // Hide the floating Next.js dev-tools badge (the angular "N" bubble in the
  // screen corner). It leaked onto every page in dev — most visibly on the
  // standalone Help Center tab — and was mistaken for third-party branding.
  devIndicators: false,
  // OOM fix (sandbox, 4GB): without a cap, Turbopack's internal caches grow
  // with activity until a GLOBAL kernel OOM-kill terminates next-server
  // (users saw gateway "Internal Server Error" — see DECISIONS D18). D18
  // measured: the kernel killed next-server at anon-rss 1.848GB (kill line
  // moves with total sandbox usage). turbopackMemoryLimit was tuned down
  // stepwise — 1.5GB left steady-state riding the watchdog guard; 768MB
  // still let a rapid 12-route compile burst (+350MB in ~50s) graze it.
  // 512MB (bytes) lowers both the steady state and the burst ceiling so the
  // guard only trips on sustained growth, not normal browsing. Trade-off:
  // dev recompiles get slower when caches are evicted — acceptable in this
  // sandbox. The dev watchdog (scripts/dev-watchdog.sh, anon guard 1.72GB
  // @15s) stays as backstop.
  // NOTE: persistent FS caching is already active — Next 16.1.3 ships
  // experimental.turbopackFileSystemCacheForDev defaulting to true (verified
  // in the installed config-shared.js; the on-disk cache lives in
  // .next/cache). The memory lever that matters is turbopackMemoryLimit,
  // which the engine treats as an eviction target, not a hard cap — spikes
  // above it are possible, hence the watchdog.
  experimental: {
    turbopackMemoryLimit: 536870912,
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
