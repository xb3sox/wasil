/**
 * Next.js instrumentation — runs once per server process boot (not during
 * build). Starts the background retention sweeper: first pass shortly after
 * boot, then every 6 hours. Deletes are idempotent cutoff-based deleteMany,
 * so multi-instance deployments simply no-op on overlap.
 *
 * Also initializes Sentry (server) when SENTRY_DSN is configured — fully
 * inert (zero SDK work) when the DSN is absent, so dev/self-host stay clean.
 */
export async function register(): Promise<void> {
  // register() runs in BOTH the Node.js and Edge runtimes. Only the Node.js
  // runtime needs anything here; the guard below is statically evaluated by
  // Turbopack/webpack per-runtime, so the Edge build drops the whole body —
  // without it, node:fs/node:path/node:crypto from config.ts get bundled
  // into the Edge instrumentation and spam "not supported in the Edge
  // Runtime" warnings on every dev compile.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Skip build phase (`next build` runs instrumentation with this env set).
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  // F-02 (audit): the production config gate existed but was never called, so
  // a prod deploy could boot without APP_URL/AUTH_SECRET — which silently
  // disables field encryption (crypto.ts) and breaks email links. Fail fast
  // here, once per server process boot.
  try {
    const { assertProductionConfig } = await import("@/lib/server/config");
    assertProductionConfig();
  } catch (err) {
    // Dynamic import: the logger pulls node:async_hooks — a static import
    // would land in the Edge instrumentation bundle and spam runtime warnings.
    const { logError } = await import("@/lib/server/logger");
    logError(err instanceof Error ? err.message : String(err));
    throw err; // hard crash — an unusable production config must not serve traffic
  }

  if (process.env.SENTRY_DSN) {
    try {
      const Sentry = await import("@sentry/nextjs");
      Sentry.init({
        dsn: process.env.SENTRY_DSN,
        environment: process.env.NODE_ENV ?? "development",
        tracesSampleRate: 0.1,
      });
    } catch (err) {
      const { logError } = await import("@/lib/server/logger");
      logError("[sentry] init failed", { err: err instanceof Error ? err.message : err });
    }
  }

  const SWEEP_INTERVAL_MS = 6 * 3600 * 1000;
  const BOOT_DELAY_MS = 60 * 1000;

  const tick = async (): Promise<void> => {
    try {
      const { runRetentionSweep } = await import("@/lib/server/retention");
      await runRetentionSweep();
    } catch (err) {
      const { logError } = await import("@/lib/server/logger");
      logError("[retention] sweep failed", { err: err instanceof Error ? err.message : err });
    }
  };

  const timer = setInterval(() => void tick(), SWEEP_INTERVAL_MS);
  // Don't hold the event loop open on shutdown — Next owns process lifetime.
  if (typeof timer.unref === "function") timer.unref();
  setTimeout(() => void tick(), BOOT_DELAY_MS).unref?.();
}
