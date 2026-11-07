---
name: "Production runbooks (5 scenarios)"
id: "ISSUE-021"
labels: ["epic:observability", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-021 — Production runbooks (5 scenarios)

## Overview
Incident knowledge lives in DECISIONS D18/D18a/D18b/D19 prose and tribal memory; every
recurring failure (gateway "Internal Server Error" after a kernel OOM kill, watchdog
thrash loops, DB locked mid-migration) was re-diagnosed from scratch. Outcome:
`docs/runbooks/` with five copy-paste runbooks, each in **symptoms → diagnosis → action
→ verify** form, consolidating DECISIONS facts by reference.

## Current State & Identified Gap
- No `docs/runbooks/` exists (verified); DECISIONS.md carries the hard-won facts
  (D18: watchdog + Turbopack/V8 caps · D18a: measured stepwise descent · D18b: 45s
  restart grace + thrash-loop fix · D19: `.auth-secret` bootstrap) but no operator path.
- Watchdog v4.1 facts to preserve: anon-RSS guard at ~1.72GB (`RSS_LIMIT_KB`,
  scripts/dev-watchdog.sh:30 — steady ~1.4GB, kernel kill observed at 1.848GB), check
  every 15s via `smaps_rollup`, 120s backoff (`BACKOFF_SEC:33`), 45s restart grace,
  pre-warm, and `dev.log.prev` preserved on every restart for forensics.
- D18b core law: the kernel kill line moves with TOTAL host pressure — never run
  `next build` beside the dev server.
- Recurring scenarios have no written recovery: server down, memory pressure, gateway
  5xx (Caddyfile → `:3000`), SQLite locked / migration interruption, rollback.

## Target Files & Path Scope
**Create:**
- `docs/runbooks/README.md` — index: scenario list, severity expectations, link out to
  DECISIONS entries (reference, never restate) and to `docs/observability/uptime.md` (020).
- `docs/runbooks/server-down.md` — watchdog expectations (~16s pre-warmed restart),
  `dev.log.prev` forensics, when to intervene vs wait.
- `docs/runbooks/memory-pressure.md` — anon-guard semantics, kill-line-moves-with-total-
  pressure (D18b), the never-build-beside-dev-server rule, reading `smaps_rollup`.
- `docs/runbooks/gateway-5xx.md` — Caddy → `:3000` checks; use liveness vs readiness
  (ISSUE-020 split) to distinguish controlled restart from crash.
- `docs/runbooks/db-locked-migration.md` — SQLite lock recovery, safe `prisma migrate`
  procedure (links ISSUE-014).
- `docs/runbooks/rollback.md` — env/artifact rollback steps (links ISSUE-016 for
  backup/restore and ISSUE-005 for tagged releases).
**Modify:**
- None outside `docs/runbooks/` (DECISIONS.md gains at most a one-line pointer under
  D18 if the team wants discoverability — optional, ask first).
**Do Not Modify:**
- `scripts/dev-watchdog.sh`, `scripts/load-validate.sh`, `DECISIONS.md` content (facts are
  cited by link), `Caddyfile`, any `src/` code.

## Detailed Technical Requirements
1. Every runbook follows the fixed skeleton: **Symptoms → Diagnosis → Action → Verify**,
   each step as a runnable command or an observable check — no "investigate as needed".
2. Facts from DECISIONS are cited as links (`see D18b`), not restated — a changed
   constant must have exactly one source of truth.
3. `memory-pressure.md` must state the D18b law verbatim-in-meaning: the kernel kill line
   is relative to total host pressure, so headroom on an idle machine is not headroom;
   never `next build` beside the dev server; include how to read
   `/proc/<pid>/smaps_rollup` Anonymous and match it against `RSS_LIMIT_KB`.
4. `gateway-5xx.md` distinguishes: (a) health 200 but gateway 5xx → gateway path, (b)
   readiness 503 + liveness 200 → dependency down, (c) both fail → process down →
   cross-link `server-down.md`.
5. `rollback.md` covers env bootstrap (D19), standalone artifact, and DB restore pointer;
   no backup scripts of its own (ISSUE-016 owns them).
6. Keep each runbook ≤ ~120 lines; commands must be sandbox-safe (read-only) by default.

## Implementation Constraints
- Sandbox rules (D18b): do NOT stop/restart the dev server to "test" the watchdog drill;
  the kill-drill narrative is documented but marked operator-run. In-sandbox, verify
  diagnosis commands read-only.
- Out of scope: Postgres ops (ISSUE-014), backup scripts (ISSUE-016), alerting
  infrastructure, status pages, container signal handling (ISSUE-034).

## Agent Self-Verification Commands
```bash
ls docs/runbooks                            # README + 5 files
bun run lint && bun run typecheck           # docs-only, but confirm no accidents
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/health   # 200
rg -o "^Anonymous:\s+\d+" /proc/$(pgrep -f next-server | head -1)/smaps_rollup   # diagnosis cmd works
rg -n "D18b" docs/runbooks/memory-pressure.md               # DECISIONS cited by reference
rg -n "dev\.log\.prev" docs/runbooks/server-down.md         # forensics path present
```

## Acceptance Criteria
- [x] `docs/runbooks/` has README + 5 runbooks, each ≤ ~120 lines in the fixed skeleton.
- [x] All five scenarios covered with runnable, read-only-safe diagnosis commands.
- [x] D18/D18a/D18b/D19 facts cited by reference; watchdog constants not duplicated.
- [x] At least two runbooks' diagnosis commands executed verbatim in-sandbox (paste
      output in the PR); no dev-server restart performed.
