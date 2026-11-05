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
  // Hide the floating Next.js dev-tools badge (the angular "N" bubble in the
  // screen corner). It leaked onto every page in dev — most visibly on the
  // standalone Help Center tab — and was mistaken for third-party branding.
  devIndicators: false,
  // OOM fix (sandbox, 4GB): without a cap, Turbopack's internal caches grow
  // with activity until the kernel OOM-kills next-server at ~2.0GB (users saw
  // gateway "Internal Server Error" — see DECISIONS D18). 1.5GB (bytes) makes
  // Turbopack shed caches before reaching the kernel's kill line; the dev
  // watchdog (scripts/dev-watchdog.sh, RSS guard 1.85GB) stays as backstop.
  // NOTE: Next 16.1.3 has no persistent dev-cache option (probed the zod
  // schema — turbopack.fileSystemCacheForDev does not exist here).
  experimental: {
    turbopackMemoryLimit: 1610612736,
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
