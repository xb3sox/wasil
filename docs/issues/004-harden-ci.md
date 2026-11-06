# 004 — Harden CI: E2E job, bundle-size check, artifact build

| | |
|---|---|
| **Epic** | EP1 — Repo & process (GitHub-friendliness) |
| **Labels** | `ci` |
| **Priority** | P1 |
| **Estimate** | M |
| **Depends on** | — |

## Problem
`.github/workflows/ci.yml` runs one `verify` job (bun install frozen → prisma
generate → lint → typecheck → build). No concurrency cancel (wasted minutes on
rapid pushes), no dependency cache, and nothing proves the app actually boots
and serves — lint+types green has shipped 500s before. No build artifact is
kept for inspection.

## Context
- Existing job env: `DATABASE_URL=file:./ci.db`, `DEMO_MODE=false`
- `scripts/load-validate.sh` Phase A = login + warm dashboard APIs/routes;
  pass = anon steady ≤1.6GB, all core routes 2xx — mirror its route list in CI
- `src/app/api/health/route.ts` exists; demo seeding available via
  `DEMO_MODE=true` (`src/lib/server/config.ts:57`, `/api/demo/seed`)
- Sandbox constraint (D18b) doesn't apply to CI runners — builds are fine there

## Acceptance criteria
- [ ] Workflow-level `concurrency` group with `cancel-in-progress: true`
- [ ] Bun dependency cache enabled (lockfile-keyed) so `bun install` speeds up
- [ ] E2E smoke job: seeded SQLite (`DEMO_MODE=true` or `bun run db:seed`
      once issue 001 lands) → start the built server → curl checks mirroring
      load-validate Phase A (login, dashboard APIs, core routes → 2xx,
      `/api/health` healthy); AI turns excluded or mocked (no provider keys in CI)
- [ ] Build artifact uploaded (`.next/standalone`) on every run for debugging
- [ ] Optional: bundle-size report job (print/annotate `.next/standalone` +
      static chunk sizes per run; no hard gate yet — budgets are issue 024)

## Out of scope
- Full `load-validate.sh` 8-minute Phase C soak in CI (runner time)
- Performance budgets / fail-on-size gates (issue 024), Sentry wiring (issue 019)

## Verification
- Push a branch: Actions run shows cached install, cancelled superseded runs
- Smoke job log shows 2xx for each curl (health, login, dashboard routes)
- Artifact downloadable from the run summary; bundle sizes printed

## References
- `.github/workflows/ci.yml`, `scripts/load-validate.sh`, `src/app/api/health/route.ts`
- DECISIONS.md D18b (sandbox-only build ban), issues 001/024