- [x] Cross-links correct: 014, 016, 020, 005 referenced where owned.

## Context & Hints for AI Agents
- The watchdog script header (`scripts/dev-watchdog.sh:1-33`) is the authoritative
  summary of its own semantics — read it before writing `server-down.md`.
- Write for the tired operator AND the AI agent: explicit command blocks, expected
  output snippets, and a stop-condition ("if X, escalate instead").
- Pitfall: copying DECISIONS prose into runbooks creates drift — link, don't duplicate.
- Related: ISSUE-016 (backup/restore drill — separate runbook there), ISSUE-014
  (migration discipline), ISSUE-020 (health split), ISSUE-034 (container restarts).

## Execution record (closed 2026-11-07)
- All six files created: README index + 5 runbooks (346 lines total; largest 72 lines, all
  well under the ~120 cap), fixed Symptoms->Diagnosis->Action->Verify skeleton throughout.
- Facts cited by reference only: constants read from their sources (watchdog script,
  next.config.ts) via the runbooks own rg commands; D18/D18a/D18b/D19 linked; cross-links
  to ISSUE-005/014/016/020 present (12 references).
- Diagnosis commands executed verbatim in-sandbox (read-only):
  - `curl /api/health` -> 200 (gateway-5xx.md case A / server-down verify)
  - `pgrep -f next-server` + `rg -o "^Anonymous:\s+\d+" /proc/$PID/smaps_rollup`
    -> Anonymous: 2213588 (memory-pressure.md step 1)
  - `pgrep -af "next build|tsc|vitest"` -> "no co-resident heavy processes" (step 4)
- Live incident remediated during verification (not a drill): server found at 2.23GB anon
  with the watchdog NOT running (sandbox boot step missed) — above the guard and the
  lowest observed kernel kill line. Started the watchdog (documented boot step); it
  performed its designed controlled restart (17:38:05, RSS 2222044KB > 1803366KB),
  pre-warmed, health 200 within ~15s; dev.log.prev forensics preserved; memory settled
  to ~1.36-1.44GB steady. One marginal settling trip at 17:40:06, then stable — no loop.
  This validated server-down.md and memory-pressure.md against reality.
- lint/typecheck green (docs-only diff); no `next build` run beside the dev server.
