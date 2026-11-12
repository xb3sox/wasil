---
name: "Publish pipeline OOM: build-aware watchdog stand-down (v4.2)"
id: "ISSUE-068"
labels: ["epic:observability", "agent-ready", "production-grade", "priority:critical"]
depends_on: ["ISSUE-067"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-068 — Publish pipeline OOM: build-aware watchdog stand-down

## Overview
User report: publish of https://wasil.space-z.ai/ failed — "Sorry, there was a
problem deploying the code." Evidence in-sandbox: two platform build attempts
produced EMPTY build dirs (`/tmp/build_fullstack_1794487851` 12:50,
`/tmp/build_fullstack_1794488778` 13:06 — no tarball) and `dmesg` recorded a
kernel OOM kill (pid 6041, anon 1.64 GB, uptime 1108 s ≈ 13:06:57). Root cause:
the platform's publish flow runs `.zscripts/build.sh` (`bun run build`) **beside
the live dev server** — dev (1.4–1.8 GB anon) + `next build` (>1.6 GB peak)
exceeds the 4 GB sandbox → the kernel kills the build → deploy fails. This is
the documented D18b failure mode, made deterministic by the publish flow never
stopping dev.

## Current State & Identified Gap
- The watchdog (v4.1) kept the dev server alive through builds (its whole job
  is keeping dev up) — directly feeding the OOM.
- ISSUE-067's flock had a child-fd leak: `restart_server`'s setsid child
  inherited fd 9, so the dev chain held the single-instance lock forever and
  every future watchdog spawn self-exited (found live: lock held by `bun`
  4819, no watchdog process, pidfile stale with a RECYCLED pid whose
  `kill -0` falsely succeeded).

## Target Files & Path Scope
**Modify:**
- `scripts/dev-watchdog.sh` — (a) build-aware stand-down: when `next build` or
  `bun run build` runs, stop dev, skip health/memory supervision until the
  build ends, then resume (dev returns via the normal health check);
  (b) restart_server closes fd 9 in the spawned child (`exec 9>&-`);
  (c) version bump v4.2.
- `package.json` — self-arm spawns the watchdog unconditionally (flock
  arbitrates); the pidfile fast path was removed (recycled-pid false positive).
**Do Not Modify:**
- `.zscripts/*` (platform infra — build.sh/start.sh belong to the platform),
  next.config.ts, all src/.

## Detailed Technical Requirements
1. During a platform publish, the build gets the sandbox's memory: dev is
   stopped within one 15 s poll of the build starting. Preview is dark for the
   build window (~1–2 min) — publish success beats preview uptime there.
2. After the build's processes vanish, normal supervision resumes and dev
   comes back automatically (120 s backoff applies).
3. The flock single-instance lock must NEVER be inherited by the dev-server
   chain (it outlives the watchdog); only the watchdog and its short-lived
   loop children may hold it.
4. Arming must not depend on pidfile liveness (PID recycling defeats it);
   flock is the only arbiter.

## Implementation Constraints
- Keep diffs minimal; no new dependencies (flock/pkill are coreutils/procps).
- Never weaken the memory guard or the restart logic themselves.

## Agent Self-Verification Commands
```bash
bash -n scripts/dev-watchdog.sh
# E2E (dev + watchdog up): run the platform's own build with a test BUILD_ID
BUILD_ID=sandbox-test setsid -f bash .zscripts/build.sh > /tmp/build-test.log 2>&1
# expect in dev-watchdog.log: "production build detected — stopping dev"
# expect: /tmp/build_fullstack_sandbox-test.tar.gz produced (~43 MB)
lsof /tmp/wasil-dev-watchdog.lock   # holder = the watchdog pid, not the dev chain
```

## Acceptance Criteria
- [x] E2E proof: with dev + watchdog live, `.zscripts/build.sh` completed —
      stand-down logged at 13:14:47, 43 MB tarball produced 13:15:36, no OOM;
      dev returned at 13:17:37 and `/api/health` 200.
- [x] Lock-leak fixed: lock holder is the watchdog pid only after a restart
      cycle (lsof evidence).
- [x] Arming fixed: unconditional spawn + flock arbitration; recycled-pid
      false positive eliminated.
- [x] `bun run lint` 0 errors · typecheck exit 0 · 269/269 tests.

## Landed (2026-11-13)
- Watchdog v4.2 (build-aware stand-down + fd-9 close) + unconditional self-arm.
- Consequence for the published URL: the next platform publish of this
  workspace builds beside dev WITHOUT the OOM → the stale-artifact 500
  (ISSUE-067) clears with the same publish.
