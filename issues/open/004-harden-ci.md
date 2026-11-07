---
name: "Harden CI (cache, concurrency, test+E2E jobs, artifacts)"
id: "ISSUE-004"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-031"]
assignees: []
milestone: "v1.0-readiness"
---

> Progress 2026-11-06: separate `test` job added to ci.yml (bun run test beside lint/typecheck/build). Remaining: cache, concurrency, artifacts, E2E.

# ISSUE-004 — Harden CI (cache, concurrency, test+E2E jobs, artifacts)

## Overview
`ci.yml` is valid but thin: install → prisma → lint → typecheck → build. No cache, no
concurrency cancel, no test job, no artifacts — and nothing proves the app actually boots
and serves; lint+types green has shipped 500s before. Outcome: cached CI with a real
`bun test` job (ISSUE-031's suite), a curl-based E2E smoke, and a downloadable artifact.

## Current State & Identified Gap
- `.github/workflows/ci.yml` verified: valid, `push` on `branches: [main]` + PRs, 7 steps,
  build with `DATABASE_URL=file:./ci.db`, `DEMO_MODE: "false"`.
- Missing: bun dependency cache, workflow-level `concurrency` (rapid pushes waste runner
  minutes), a test job, artifact upload, any boot/smoke proof.
- Toolchain floats: setup-bun uses `bun-version: latest`; `package.json` has no
  `engines`/`packageManager` fields (grep clean) — CI is not reproducible.
- `scripts/load-validate.sh` Phase A = demo-login + 12 warm targets (9 API routes
  `/api/auth/me`, `/api/org/memberships`, `/api/notifications`, `/api/conversations`,
  `/api/usage/summary`, `/api/onboarding`, `/api/analytics/overview?range=7d`,
  `/api/config`, `/api/health` + pages `/`, `/chat/public-demo`, `/help`); pass = all 2xx.

## Target Files & Path Scope
**Create:**
- None — all hardening lands in the existing workflow.
**Modify:**
- `.github/workflows/ci.yml` — cache, concurrency, test job, E2E smoke job, artifact upload.
**Do Not Modify:**
- `scripts/load-validate.sh` (mirror its route list, never edit it), any `src/` code,
  `next.config.ts`, `package.json`, `.github/workflows/release.yml` (ISSUE-005's file).

## Detailed Technical Requirements
1. Workflow-level `concurrency: group: ci-${{ github.ref }}`, `cancel-in-progress: true`.
2. Bun dependency cache enabled (lockfile-keyed) so `bun install --frozen-lockfile` speeds
   up; keep the install step itself unchanged.
3. `test` job running `bun test` (suite lands with ISSUE-031 — do not add placeholder tests).
4. `e2e-smoke` job: build with the current env → start the built server → curl the Phase A
   route list above after demo-login → fail on any non-2xx. AI turns excluded or mocked —
   no provider keys in CI.
5. Upload `.next/standalone` as a build artifact on every run (retention ≤ 7 days).
6. Pin the toolchain: `packageManager` field (or setup-bun `bun-version:` pin) plus
   `engines` in `package.json` — the workflow must not float on `latest`.

## Implementation Constraints
- CI runs `bun run build` on GitHub runners — fine there. Sandbox agents must NOT run
  `next build` locally to "verify" this change (D18b: kernel OOM beside the dev server).
  Local verification = lint + YAML/structure checks only; the first Actions run after push
  validates the workflow for real.
- Keep `DEMO_MODE: "false"` at build time; the smoke job may seed its own throwaway SQLite.
- Out of scope: full Phase C 8-minute soak (runner time), perf budgets/size gates
  (ISSUE-024), Sentry (ISSUE-019), release workflow (ISSUE-005).

## Agent Self-Verification Commands
```bash
grep -n -A2 "concurrency" .github/workflows/ci.yml     # cancel-in-progress present
grep -n "bun test" .github/workflows/ci.yml            # test job present
grep -c "api/auth/me" .github/workflows/ci.yml         # Phase A route list mirrored
grep -c "api/health" .github/workflows/ci.yml          # health check in smoke
bun run lint && bun run typecheck                      # repo stays clean
# Do NOT run `next build` locally (D18b). Paste the first Actions run URL + job summary
# as evidence once pushed.
```

## Acceptance Criteria
- [ ] Workflow-level `concurrency` group with `cancel-in-progress: true`.
- [ ] Bun dependency cache enabled (lockfile-keyed).
- [ ] `test` job exists and runs `bun test` (green once ISSUE-031 lands).
- [ ] `e2e-smoke` job curls the 12 Phase A warm targets (incl. `/api/health`, `/`,
      `/chat/public-demo`, `/help`) and fails on non-2xx; AI turns excluded/mocked.
- [ ] Build artifact (`.next/standalone`) uploaded on every run.
- [ ] Bun pinned in CI + `package.json` (`packageManager`/`engines`); no `latest` left.
- [ ] First post-change Actions run is green; run URL + summary pasted in the PR.

## Context & Hints for AI Agents
- Copy the route list verbatim from the `for r in` loop in `scripts/load-validate.sh`
  Phase A so CI and the local harness never drift.
- D18b applies to the sandbox only — do not "protect" CI by removing the build step.
- The smoke job needs `bun run db:generate` + a reachable SQLite file, exactly like the
  current build step's env; reuse that pattern.
- Related: ISSUE-031 (test suite — open dependency), ISSUE-024 (budgets later),
  ISSUE-036 (final gate re-validates this workflow).

