---
name: "Preview outage: self-arming flock-guarded dev watchdog + production artifact verification"
id: "ISSUE-067"
labels: ["epic:observability", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-067 — Preview outage fix: self-arming dev watchdog

## Overview
User report: "preview not working". Diagnosis found TWO independent root causes:

1. **Preview (sandbox):** a sandbox recycle wiped the manually-started watchdog;
   the platform's lazy dev boot has NO memory guard, and next-server ballooned
   to **2,034,248 KB anon RSS** (> the 1.72 GB kernel-kill line from D18) —
   alive but thrashing, so the preview hung/failed intermittently. The
   watchdog's protections (restart at limit, dev.log.prev preservation) only
   exist when a human remembers to re-arm it after every recycle.
2. **Published (wasil.space-z.ai):** 500 "Failed" page = the platform's
   stale standalone artifact predating the D19 boot fix (it crashes at boot
   when only `DATABASE_URL` is set — documented in D19's consequence:
   "needs one redeploy"). Not a code bug in the current repo.

## Current State & Identified Gap
- Watchdog required a manual `setsid` start after every sandbox recycle.
- The platform boots dev by re-running `bun run dev` (package.json) — that is
  the reliable hook to re-arm the watchdog automatically.
- Multi-invocation hazard: platform boot + manual runs can both reach the
  watchdog script → two supervisors alternating restarts on port 3000
  (observed as transient ERR_CONNECTION_REFUSED during a mid-flight boot
  handoff).

## Target Files & Path Scope
**Modify:**
- `scripts/dev-watchdog.sh` — flock single-instance lock (fd 9, /tmp) +
  `dev-watchdog.pid` liveness marker; nothing else changes (v4.1 behavior).
- `package.json` — `dev` script self-arms the watchdog (pidfile fast path,
  flock arbitrates), then boots next dev unchanged.
- `.gitignore` — `dev-watchdog.pid`.
**Do Not Modify:**
- `.zscripts/*` (platform infra), watchdog restart/backoff/prewarm logic,
  next.config.ts, all src/.

## Detailed Technical Requirements
1. After any sandbox recycle, the FIRST `bun run dev` (platform or human)
   arms the watchdog with zero manual steps.
2. Exactly one watchdog instance ever — flock held for the loop's lifetime;
   second invocations exit 0 silently.
3. Watchdog restarts (`bun run dev` re-invocation) must not spawn a second
   watchdog — pidfile fast path skips; flock backstops.
4. Server boot must never DEPEND on the watchdog arm succeeding (guard is
   `||`-guarded; worst case = status quo).

## Implementation Constraints
- Keep diffs minimal; no new dependencies (flock is coreutils).
- The platform's dev.sh lifecycle is unknown/undocumented — the guard must be
  safe under ANY invocation pattern (proven: platform boot correctly skipped
  spawning when a live pidfile existed).

## Agent Self-Verification Commands
```bash
bash -n scripts/dev-watchdog.sh
setsid -f bash scripts/dev-watchdog.sh < /dev/null > /dev/null 2>&1
bash scripts/dev-watchdog.sh; echo $?   # second instance exits 0 immediately
ps -eo pid,args | grep -c "[b]ash scripts/dev-watchdog.sh"   # 1 real (+wrapper cmdlines)
curl -s http://localhost:3000/api/health  # 200
```

## Acceptance Criteria
- [x] Self-arm proven: fresh `bun run dev` boot spawned watchdog + wrote pidfile.
- [x] Single-instance proven: direct second invocation exits 0; flock holds.
- [x] Preview golden path green after fix (browser: login → dashboard, zero errors).
- [x] Production artifact verified green in-sandbox: `bun run build` (52 s) →
      standalone server.js booted exactly like start.sh (packaged DB,
      NODE_ENV=production, PORT/HOSTNAME/DATABASE_URL) → health `db:up`,
      login/plans/landing all 200, D19 per-deployment secret fallback fired
      in the log (the exact code path the stale deployed artifact lacks).
- [x] `bun run lint` 0 errors · typecheck exit 0 · 269/269 tests.

## Landed (2026-11-13)
- Watchdog v4.1 + pidfile + flock lock; `dev` self-arm; `.gitignore` pid.
- Publish status: repo HEAD contains the fix; the live 500 on
  https://wasil.space-z.ai/ clears the next time the platform publishes this
  workspace (artifact re-builds from HEAD and boots — verified locally).
