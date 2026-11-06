# 001 — Stop tracking the runtime SQLite DB; add seed script

| | |
|---|---|
| **Epic** | EP1 — Repo & process (GitHub-friendliness) |
| **Labels** | `infra` |
| **Priority** | P1 |
| **Estimate** | S |
| **Depends on** | — |

## Problem
`db/custom.db` is git-tracked (`git ls-files db/` → `db/custom.db`) and churns on
every validation run — recent commits (e.g. `475f2ea`, `0def3f4`) carry binary DB
noise. Every clone starts from a stale snapshot instead of a reproducible seed,
and diffs/PRs are polluted by megabytes of SQLite churn.

## Context
- Demo dataset already exists and is idempotent: `src/lib/server/demo.ts`
  (`DEMO_EMAIL = "demo@wasil.ai"`, agent `public-demo`, Saudi-perfumes corpus);
  runtime seeding via `DEMO_MODE` (`src/lib/server/config.ts:57`) and
  `src/app/api/demo/seed/route.ts`
- Demo accounts documented in README Quick start (password `demo1234`)
- No seed entrypoint exists today (no `db/seed.ts`, no `prisma/seed`)
- DECISIONS D10 — demo data strategy

## Acceptance criteria
- [ ] `db/custom.db` untracked (`git rm --cached`) and `.gitignore` covers `db/*.db`
- [ ] Seed script added (`db/seed.ts`, run via `bun run db:seed`) wrapping
      `src/lib/server/demo.ts` upserts — idempotent, no password force-reset (F-03)
- [ ] Seed reproduces the public demo: `demo@wasil.ai` owner + demo agents +
      knowledge base, so demo login works on a fresh clone
- [ ] README Quick start documents the fresh-setup flow:
      `bun install` → `bun run db:push` → `bun run db:seed` → `bun run dev`
- [ ] CI stays honest: build step keeps `DEMO_MODE=false` (no demo data at build)

## Out of scope
- Postgres migration path / migrations discipline (issue 014)
- Changes to the demo dataset content itself

## Verification
- `git ls-files db/` → empty
- `rm db/custom.db && bun run db:push && bun run db:seed && bun run dev`, then
  `curl -sf -X POST localhost:3000/api/auth/demo-login` → 2xx and dashboard loads
- `git status` clean after a dev-server run (DB changes ignored)

## References
- `src/lib/server/demo.ts`, `src/app/api/demo/seed/route.ts`, `src/lib/server/config.ts`
- README "Quick start", DECISIONS.md D10
