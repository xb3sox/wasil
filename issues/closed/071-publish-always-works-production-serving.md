---
name: "Publish always works: production serving + race-hardened watchdog (v5.0)"
id: "ISSUE-071"
labels: ["epic:ep5-platform", "agent-ready", "production-grade", "priority:critical"]
depends_on: ["ISSUE-068"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-071 — Publish always works: production serving + race-hardened watchdog (v5.0)

## Overview
User report: "fix the root cause the cause publish always not working and ensure it
will be always working properly" — the public link https://wasil.space-z.ai/ returned
HTTP 500 "Failed" from the platform edge. Diagnosis found THREE stacked root causes,
all fixed in this issue:

1. **Build OOM (known from ISSUE-068, still live).** The platform publish flow
   (`.zscripts/build.sh`) ran beside the Turbopack dev server. Dev baseline anon
   memory had grown to ~1.8GB **at boot** — above the v4.2 guard (1.803GB) — so the
   guard restarted dev every few minutes (5+ restarts logged in one evening), and at
   20:42 the RSS-guard restart raced the build's startup (dev prewarm burst + build
   > 4GB) → kernel OOM killed the build again (dmesg pid 2162, empty
   `/tmp/build_fullstack_1794516131`). The v4.2 stand-down detects `next build`
   processes, but process detection lags the build's `mkdir` by seconds — the race
   was structural.
2. **Bind-address bug (new discovery).** Next's standalone `server.js` uses
   `process.env.HOSTNAME` as the bind address. Container runtimes (this sandbox AND
   the platform's FC runtime) always set `HOSTNAME` to the container hostname, so
   the server bound the container IP only — the gateway's `localhost:3000` upstream
   refused connections (observed live: server bound `21.0.9.120:3000`, localhost
   curl 000). On FC this fails the platform's own start.sh model (`${HOSTNAME:-0.0.0.0}`
   never engages because HOSTNAME is set) → Caddy :81 → dead upstream → FC 120s
   health-check timeout → deploy fails **even when the build succeeded**. This is
   the missing explanation for "publish ALWAYS not working" despite ISSUE-068's
   tarball proof.
3. **WAL packaging hazard (new discovery).** With WAL mode, most recent writes live
   in `db/custom.db-wal` (observed 1.85MB vs 430KB main). The platform packaging
   step copies `db/` with `cp -a` while the server may still be writing — a torn
   WAL ships a broken/partial production database.

## Current State & Identified Gap
- `wasil.space-z.ai` is served from the platform's FC deployment of the build.sh
  tarball; the sandbox only builds. Every failed build (mode 1) or failed FC health
  check (mode 2) leaves the public link in the "Failed" state.
- Port 3000 in the sandbox served `next dev` — a memory-hungry process whose
  dynamics (cold compiles, cache growth, guard restarts) made the preview flap and
  starved every publish build.

## Target Files & Path Scope
**Added:**
- `scripts/serve-production.sh` — single boot entrypoint for :3000: serves the
  production standalone artifact when present (forced `HOSTNAME=0.0.0.0`, absolute
  `DATABASE_URL`), falls back to legacy `next dev` when no artifact exists (fresh
  sandbox before the first build).
- `scripts/db-checkpoint.ts` — `PRAGMA wal_checkpoint(TRUNCATE)` helper (no-op on a
  quiet DB).
- `scripts/db-check.ts` — read-only DB inspector used for publish-safety checks.
**Modified:**
- `scripts/dev-watchdog.sh` — v5.0: supervises production (or legacy dev) on :3000;
  publish coordination is race-hardened — detects builds EARLY (build processes OR a
  fresh `/tmp/build_fullstack_*` dir without its tarball), stops `next dev` memory
  donors immediately, checkpoints the WAL repeatedly during the build, keeps :3000
  up through the whole publish, and swaps :3000 to the fresh artifact after a
  successful build (deferred restart if the server died mid-build; old artifact kept
  serving on a failed build). Prod RSS guard 1GB (steady ~300MB); dev fallback keeps
  the D18 1.803GB guard. Append-mode logs with 20MB rotation.
- `package.json` — `dev` boots via `serve-production.sh` (platform `dev.sh` →
  `bun run dev` lands on production serving after sandbox recycle); `build` pins the
  artifact's bind address (`sed … HOSTNAME → '0.0.0.0'`) so every produced tarball
  is FC-safe.
- `tsconfig.json` — exclude runtime-only `scripts/` from tsc (bun-executed; bun:sqlite
  has no ambient types; broke `next build` typecheck).
**Do Not Modify:**
- `.zscripts/*` (platform infra — read for understanding only), all `src/`.

## Implementation Constraints
- No new dependencies; coreutils/bun only.
- The preview stays UP during a publish build (v4.2 darkened it for the window).
- Never exec a restart from files `next build` is actively rewriting.
- Keep flock single-instance, restart backoff, and the 45s post-restart guard grace.

## Agent Self-Verification Commands
```bash
bash -n scripts/dev-watchdog.sh && bash -n scripts/serve-production.sh
# The decisive E2E (production :3000 + watchdog v5 live):
BUILD_ID=e2e-proof setsid -f bash .zscripts/build.sh > /tmp/build-e2e.log 2>&1
# expect: build.sh exit 0; tarball ~56MB; health polled every 5s during the build
#         returns 200 x40 (preview NEVER dark); dev-watchdog.log shows
#         "publish build detected — coordinating" → checkpoint lines →
#         "build finished — swapping :3000 to the fresh artifact" → prewarm.
# Packaged artifact checks:
tar -tzf /tmp/build_fullstack_e2e-proof.tar.gz | rg "db/"   # no .db-wal sidecars
# packaged db self-contained + demo agent present (scripts/db-check.ts on the
# extracted copy); packaged next-service-dist/server.js: hostname = '0.0.0.0'.
```

## Acceptance Criteria
- [x] E2E publish simulation: platform `.zscripts/build.sh` beside the live
      production server → **exit 0, 56MB tarball, 40/40 health polls 200 (preview
      never dark), zero new kernel OOM kills** (dmesg shows only the pre-fix kill).
- [x] Watchdog coordination logged: early detection → donor stop → 6 WAL
      checkpoints → post-build artifact swap → server up + prewarmed in ~7s.
- [x] Packaged DB self-contained (no WAL sidecars in the tarball; checkpointed
      main file; public-demo agent present) — packaged DB verified by extraction.
- [x] Bind fix verified twice: sandbox production boot binds `0.0.0.0:3000`
      (localhost health 200, latency 1-2ms) and the packaged `server.js` carries
      `hostname = '0.0.0.0'` for the FC runtime.
- [x] Production serving E2E: SSR landing renders (AR RTL hero + demo card),
      /login renders, demo login → full dashboard (nav, inbox with live demo
      conversations), widget config/session 200.
- [x] `bun run lint` 0 errors (5 pre-existing warnings in untouched files) ·
      `bun run typecheck` exit 0 · `bun run test` 275/275 (29 files).

## Honest Limitations
- The public link activation itself is platform-side: after this fix the next
  user-initiated publish must succeed end-to-end; the sandbox cannot trigger or
  verify the platform's FC deploy step.
- The post-build artifact swap restarts :3000 (~7s dark window after a successful
  publish) — deliberately chosen over serving from mid-build files.
- AUTH_SECRET remains per-deployment generated (D19): sessions reset on FC instance
  replacement until an AUTH_SECRET is configured in the deployment environment.
