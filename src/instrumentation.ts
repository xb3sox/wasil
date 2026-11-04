/**
 * Next.js instrumentation — runs once per server process boot (not during
 * build). Starts the background retention sweeper: first pass shortly after
 * boot, then every 6 hours. Deletes are idempotent cutoff-based deleteMany,
 * so multi-instance deployments simply no-op on overlap.
 */
export async function register(): Promise<void> {
  // Skip build phase (`next build` runs instrumentation with this env set).
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const SWEEP_INTERVAL_MS = 6 * 3600 * 1000;
  const BOOT_DELAY_MS = 60 * 1000;

  const tick = async (): Promise<void> => {
    try {
      const { runRetentionSweep } = await import("@/lib/server/retention");
      await runRetentionSweep();
    } catch (err) {
      console.error("[retention] sweep failed", err instanceof Error ? err.message : err);
    }
  };

  const timer = setInterval(() => void tick(), SWEEP_INTERVAL_MS);
  // Don't hold the event loop open on shutdown — Next owns process lifetime.
  if (typeof timer.unref === "function") timer.unref();
  setTimeout(() => void tick(), BOOT_DELAY_MS).unref?.();
}
