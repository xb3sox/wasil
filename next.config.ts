import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // HSTS is a no-op over plain HTTP but future-proofs HTTPS deployments.
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  // NOTE: no X-Frame-Options / frame-ancestors — the app is intentionally
  // embeddable (preview panel + customer widget previews).
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      // F-04 (audit): 'unsafe-eval' is only required by the Next.js dev
      // overlay/react-refresh — production builds ship without it, shrinking
      // the XSS window that the localStorage bearer fallback amplifies.
      // 'unsafe-inline' stays (Next inline bootstrap scripts; nonces need a
      // middleware pass — tracked as follow-up debt).
      "script-src 'self' 'unsafe-inline'" +
        (process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"),
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      "connect-src 'self'" + (process.env.NEXT_PUBLIC_SENTRY_DSN ? " https://*.sentry.io" : ""),
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-src 'self'",
    ].join("; "),
  },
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
  // moves with total sandbox usage); Node old-space is capped at 768MB
  // (NODE_OPTIONS in the dev script). turbopackMemoryLimit was tuned down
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
