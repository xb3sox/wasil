---
name: "Container hardening + signal handlers"
id: "ISSUE-034"
labels: ["epic:observability", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-014"]
assignees: []
github: ""
milestone: "v1.0-readiness"
---

# ISSUE-034 — Container hardening + signal handlers

## Overview
The proven deployment artifact (multi-stage `oven/bun:1` Dockerfile, standalone
output) has three production defects: it runs as **root**, has **no
HEALTHCHECK**, and **destroys-and-recreates schema on every boot** (`prisma db
push --accept-data-loss` in CMD). Additionally there are zero SIGTERM/
`unhandledRejection`/`uncaughtException` handlers in `src/` (grep: 0 matches), so
drain-on-deploy is unimplemented. Depends on ISSUE-014 for the migrations
baseline that replaces the destructive boot push.

## Current State & Identified Gap
- `Dockerfile:31` — `CMD ["sh","-c","bunx prisma db push --skip-generate
  --accept-data-loss || true; exec bun server.js"]`: boot-time destructive push,
  silent `|| true`, no USER, no HEALTHCHECK. Image otherwise sound (multi-stage,
  standalone, `/app/data` volume, Prisma engines copied).
- `src/instrumentation.ts` `register()` exists (retention sweeper + Sentry init)
  — the natural home for lifecycle handlers.
- SSE pipeline is disconnect-safe (`chat-engine.ts:698-729`) — drain can build
  on that rather than reinventing teardown.
- Gap: clean deploys, crash visibility, least privilege, boot safety.

## Target Files & Path Scope
**Create:**
- Signal-handling module imported from `src/instrumentation.ts` (or in-file) —
  see Requirements 4.
- `.dockerignore` — exclude `node_modules`, `.next`, `db/*.db*`, `.env*`, `.auth-secret`,
  `upload/`, `agent-ctx/`, dev logs from the build context (file verified absent).
**Modify:**
- `Dockerfile` — USER, HEALTHCHECK, CMD replacement.
- `src/instrumentation.ts` — register SIGTERM/unhandledRejection/
  uncaughtException handlers.
- `.env.example` — document the guarded-push opt-in flag (Requirement 3).
- `src/lib/server/config.ts` — schema-validate the new flag (F-21 pattern).
**Do Not Modify:**
- `scripts/dev-watchdog.sh`, `scripts/load-validate.sh` (sandbox-only tools),
  `chat-engine.ts` SSE internals (drain coordinates via existing disconnect
  paths), the Caddyfile (sandbox gateway — N/A externally).

## Detailed Technical Requirements
1. `USER` — the `bun` user ships in `oven/bun:1`; chown/chmod `/app/data` in the
   image so the volume is writable non-root.
2. `HEALTHCHECK` — hit `/api/health` (db check included) with sane
   interval/timeout/retries; no new endpoint required.
3. Remove boot-time `prisma db push --accept-data-loss` from CMD: default CMD is
   `exec bun server.js` only, after ISSUE-014's `migrate deploy` is the
   documented deploy step; if a push bootstrap must remain, gate it behind an
   explicit env opt-in (e.g. `BOOTSTRAP_DB=1`) with a loud startup warning and
   drop `|| true` so failures are visible.
4. Handlers in `register()` (Node runtime branch): SIGTERM → stop accepting
   connections, let in-flight requests finish, drain SSE streams (coordinate
   with the `chat-engine.ts` disconnect path), close DB pool, exit 0;
   `unhandledRejection`/`uncaughtException` → log structured (use the ISSUE-018
   logger if it has landed; else `console.error` with a marker) then exit 1.
5. Keep everything inert in dev: handlers must not fight the sandbox dev server
   or watchdog (guard on `NODE_ENV`/entrypoint as needed).
6. `.dockerignore` per the Create list — keeps secrets (`.env`, `.auth-secret`),
   runtime DBs, and dev debris out of image layers and build context.

## Implementation Constraints
- **Verification honesty (be precise about where):** `docker build`/`run` is
  likely UNAVAILABLE in the sandbox (builds beside the dev server on :3000 are
  banned — D18b; docker may not exist). Container-level ACs are verified by the
  CI job (cross-ref ISSUE-004) or documented local-docker evidence pasted in the
  PR. The signal-handler logic IS sandbox-verifiable — see commands below.
- Out of scope: k8s/orchestration, docker-compose, image size golf, Caddyfile,
  log shipping (ISSUE-018/019 own logging/Sentry).

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/health   # 200 (healthcheck target exists)
# signal-handler harness (sandbox-verifiable):
bun -e "process.on('SIGTERM',()=>{console.log('DRAIN');process.exit(0)});console.log('UP');setTimeout(()=>{},60000)" & sleep 0.5; kill -TERM %1; wait %1; echo "exit=$?"
grep -n "HEALTHCHECK\|USER " Dockerfile
docker build -t wasil-check . 2>&1 | tail -1 || echo "docker unavailable — CI verifies (ISSUE-004)"
```

## Acceptance Criteria
- [ ] Image runs as non-root; `/app/data` writable; HEALTHCHECK passes.
- [ ] `.dockerignore` covers env/secrets, `db/*.db*`, `node_modules`, `.next`.
- [ ] CMD no longer contains `--accept-data-loss`; migrate deploy documented or
      guarded push behind explicit opt-in with loud warning.
- [ ] SIGTERM drains connections + SSE and exits 0 (harness evidence);
      unhandled rejection/exception exit non-zero with structured log.
- [ ] Dev/sandbox behavior unchanged (watchdog, dev server unaffected).
- [ ] Container-level evidence from CI (ISSUE-004 job) or documented local
      docker run pasted in the PR.

## Context & Hints for AI Agents
- `exec bun server.js` in CMD matters: without `exec`, bun isn't PID 1's child
  correctly and SIGTERM never reaches the server — preserve it.
- Don't over-engineer drain: Next standalone handles stop-accepting via server
  close; your job is invoking it + waiting + SSE teardown hooks.
- Related: ISSUE-014 (migrations — prerequisite), ISSUE-018 (logger for crash
  logs), ISSUE-004 (CI docker job), ISSUE-036 (gate requires this evidence).

---

## Steps executed (2026-11-16 close)
1. **Spec-vs-reality reconciliation first**: the issue predated both
   ISSUE-035's `next/font` work and the observability waves —
   `.dockerignore` already existed (verified, extended rather than created)
   and `unhandledRejection`/`uncaughtException` log-only handlers already
   lived in `instrumentation.ts` (OBS-4, documented "do NOT exit" rationale).
   The blanket "handlers exit 1" requirement would have fought both the
   OBS-4 decision and the sandbox watchdog — resolved as ADR **D33**:
   env-gated lifecycle (`ENABLE_DRAIN`), three explicit modes.
2. `src/lib/server/lifecycle.ts` created: containers (`ENABLE_DRAIN=1` +
   production) get SIGTERM/SIGINT drain (structured log → retention timer
   released → grace window `DRAIN_GRACE_MS` for in-flight HTTP + SSE →
   `db.$disconnect()` → exit 0) and crash exits (uncaughtException /
   unhandledRejection → structured log + exit 1); production-without-flag
   and dev keep the OBS-4 log-only pair byte-for-byte.
3. `instrumentation.ts` delegates to `installLifecycleHandlers()` (single
   owner — no duplicate `process.on` listeners); the `tick` retention
   function was preserved (an editing slip dropped it mid-edit and was
   restored before commit; typecheck green).
4. `config.ts` gains schema-validated flags (F-21 pattern — no direct
   process.env reads): `BOOTSTRAP_DB`, `DRAIN_GRACE_MS`, `ENABLE_DRAIN`;
   `.env.example` documents all three with the sandbox-doesn't-set-drain
   note.
5. `Dockerfile` hardening: `USER bun` + `chown /app/data` (req 1);
   `HEALTHCHECK` on `/api/health` (30s/5s/40s-start/3-retries — the real
   db-liveness probe) (req 2); CMD no longer contains an unconditional
   `--accept-data-loss` push — default boot is `exec bun server.js` only;
   `BOOTSTRAP_DB=1` runs the push with a loud WARNING and `exit 1` on
   failure (`|| true` gone) (req 3); `ENV ENABLE_DRAIN=1 DRAIN_GRACE_MS=10000`
   so deployed containers get the drain while `exec` keeps bun PID-1-adjacent
   for signal delivery.
6. `.dockerignore` extended: `.auth-secret` (generated secret persisted
   beside the DB — never bake into a layer), `agent-ctx`, `db/*.db-wal`,
   `db/*.db-shm` (spec's create-item was stale; the file existed).

## Evidence (sandbox-verifiable parts)
- **SIGTERM drain → exit 0** (harness, real module): `UP` → kill -TERM →
  `W: [lifecycle] SIGTERM received — draining {"graceMs":500}` →
  `W: [lifecycle] drain complete — exiting 0` → `DRAIN_EXIT=0`.
- **Crash → exit 1** (harness): uncaught `Error("boom")` →
  `E: [lifecycle] uncaughtException — exiting 1 ...` → `CRASH_EXIT=1`.
- **Dev parity** (harness, no ENABLE_DRAIN): crash → `E: [process]
  uncaughtException` (OBS-4 log-only) → exit 0; no drain logs on TERM —
  watchdog restarts stay instant.
- `bun run verify` exit 0 — lint 0E/20W, tsc 0, 371 passed / 2 todo;
  `/api/health` 200 post-change; `grep -n "HEALTHCHECK\|^USER \|BOOTSTRAP_DB"`
  Dockerfile rows present; `accept-data-loss` appears only inside the
  gated warning path.
- **Container-level ACs are implemented-not-verified here** (honesty per
  this issue's own constraint): no Docker daemon in the sandbox; docker
  build/run + HEALTHCHECK proof lands with the first CI job or local-docker
  run (cross-ref ISSUE-004). Harness quirk noted: `bun -e` does not deliver
  SIGTERM to registered handlers (exit 143) — harness must run from a file;
  scripts use files.

## Done when
- [x] Image runs as non-root (`USER bun`, `/app/data` chowned); HEALTHCHECK
      on the real probe (container-level paste pending first docker run)
- [x] `.dockerignore` covers env/secrets, `db/*.db*`, `node_modules`,
      `.next`, `.auth-secret`, `agent-ctx`
- [x] CMD no longer unconditionally destroys schema; BOOTSTRAP_DB=1 opt-in
      with loud warning + visible failure; migrate deploy documented as the
      ISSUE-014 deploy step
- [x] SIGTERM drains + exits 0 (harness pasted); uncaught crash exits 1
      with structured log (harness pasted); unhandledRejection same
- [x] Dev/sandbox behavior unchanged (dev harness pasted; watchdog pkills
      untouched — ENABLE_DRAIN absent in serve-production path)
- [ ] Container-level evidence from CI (ISSUE-004 job) or documented local
      docker run — **deliberately left unchecked**: cannot honestly claim
      what this sandbox cannot run; recorded as implemented-not-verified

## Verification
- Harness runs (above) · `bun run verify` exit 0 · health 200 ·
  Dockerfile/`.dockerignore`/`.env.example` greps. ADR: DECISIONS.md D33.

## Honest residual
- Container ACs (non-root write test, HEALTHCHECK pass, boot without
  BOOTSTRAP_DB) await the first real docker run — flagged for ISSUE-036's
  gate as implemented-not-verified, not green.
- Drain's SSE teardown relies on client-disconnect firing when the
  listener stops accepting; chat-engine internals untouched per spec.
