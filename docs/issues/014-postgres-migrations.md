# 014 — Postgres migration path + Prisma migrations discipline

| | |
|---|---|
| **Epic** | EP4 — Data & scale |
| **Labels** | `infra` |
| **Priority** | P1 |
| **Estimate** | L |
| **Depends on** | — |

## Problem
`prisma/schema.prisma` is provider `"sqlite"` and the workflow is `db:push`
(`--accept-data-loss`) — there is no migrations directory. Schema changes ride on
push-with-data-loss, history is invisible, and SQLite caps production scale
(concurrency, ops tooling). Production-scale goals in 015 and 017 need a real
database and disciplined migrations first.

## Context
- `package.json` already has `db:migrate` / `db:reset` scripts, but no `prisma/migrations` exists
- JSON fields are stored as String due to SQLite (see `src/lib/server/json.ts`) — keep column types stable in this issue
- Sandbox constraint: no `next build` / heavy processes beside the dev server (D18b); a local compose Postgres is fine
- Prisma 6 supports env-driven datasource switching from one schema source

## Acceptance criteria
- [ ] Datasource provider switchable via env (`sqlite|postgres`) from a single schema source
- [ ] `prisma migrate` baseline committed (`prisma/migrations` in repo); `db:push` removed from `package.json` scripts or demoted to throwaway-dev only
- [ ] `docker-compose.yml` (or scripts) for a local Postgres
- [ ] Data-migration script sqlite→pg executed against the real dev DB; per-table row counts match
- [ ] Docs + DECISIONS entry: which provider is default where, migration workflow (dev/CI/prod)
- [ ] SQLite remains the sandbox/dev default — local DX unchanged

## Out of scope
- JSON String→jsonb type changes; performance tuning; production provider cutover (ops decision); object storage (issue 015)

## Verification
- `docker compose up -d` then `DATABASE_URL=postgres://... bun run db:migrate` → migrations apply cleanly on a fresh database
- Run the data-migration script: printed per-table row counts equal for sqlite vs pg
- `bun run lint && bun run typecheck`; smoke both providers (app boots, `/api/health` OK)

## References
- `prisma/schema.prisma`, `package.json` scripts, `src/lib/server/json.ts`, DECISIONS (new entry)
- Prerequisite noted by issue 015 (Depends on 014) and issue 017 (production-scale framing)
