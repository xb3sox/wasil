import { withConsentManifest } from "@c15t/nextjs/build";
import path from "node:path";

import { FRAME_DENY_SOURCE, getSecurityHeaders } from "./src/lib/security";

import type { NextConfig } from "next";
import "./env.config";

const INTERNAL_PACKAGES = [
  "@workspace/analytics-web",
  "@workspace/api",
  "@workspace/auth",
  "@workspace/billing",
  "@workspace/billing-web",
  "@workspace/cms",
  "@workspace/email",
  "@workspace/db",
  "@workspace/flags",
  "@workspace/flags-web",
  "@workspace/i18n",
  "@workspace/monitoring-web",
  "@workspace/shared",
  "@workspace/storage",
  "@workspace/ui",
  "@workspace/ui-web",
];

const config: NextConfig = {
  reactStrictMode: true,
  /**
   * Self-contained server for the Docker image (apps/web/Dockerfile, ADR-011).
   * Traced from the monorepo root so workspace packages and the hoisted
   * node_modules are included.
   */
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  /** Auto-memoize components via React Compiler (Rust path in Turbopack) */
  reactCompiler: true,
  turbopack: {
    rules: {
      "*.svg": {
        loaders: ["@svgr/webpack"],
        as: "*.js",
      },
    },
  },

  images: {
    remotePatterns: [
      {
        hostname: "images.unsplash.com",
      },
    ],
  },

  /** Enables hot reloading for local packages without a build step */
  transpilePackages: INTERNAL_PACKAGES,
  experimental: {
    optimizePackageImports: INTERNAL_PACKAGES,
    /** Security-related upgrade reminders during dev/build (Next.js 16.4+) */
    agentUpgrade: "security",
    /** Reclaim stale Turbopack disk/memory during long dev sessions */
    turbopackGc: true,
    /** Keep soft navigations / Server Actions pending and retry on reconnect */
    useOffline: true,
    /** Faster React Compiler inside Turbopack (requires reactCompiler: true) */
    turbopackRustReactCompiler: true,
    /** Required when `[locale]` is the root layout (Next.js 16.3 pattern) */
    globalNotFound: true,
  },

  /**
   * Team and Channels moved under Settings (#95). Old links keep working, and
   * the query (`?connect=1`, `?connection=<id>`) is passed through.
   */
  async redirects() {
    return [
      { from: "members", to: "settings/team" },
      { from: "channels", to: "settings/channels" },
    ].map(({ from, to }) => ({
      source: `/:locale(ar|en)/dashboard/:organization/${from}`,
      destination: `/:locale/dashboard/:organization/${to}`,
      permanent: true,
    }));
  },

  /** The CSP is per request, set in src/proxy.ts. */
  async headers() {
    return [
      {
        source: "/:path*",
        headers: getSecurityHeaders({
          isProduction: process.env.NODE_ENV === "production",
          env: process.env,
        }),
      },
      {
        source: FRAME_DENY_SOURCE,
        headers: [{ key: "X-Frame-Options", value: "DENY" }],
      },
      {
        // Embedded on customer sites at a fixed, unversioned URL: cache for a
        // day and revalidate in the background, so a fix ships within a day.
        source: "/widget.js",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
          { key: "Content-Type", value: "text/javascript; charset=utf-8" },
          { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
        ],
      },
    ];
  },
};

export default withConsentManifest(config);
