---
name: "Mission stamp exemption covers audit/ QA artifacts; /api/mission route contract pinned by tests"
id: "ISSUE-102"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-102 — Mission stamp exemption (audit/) + /api/mission route tests + doc reconciliation

## Overview
Post-ISSUE-100 hardening wave for Mission Control (D27/D28), found by a fresh
read-only audit. Three defects, none architectural: (1) the verification-stamp
bookkeeping exemption does not recognize `audit/` QA evidence screenshots, so
the screenshot-only commit `3390ed2` triggers a **false drift banner** in the
UI; (2) `GET /api/mission` has **zero route-level tests** — only the pure
compute math is pinned (`mission-compute.test.ts`), leaving auth, TTL cache,
stale-cache fallback, and the missing-state 500 unpinned; (3) three doc
surfaces drifted from reality (README "indexed D1–D19", ADR index table
stopping at D19, CHANGELOG standing-verification table stuck at 139 tests).

## Current State & Identified Gap
- `src/app/api/mission/route.ts` `BOOKKEEPING_PATH` = `mission/|issues/|docs/|AGENTS.md|mission.yml`.
  Commit `3390ed2` changed only `audit/mission-100-*.png` → every-file test fails →
  `bookkeepingOnly=false` → drift banner shown although no code changed.
  Screenshots are evidence artifacts, not code — same class as `docs/`.
- No `tests/integration/mission-route.test.ts` exists; route behaviors
  (401 gate, 200 shape, `no-store`, 15s TTL, stale-cache fallback, missing-state
  500) are untested.
- `README.md` line 34 says "indexed D1–D19"; `docs/decisions/DECISIONS.md` index
  table stops at D19 while the body defines D1–D28; `docs/CHANGELOG.md`
  "Verification (standing)" claims 139 tests (actual: 340 passed / 2 todo).

## Target Files & Path Scope
- **Modify:** `src/app/api/mission/route.ts` (add `audit/` to exemption; export
  `BOOKKEEPING_PATH` + pure `isBookkeepingOnly` helper for deterministic tests).
- **Create:** `tests/integration/mission-route.test.ts`.
- **Modify:** `README.md` (ADR count line), `docs/decisions/DECISIONS.md` (index
  rows D20–D28), `docs/CHANGELOG.md` (standing table + ISSUE-102 entry),
  `docs/traceability-matrix.md` (D27/D28 postdate note), `issues/README.md`
  (next-free-ID + index row).
- **Do Not Modify:** `src/lib/mission/compute.ts` (pinned math — extend only via
  its own tests if ever needed), `src/components/app/mission/*` (UI unchanged —
  the fix is server-side truth, not cosmetic suppression), `.zscripts/**`,
  `mission/state.json` (only via `bun run mission:reconcile`).

## Detailed Technical Requirements
1. Exemption: `audit/` joins bookkeeping paths; predicate exported unchanged in
   behavior for non-audit paths (`changed.length > 0 && every(BOOKKEEPING_PATH)`).
2. Route tests (integration harness, route handlers as plain functions):
   401 unauthenticated (CSRF-proof header present, no session) · 200 happy path
   with full snapshot shape + `Cache-Control: no-store` · immediate second read
   served from TTL cache (same `computedAt`) · missing state file with NO cache
   ⇒ honest 500 · missing state file WITH cache ⇒ stale-cache fallback 200 ·
   pure `isBookkeepingOnly` cases incl. `audit/` exemption and code-change
   rejection.
3. Doc reconciliation exactly as scoped; no prose rewrites beyond the drift.
4. D28 law intact: exemption is about *code vs evidence artifacts*, never about
   suppressing real drift; `--with-tests` demotion and stamp law untouched.

## Implementation Constraints
- No new dependencies. No UI changes. No schema changes. Minimal diffs.
- Never weaken the drift law: any `src/`/`tests/`/config change in the
  stamp→HEAD range must still restore the banner (test pins this).
- Constitution §2: baseline recorded before change (`bun run verify` green:
  35 files / 340 passed / 2 todo, 2026-11-15).

## Agent Self-Verification Commands
- `bun run lint` · `bun run typecheck` · `bun run test` (or `bun run verify`)
- `bun run tracker:verify` (index ↔ disk consistency after the index edit)
- `bun run mission:reconcile --with-tests` (stamp advance; regression demotion live)

## Acceptance Criteria
- [x] `audit/*.png`-only ranges no longer report stamp drift; code ranges still do (test-pinned).
- [x] Route contract pinned: 401 / 200 shape / no-store / TTL / stale fallback / 500-missing.
- [x] `isBookkeepingOnly` pure cases green (exempt set + rejection set).
- [x] README/ADR-index/standing-table drift reconciled; traceability note added.
- [x] `bun run verify` green; tracker:verify green; reconcile --with-tests green.

## Verification evidence (2026-11-15)

| Check | Command | Raw output |
|---|---|---|
| Full suite | `bun run verify` | exit 0 — `Test Files  36 passed \| 1 skipped (37)` · `Tests  349 passed \| 2 todo (351)` · `Duration  5.56s` |
| Lint | `bun run lint` | `✖ 20 problems (0 errors, 20 warnings)` — all pre-existing (ISSUE-091–100 waves) |
| Types | `bun run typecheck` | exit 0 (inside verify chain) |
| Tracker index | `bun run tracker:verify` | green — index ↔ disk consistent, next free ID 103 |
| Stamp | `bun run mission:reconcile --with-tests` | stamp advanced to the ISSUE-102 wave commit; regression demotion live; history event written to `mission/state.json` |

Audit-claim root cause: the fresh audit's "reconcile logs `ission]`" observation
is a tooling artifact, not a code bug — ANSI stripping in the output-capture
pipeline over-matches bare `[m` (probe: `printf '[mission] raw\n'` displays as
`ission] raw`; `cat -v` proves the emitted bytes are intact). Source verified
correct at scripts/mission-reconcile.ts lines 40–161; no fix needed. Recorded
to keep the audit honest and prevent re-raising the false positive.

## Context & Hints for AI Agents
- The route reads `mission/state.json` via candidates `["mission/state.json",
  "../mission/state.json"]` — in tests (cwd = repo root) the first candidate hits;
  `process.chdir` to a scratch dir exercises both failures for the 500/fallback cases.
- Route-level cache is module state: order the tests 401 → 500-fresh → 200-prime →
  TTL → fallback so the cache lifecycle is deterministic.
- The live :3000 artifact reads the build-time copy of `mission/state.json` first
  (`.next/standalone/mission/`); repo-level re-stamping becomes visible to the UI
  at the next publish — do not "fix" this by pointing the route elsewhere.
