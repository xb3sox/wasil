import "server-only";
/**
 * ISSUE-034 — container lifecycle policy (signals + crash exits).
 *
 * Three modes, chosen by env so the sandbox never fights the watchdog:
 *
 * 1. ENABLE_DRAIN=1 + production  → full deploy policy: SIGTERM/SIGINT
 *    drain (structured log, retention timer released, DB pool disconnected,
 *    grace window for in-flight requests + SSE client-disconnect handling
 *    in chat-engine, then exit 0); uncaughtException / unhandledRejection
 *    → structured log + exit 1 (Node guarantees nothing about process state
 *    after an uncaughtException — continuing risks silent corruption).
 * 2. Production without ENABLE_DRAIN (incl. the sandbox dev standalone,
 *    whose watchdog pkills with SIGTERM) → OBS-4 log-only behavior, exactly
 *    as before this module existed.
 * 3. Dev (NODE_ENV != production) → same OBS-4 log-only pair.
 *
 * Containers set ENABLE_DRAIN=1 in the Dockerfile (ISSUE-034); the sandbox
 * serve-production.sh never sets it, so watchdog restarts stay instant.
 */
import { ENABLE_DRAIN, IS_PROD, DRAIN_GRACE_MS } from "./config";

type LifecycleLogger = {
  logWarn: (msg: string, fields?: Record<string, unknown>) => void;
  logError: (msg: string, fields?: Record<string, unknown>) => void;
};

export function installLifecycleHandlers(
  log: LifecycleLogger,
  opts?: { timers?: NodeJS.Timeout[] },
): void {
  const timers = opts?.timers ?? [];

  // --- log-only pair (OBS-4): dev/sandbox default, byte-for-byte old behavior ---
  const installLogOnly = (): void => {
    process.on("unhandledRejection", (reason) => {
      log.logError("[process] unhandledRejection", { err: reason });
    });
    process.on("uncaughtException", (err) => {
      log.logError("[process] uncaughtException", { err });
    });
  };

  if (!(IS_PROD && ENABLE_DRAIN)) {
    installLogOnly();
    return;
  }

  // --- full deploy policy ---
  let draining = false;
  const drain = (signal: string): void => {
    if (draining) return;
    draining = true;
    log.logWarn(`[lifecycle] ${signal} received — draining`, { graceMs: DRAIN_GRACE_MS });
    // Release background timers first so nothing new is scheduled.
    for (const t of timers) {
      if (typeof t.unref === "function") t.unref();
    }
    // Grace window: in-flight HTTP + SSE finish (chat-engine's client-
    // disconnect path handles stream teardown); then close the DB pool and
    // exit 0. Hard exit bounds hung sockets that would block shutdown.
    setTimeout(() => {
      void (async () => {
        try {
          const { db } = await import("@/lib/db");
          await db.$disconnect();
        } catch {
          /* pool already gone — nothing to wait for */
        }
        log.logWarn("[lifecycle] drain complete — exiting 0");
        process.exit(0);
      })();
    }, DRAIN_GRACE_MS).unref?.();
  };

  process.on("SIGTERM", () => drain("SIGTERM"));
  process.on("SIGINT", () => drain("SIGINT"));

  process.on("uncaughtException", (err) => {
    log.logError("[lifecycle] uncaughtException — exiting 1 (post-exception state is undefined)", { err });
    process.exit(1);
  });
  process.on("unhandledRejection", (reason) => {
    log.logError("[lifecycle] unhandledRejection — exiting 1 (post-exception state is undefined)", { err: reason });
    process.exit(1);
  });
}
