---
name: "Stop tracking the runtime SQLite DB; add idempotent seed"
id: "ISSUE-001"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-001 — Stop tracking the runtime SQLite DB; add idempotent seed

## Overview
`db/custom.db` (932KB) is git-tracked and churns on every validation run, producing
meaningless binary diffs and polluting PRs. Outcome: the DB leaves version control, a
seed script recreates the demo workspace deterministically, and fresh clones get a
working app with one command.

## Current State & Identified Gap
- `db/custom.db` tracked (verified: `git ls-files db/`); modified in most work sessions.
- Demo data exists as idempotent seed logic in `src/lib/server/demo.ts`
  (`ensureDemoData`, 568 lines, D10 — Saudi-business demo, `demo@wasil.ai`).
- No seed script/CLI entry point; `.gitignore` has no `db/*.db` rule.
- Same tracking disease beyond the DB: `upload/*`×9 (dev paste debris), `agent-ctx/*`×6,
  `.zscripts/dev.pid`, `download/README.md` are git-tracked runtime artifacts (`git ls-files`).
- New contributors cloning the repo get a tracked-but-stale DB instead of a seeded one.

## Target Files & Path Scope
**Create:**
- `scripts/seed.ts` — thin CLI wrapper: load config, run `ensureDemoData()`, log summary, exit 0/1.
**Modify:**
- `.gitignore` — add `db/*.db` (and `db/*.db-journal`).
- `.gitignore` + untrack — the other runtime artifacts above (`upload/`, `agent-ctx/`,
  `.zscripts/*.pid`; decide `download/README.md`: remove or keep with a note).
- `package.json` — add `"db:seed": "bun scripts/seed.ts"`.
- `README.md` — Quick start: replace "tracked DB included" implication with `bun run db:push && bun run db:seed`.
**Do Not Modify:**
- `src/lib/server/demo.ts` (working, idempotent — D10), `prisma/schema.prisma`,
  `src/lib/db.ts`, any `src/` code, `scripts/dev-watchdog.sh`, `scripts/load-validate.sh`.

## Detailed Technical Requirements
1. Seed script imports `ensureDemoData` from `@/lib/server/demo` (tsconfig paths work in
   bun) and `config.ts` for `DATABASE_URL`; must be idempotent (2nd run = no-op summary).
2. Untrack without deleting: `git rm --cached db/custom.db` (file stays on disk; dev server
   keeps running against it — do NOT touch the live DB).
3. Ignore pattern must not cover `prisma/` or migrations added later by ISSUE-014.
4. README quick-start must list exact commands in order and note DEMO_MODE default in dev.
5. Artifact untracking uses the same pattern: verify nothing in `src/` or config reads
   those paths, then `git rm --cached` + ignore; keep files on disk.

## Implementation Constraints
- Backward compatibility: existing local DBs keep working; nothing reads the repo for DB
  presence at runtime. Do not run destructive commands (`db:reset`, `rm db/*`).
- Sandbox rule: do NOT stop/restart the dev server for this task (D18b); no `next build`.
- Out of scope: migrations (ISSUE-014), Postgres, any schema change.

## Agent Self-Verification Commands
```bash
git ls-files db/            # must print nothing
git ls-files upload/ agent-ctx/ | wc -l   # 0 after the artifact pass
git check-ignore db/custom.db && echo IGNORED
bun run db:seed && bun run db:seed   # 2nd run: idempotent no-op
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/health  # 200
sqlite3 db/custom.db "select count(*) from Organization where slug='wasil-hq';" # ≥1 (or bun one-liner if sqlite3 CLI absent)
bun run lint && bun run typecheck
```

## Acceptance Criteria
- [ ] `git ls-files db/` returns empty; `db/custom.db` ignored and still on disk.
- [ ] `upload/`, `agent-ctx/`, `.zscripts/*.pid` untracked + ignored (files remain on disk).
- [ ] `bun run db:seed` exists, is idempotent, recreates demo org/agent/knowledge from scratch (tested on a throwaway `DATABASE_URL=file:./db/seed-test.db`).
- [ ] README Quick start matches reality; no other docs contradicted.
- [ ] Dev server untouched and healthy (health 200) after the change.
- [ ] `bun run lint` 0 errors · `bun run typecheck` exit 0.

## Context & Hints for AI Agents
- `ensureDemoData` is called automatically in dev boot (DEMO_MODE) — the seed script is
  for explicit/fresh environments; keep both paths consistent.
- `sqlite3` CLI may be absent in the sandbox; verify via `bun -e` with Prisma instead.
- Pitfall: `git rm --cached` only — deleting the file would break the running dev server.
- Related: ISSUE-008 (docs consolidation — coordinate if it moves README sections).
