# Runbook — DB locked / migration interrupted (SQLite)

**Scenario:** API routes fail with SQLite "database is locked" / SQLITE_BUSY, health
flips 503 with `checks.db:"down"`, or a `prisma` schema/migration command hangs or dies
mid-run. Migration discipline and the Postgres baseline are owned by ISSUE-014 — this
runbook covers recovery, not schema strategy.

## Symptoms

- `GET /api/health` → 503, payload `checks.db:"down"`.
- API 500s whose details mention `SQLITE_BUSY` / `database is locked`.
- `bun run db:push` or `bun run db:migrate` hangs, or is interrupted (Ctrl-C / crash).

## Diagnosis (read-only)

```bash
# 1. Confirm the DB answers at all (health doubles as the probe):
curl -s http://localhost:3000/api/health ; echo

# 2. Who holds the file open? (WAL/SHM siblings are normal for SQLite)
lsof db/custom.db 2>/dev/null || fuser -v db/custom.db 2>/dev/null || echo "no holder found"

# 3. WAL sidecar state (large -wal file = uncheckpointed writes):
ls -la db/

# 4. Migration state (only meaningful once ISSUE-014 lands a migrations dir):
ls prisma/migrations 2>/dev/null || echo "no migrations dir yet — db push flow (dev)"
```

## Action

1. **[operator] Busy lock (short-lived):** usually a long-running request or the seed
   script. Wait ~30s and re-probe health; SQLite locks are writer-serialised, not fatal.
2. **[operator] Stuck holder:** stop the holding process **gracefully** (SIGTERM, e.g.
   the app process or a stuck seed run). **Never `kill -9` a running `prisma migrate`** —
   an interrupted migrate is recoverable; a killed one can leave the schema half-applied.
3. **[operator] Interrupted migration (ISSUE-014 flow, when migrations exist):**
   ```bash
   bunx prisma migrate status                 # shows the failed/pending step
   bunx prisma migrate resolve --rolled-back <migration_name>   # mark it rolled back
   bun run db:migrate                         # re-apply
   ```
4. **[operator] Dev flow (no migrations dir — today's default):** after a clean stop,
   `bun run db:push && bun run db:seed` re-aligns schema + demo data. `--accept-data-loss`
   is a dev-only posture — never adopt it for production data (ISSUE-014 owns the safe
   baseline).
5. **Data loss suspected → stop all writes** and go to backup/restore (ISSUE-016 owns
   the drill and scripts). Do not run destructive commands to "fix" a lock.

## Verify

```bash
curl -s http://localhost:3000/api/health | rg -o '"db":"\w+"'        # "up"
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/auth/me   # route answers
```

## Escalate when

- Locks recur after a graceful restart (an app-level connection is not releasing —
  file an issue with the `lsof` output).
- Any migration left the schema ambiguous — resolve with `migrate status` evidence
  before the next deploy.
