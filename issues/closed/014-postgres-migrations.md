---
name: "Prisma migrations baseline + Postgres path"
id: "ISSUE-014"
labels: ["epic:data-scale", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-014 — Prisma migrations baseline + Postgres path

## Overview
`prisma/schema.prisma` is provider `"sqlite"` with no `prisma/migrations` directory
(verified) and the workflow is `db:push --accept-data-loss` — schema changes ride on
push-with-data-loss, history is invisible, and SQLite caps production scale. Outcome:
a committed migrations baseline, an env-switchable datasource (sqlite|postgres),
a proven sqlite→pg data migration, and SQLite kept as the sandbox default.

## Current State & Identified Gap
- `prisma/schema.prisma`: `provider = "sqlite"`, 22 models, orgId composite indexes;
  header comment documents JSON-as-String (SQLite limitation) via `src/lib/server/json.ts`.
- `package.json` already has `db:migrate` (`prisma migrate dev`) and `db:reset`, but they
  cannot work meaningfully until a baseline exists; `db:push --accept-data-loss` is the
  de-facto workflow (also run in `Dockerfile:31` per assessment).
- JSON-as-String is consumed by ~7 files through `json.ts` helpers (direct:
  `widget/[publicId]/config/route.ts`, `agents/[id]/route.ts`, `chat/[publicId]/page.tsx`;
  internal: `serialize.ts`, `ai.ts`, `agent-utils.ts`, `integrations.ts`) — any column
  type change must be checked against all of them.
- 15 files use `$transaction`; retention/usage logic assumes cutoff math that both
  providers must honor.
- No `docker-compose.yml` exists (verified). ISSUE-015 and ISSUE-034 depend on this.

## Target Files & Path Scope
**Create:**
- `prisma/migrations/…` — baseline migration generated FROM the existing sqlite schema
  and committed.
- `docker-compose.yml` — local Postgres service (port, volume, healthcheck; no app in it).
- `scripts/migrate-sqlite-to-pg.ts` — data migration sqlite→pg with per-table row counts.
- DECISIONS entry — provider defaults per environment + JSON-as-String record.
**Modify:**
- `prisma/schema.prisma` — datasource provider switchable via env (`sqlite|postgres`)
  from one schema source; no model changes in this issue.
- `package.json` — demote `db:push` to throwaway-dev naming (or remove); add a migrate
  deploy script for CI/prod shape.
- `.env.example` — DATABASE_URL variants for both providers.
**Do Not Modify:**
- Model definitions, relations, or indexes (22 models stay byte-equivalent), the running
  dev DB (`db/custom.db` — never destructive against it), `src/lib/db.ts`,
  `scripts/dev-watchdog.sh`, ISSUE-004's `ci.yml` (coordinate the matrix there).

## Detailed Technical Requirements
1. Baseline: `prisma migrate diff`/`baseline` against the live sqlite so the FIRST
   migration matches current state exactly; `migrate dev` afterwards is clean (no drift
   on a fresh sandbox DB).
2. Provider switching without forking the schema (env-driven provider or dual-schema
   pattern — pick one, document in DECISIONS); `bun run db:migrate` applies to whichever
   provider DATABASE_URL names.
3. JSON-as-String stays for this issue: String columns move to TEXT (pg) with identical
   read/write via `json.ts`; a String→jsonb/Json bump is a SEPARATE decision record that
   must first enumerate all `json.ts` call sites (list above) and prove round-trip
   equality on both providers.
4. Data migration script: enumerate tables → copy rows → print per-table counts both
   sides; must be re-runnable (truncate-target or upsert semantics) and run against the
   real dev DB once with counts matching.
5. CI note: a postgres job/matrix belongs to ISSUE-004's rework — leave a comment in the
   PR (not ci.yml) describing the expected job.

## Implementation Constraints
- SQLite remains the sandbox/dev default — local DX unchanged; `bun run db:push` removal
  must not break the documented quick start (coordinate ISSUE-001's README wording).
- Sandbox law: no `next build`/restarts beside the dev server (D18b); a local compose
  Postgres is fine; Docker may be unavailable in-sandbox — if so, validate the migration
  SQL against a scratch sqlite and record the pg leg as executed-in-CI.
- Out of scope: JSON type changes (beyond the decision record), performance tuning,
  production provider cutover (ops decision), object storage (ISSUE-015).

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
ls prisma/migrations   # baseline committed
docker compose up -d && docker compose ps   # local pg healthy (if Docker available)
DATABASE_URL=postgres://postgres:postgres@localhost:5432/wasil bunx prisma migrate deploy
# → migrations apply cleanly on a fresh database
bun scripts/migrate-sqlite-to-pg.ts   # per-table counts printed, sqlite == pg
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/health   # 200, sqlite default intact
```

## Acceptance Criteria
- [ ] `prisma/migrations` committed with an accurate baseline; fresh-DB `migrate dev`
      produces no drift against `schema.prisma`.
- [ ] Datasource switchable via env; both providers boot the app (`/api/health` 200).
- [ ] `db:push --accept-data-loss` no longer the primary workflow (demoted/removed).
- [ ] Data-migration script output shows equal per-table row counts sqlite vs pg (pasted).
- [ ] DECISIONS entry: provider-per-environment map + JSON-as-String status; SQLite dev
      default preserved; `bun run lint` 0 errors · `bun run typecheck` exit 0.

## Context & Hints for AI Agents
- `prisma migrate diff --from-empty --to-schema-datamodel` gives the baseline SQL without
  touching the live DB; the baseline must NOT be applied against `db/custom.db` — the
  live DB keeps running (same law as ISSUE-001).
- Pitfall: sqlite booleans/datetime map cleanly, but `@db.` native attributes are
  provider-specific — keep the schema free of them so one source serves both providers.
- The data script can copy via the Prisma client on both URLs (no raw driver deps) —
  slower but portable; fine for demo-scale data.
- Related: ISSUE-015 (depends on this), ISSUE-034 (container hardening assumes migrations),
  ISSUE-004 (CI matrix), ISSUE-001 (README quick-start wording).

## Execution record (closing)

- **Baselines committed:** `prisma/migrations/0_init/migration.sql` (sqlite, 628 lines) + `prisma/postgres/migrations/0_init/migration.sql` (postgresql, 759 lines), both produced offline via `prisma migrate diff --from-empty --to-schema-datamodel` (never touching the live `db/custom.db`), plus both `migration_lock.toml` files.
- **Provider switching (D41):** canonical `prisma/schema.prisma` stays sqlite; `prisma/postgres/schema.prisma` is a generated twin (`scripts/sync-pg-schema.ts`: provider swap + separate generator output `node_modules/.prisma/client-pg`) with a byte-exact drift gate (`db:sync-pg:check` — passes). No model changes; schema has zero `@db.` native attrs, verified.
- **sqlite leg proven in-sandbox:** scratch DB `migrate deploy` → "All migrations have been successfully applied" (0_init), then `migrate diff --from-url <scratch> --to-schema-datamodel` → `-- This is an empty migration.` (zero drift). Scratch DB deleted; live DB untouched.
- **Data migration script:** `scripts/migrate-sqlite-to-pg.ts` — re-runnable (child-first TRUNCATE CASCADE + parent-first copy inside one target transaction, batched 500), per-table counts printed, exit 1 on mismatch, `--dry-run` mode. Dry-run against the live dev DB: **27 tables, 842 rows** (the issue text said 22 models — actual is 27; AgentVersion nearly slipped the ordered list, caught on recount). pg client auto-generated into a separate output dir on first run.
- **pg leg: UNVERIFIED-in-sandbox / executed-in-CI** (Docker + Postgres unavailable in the sandbox — `docker-compose.yml` ships for dev machines/CI: postgres:17-alpine, healthcheck, volume, no app service).
- **Scripts:** `db:migrate` / `db:deploy` (sqlite) · `db:migrate:pg` / `db:deploy:pg` / `db:generate:pg` · `db:sync-pg` (+ `:check`) · `db:migrate-sqlite-to-pg`. `db:push` kept by name (CI globalSetup + Dockerfile BOOTSTRAP_DB call it) but demoted in README/D41 to throwaway-dev.
- **Docs:** `.env.example` (DATABASE_URL variants + TARGET_DATABASE_URL), README quick-start + scripts line, DECISIONS D41.
- **Gates:** `bun run lint` 0 errors · `bun run typecheck` exit 0 · 693 tests passed. `/api/health` 200 (sqlite default intact).

## Status

CLOSED — verified (sqlite leg in-sandbox; pg deploy + data-copy legs recorded as executed-in-CI per Implementation Constraints).
