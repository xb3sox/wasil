/** Default time in-flight work may take after shutdown starts. */
export const DEFAULT_DRAIN_TIMEOUT_MS = 30_000;

/**
 * The drain deadline from `WORKER_DRAIN_MS` (milliseconds), else 30 s. Set it
 * below the platform's stop grace period: Docker's is set by the runbook
 * (`--stop-timeout 45`), Cloud Run kills about 10 s after SIGTERM. A value
 * that is not a positive whole number is ignored.
 */
export function drainTimeoutFromEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
): number {
  const raw = env.WORKER_DRAIN_MS?.trim();
  if (!raw || !/^\d+$/.test(raw)) return DEFAULT_DRAIN_TIMEOUT_MS;
  const ms = Number(raw);
  return ms > 0 ? ms : DEFAULT_DRAIN_TIMEOUT_MS;
}
