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
        // ISSUE-019 req 2: release = git sha via SENTRY_RELEASE, set at boot
        // (documented in .env.example); matches the client init and the CI
        // sourcemap upload so events group on the exact deployed artifact.
        release: process.env.SENTRY_RELEASE,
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

  // OBS-4 + ISSUE-034: crash/signal policy lives in lifecycle.ts —
  // ENABLE_DRAIN=1 (containers) gets the full deploy policy (SIGTERM drain
  // → exit 0; uncaught crash → structured log + exit 1); dev/sandbox keeps
  // the OBS-4 log-only pair, byte-for-byte (watchdog owns restarts there).
  const logger = await import("@/lib/server/logger");
  const { installLifecycleHandlers } = await import("@/lib/server/lifecycle");
  const timer = setInterval(() => void tick(), SWEEP_INTERVAL_MS);
  // Don't hold the event loop open on shutdown — Next owns process lifetime.
  if (typeof timer.unref === "function") timer.unref();
  installLifecycleHandlers(logger, { timers: [timer] });
  setTimeout(() => void tick(), BOOT_DELAY_MS).unref?.();

  // ISSUE-126 (D38): durable job queue + outbox dispatcher worker. Same
  // poller model as the retention sweep (proven here since ISSUE-034): a 3s
  // unref'd interval + a debounced poke channel from enqueueJob, so fresh
  // jobs run within ~50ms instead of a full interval. JOBS_DISABLED=1 boots
  // a web-only instance. Fully inert in tests (never imported — suites drive
  // runWorkerTick() explicitly against the throwaway DB).
  const { startJobWorker } = await import("@/lib/server/jobs/worker");
  startJobWorker();
}

/**
 * OBS-1 (audit): Next's request-error hook — unhandled route-handler failures
 * were invisible to Sentry (only register()-scoped init existed). Same
 * DSN-gating + lazy-import style as register(): inert (no SDK work, no
 * import) when the DSN is absent. Param shapes mirror Next's
 * InstrumentationOnRequestError structurally (its `errorRequest` payload is
 * exactly what captureRequestError expects).
 */
export async function onRequestError(
  err: unknown,
  request: Readonly<{ path: string; method: string; headers: Record<string, string | string[] | undefined> }>,
  context: Readonly<{ routerKind: string; routePath: string; routeType: string }>,
): Promise<void> {
  if (!process.env.SENTRY_DSN) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.captureRequestError(err, request, context);
}
