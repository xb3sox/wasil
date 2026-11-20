import "server-only";

/**
 * ISSUE-126 (D38) — enqueue→worker poke channel, dependency-free on purpose.
 *
 * enqueue.ts must not import worker.ts (the worker pulls the handler graph —
 * chat engine, summaries — which routes should not drag in transitively).
 * This tiny module is the seam: the worker INSTALLS a poke callback at boot;
 * enqueue calls it best-effort. Without a worker (tests, JOBS_DISABLED) the
 * poke is a no-op and jobs simply wait for the poll interval — or for tests,
 * until they invoke runWorkerTick() explicitly.
 */

type Poke = () => void;

let poke: Poke | null = null;

/** Worker-side: install (or clear) the wake-up callback. */
export function setWorkerPoke(fn: Poke | null): void {
  poke = fn;
}

/** Producer-side: best-effort immediate wake-up (debounced inside the worker). */
export function notifyWorker(): void {
  try {
    poke?.();
  } catch {
    /* best-effort — the poll interval is the backstop */
  }
}
