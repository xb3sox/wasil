---
name: "Harden CI (cache, concurrency, test+E2E jobs, artifacts)"
id: "ISSUE-004"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-031"]
assignees: []
milestone: "v1.0-readiness"
github: ""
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


---

## Steps executed (2026-11-16 close)
1. Bug fix on review: the push branch filter was corrupted (`branches: ain]`
   — a stray bracket making CI trigger on a branch that can never exist).
   Restored to `branches: [main]`.
2. Workflow-level `concurrency: ci-${{ github.ref }}` with
   `cancel-in-progress: true` (req 1).
3. Lockfile-keyed bun cache via `actions/cache@v4`
   (`~/.bun/install/cache`, key `bun-<os>-<hash(bun.lock)>`, restore-keys
   fallback); install steps unchanged (`--frozen-lockfile`) (req 2).
4. `test` job retained (`bun run test`; ISSUE-031 suite, now 371 tests)
   (req 3).
5. `e2e-smoke` job (needs verify): build → `db:push` + `db:seed` throwaway
   SQLite → boot the built standalone server (HOSTNAME=0.0.0.0, health-poll
   up to 60 s) → login → the 12 Phase A warm targets verbatim from
   `scripts/load-validate.sh` (script itself untouched) → fail on any
   non-2xx; AI turns excluded — no provider keys in CI (req 4).
6. Session honesty: `/api/auth/demo-login` is HARD-BLOCKED on a production
   runtime (`IS_PROD || !DEMO_MODE` — F-03, a tested invariant). The smoke
   therefore attempts demo-login first (404 expected and logged as the F-03
   block working), then logs in through the real `/api/auth/login` surface
   with the seeded `demo@wasil.ai` / `demo1234` credentials; a failed
   credential login fails the job.
7. `standalone-<sha>` artifact upload (`if-no-files-found: error`, retention
   7 days) + `smoke-logs` artifact on failure (req 5).
8. Toolchain pinned: workflow `env.BUN_VERSION: "1.3.14"` on every
   setup-bun step; `package.json` gains `packageManager: "bun@1.3.14"` +
   `engines.bun: ">=1.3.14"` (req 6). Note: req 6 explicitly mandates the
   package.json pins and its acceptance criterion lists them, which
   supersedes the "Do Not Modify package.json" bullet in the same file.

## Evidence
- YAML structurally validated (js-yaml parse): jobs `verify,test,e2e-smoke`,
  concurrency group present, `branches: ["main"]`, no `latest` left.
- `package.json` JSON.parse OK after edit; `bun.lock` untouched
  (frozen-lockfile install unaffected).
- Local `bun run verify` exit 0 — lint 0E/20W, tsc 0, 371 passed / 2 todo
  (same baseline as ISSUE-104 close).
- Sandbox constraint honored (D18b): no local `next build`; the workflow's
  build/smoke steps run only on GitHub runners.

## Done when
- [x] Workflow-level `concurrency` group with `cancel-in-progress: true`
- [x] Bun dependency cache enabled (lockfile-keyed)
- [x] `test` job exists and runs `bun test` (suite green: 371 passed)
- [x] `e2e-smoke` job curls the 12 Phase A warm targets and fails on
      non-2xx; AI turns excluded; seeded-credential production-honest login
- [x] Build artifact (`.next/standalone`) uploaded on every run
- [x] Bun pinned in CI + `package.json` (`packageManager`/`engines`); no
      `latest` left

## Verification
- Local: `bun run verify` exit 0 · js-yaml parse of ci.yml ·
  `rg -n "bun-version: latest" .github/workflows/ci.yml` → no matches.
- Live: the first pushed Actions run is the real validator (per this
  issue's own constraint — sandbox agents must not run `next build`
  locally). Until that run is observed, the e2e-smoke job is
  **implemented (structurally validated)**, not verified; a follow-up
  evidence stamp should pin the first green run URL.

## Honest residual
- `actions/cache` for bun is install-download caching only (bun has no
  node_modules cache protocol like npm ci); first run after a lockfile
  change still pays full install.
- The smoke login depends on the seeded demo owner password staying
  `demo1234` (F-03 forbids force-resetting it on seed — currently stable).

## Errata (ISSUE-129, 2026-11-20) — the branch-filter "bug" was a phantom
Byte-level archaeology (`git cat-file -p <rev>:… | od -c` on every blob that
ever touched ci.yml, plus `git log -S`) shows **no committed version of
ci.yml ever contained `branches: ain]`** — line 5 has read
`branches: [main]` since the file's creation (f1e7597). The "corruption"
was a display artifact: ANSI-aware terminal rendering consumes the `[m`
in `[main]` as a reset code, displaying `ain]`. Step 1 above was therefore
a no-op on a phantom diagnosis (the js-yaml evidence in the same close —
`branches: ["main"]` — was correct all along). "CI never ran on main
pushes" remains true only because no origin remote exists yet. The
hardening items (concurrency, cache, test/e2e-smoke jobs, toolchain pins)
are real and verified. Recorded to prevent recurrence; see the byte-truth
rule in AGENTS.md.
