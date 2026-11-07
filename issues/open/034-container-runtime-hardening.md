---
name: "Container hardening + signal handlers"
id: "ISSUE-034"
labels: ["epic:observability", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-014"]
assignees: []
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
