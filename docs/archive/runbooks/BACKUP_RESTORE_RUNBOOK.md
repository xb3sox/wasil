# Backup & Restore Runbook (ISSUE-016)

> **The secret is worth more than the database.** The SQLite file without its
> key material boots fine but silently cannot decrypt AES-256-GCM fields
> (`crypto.ts`: TOTP secrets, webhook endpoint secrets, WhatsApp verify
> tokens). ALWAYS restore the secret bundle together with the DB (D19, D22).
> In production the key lives in `.auth-secret` (mode 0600, written beside the
> DB when `AUTH_SECRET` is unset); where `.env` exists it is the carrier and
> is bundled too.

## What is protected

| Asset | Where | Bundled as |
|---|---|---|
| SQLite database (all rows incl. knowledge chunks) | `db/custom.db` (WAL mode) | `db.sqlite` (VACUUM INTO snapshot) |
| Field-encryption secret | `.auth-secret` (prod) / `.env` (dev) | `.env` + `.auth-secret` (0600) |
| Knowledge raw files | IN the DB today (ISSUE-015 adds object storage — name its command here when it lands) | included via DB |

## Strategy (and why)

**Scheduled verified file-copy** — `scripts/backup.sh` takes a consistent
snapshot via SQLite `VACUUM INTO` through `bun:sqlite` (no sqlite3 CLI in the
sandbox, no daemons/root allowed — D18), bundles the secrets, writes a
sha256 `MANIFEST.sha256`, prunes to `BACKUP_KEEP` (default 7) bundles under
`backups/` (mode 0700, gitignored — bundles contain secrets).

**Fallback / upgrade path:** litestream (continuous WAL replication, runs
unprivileged) is the documented alternative when the RPO must drop from hours
to seconds; it needs a resident process, which the sandbox law forbids — adopt
it in the production deployment, keep the file-copy scripts as the drill base.
`cp`/rsync of a hot WAL database is NOT safe — never replace step 1 with a raw
file grab.

## Scheduled procedure

Cron lines (verbatim; RPO = 6 h claimed by this schedule):

```
# Wasil AI DB backup — every 6 hours (RPO 6h), 00:10 UTC start
10 */6 * * * cd /home/z/my-project && ./scripts/backup.sh >> /var/log/wasil-backup.log 2>&1
```

`BACKUP_KEEP=7 ./scripts/backup.sh` overrides retention. The backup is
read-only against the live DB — safe while the app serves traffic.

## Restore procedure

```
./scripts/restore.sh <bundle-dir> --target-db <scratch-path> --secrets-dir <scratch-dir>
# then boot the app with DATABASE_URL=file:<scratch-path> and the secrets from
# <scratch-dir>; GET /api/health must return {"ok":true,"checks":{"db":"up"}}
```

- `restore.sh` verifies the manifest (`sha256sum -c`) before copying and
  REFUSES to write over the live DB (`db/custom.db` or whatever `.env`
  points at). A promoted restore = stop the app, swap the file, start.
- The sweeper deletes continuously (`retention.ts` per-org cutoffs), so a
  restore lands at the LAST BACKUP, not point-in-time. Expected data-loss
  window with the 6 h schedule = up to 6 h of messages/analytics. Honest,
  documented; reduce with litestream if the product needs more.

## RPO / RTO (stated numerically)

- **RPO 6 h** — set by the cron cadence above; demo-scale data (≈0.5 MB
  snapshot) makes frequent full snapshots free. Revisit at Postgres migration
  (ISSUE-014 changes tooling to pg_dump/WAL archiving).
- **RTO ≈ 1 minute** — measured in the 2026-11-12 drill (below); the
  mechanical steps are seconds, the budget covers a human running them and
  the dev-server restart.

## Drill record — 2026-11-12 (EXECUTED)

| Step | Result | Observed |
|---|---|---|
| `backup.sh` | bundle `20261112T062147Z`: db.sqlite 462,848 B + `.env` + manifest | **43 ms** |
| `restore.sh` → `db/drill.db` + `/tmp/wasil-drill-secrets` | manifest OK; 8-table row-count parity (Org 2, User 6, Agent 2, Conversation 9, Message 34, Contact 5, KnowledgeChunk 8, ChannelConnection 0); `.env` byte-identical | **9 ms** |
| Boot restored DB (`DATABASE_URL=file:…/db/drill.db`) | `/api/health` 200 `{"checks":{"db":"up"}}` (Prisma really queried the drill DB) | **3 s** |
| Login page | 200, renders | +1 s |
| Teardown | drill artifacts removed, watchdog restarted on live DB (verified via process env) | ~40 s |

Decrypt note (honest scope): dev runs with encryption DISABLED (no
`AUTH_SECRET` — documented dev guard), so the demo DB holds zero `enc1:` rows
and no ciphertext decrypt could be exercised. The control that prevents the
silent-break failure is the secret byte-identity proven by the manifest +
`diff`. On a production DB (where `.auth-secret` exists and rows carry the
`enc1:` prefix), the identical drill decrypts a WhatsApp `verifyToken` as the
final step — the probe checks `ChannelConnection WHERE verifyToken LIKE
'enc1:%'` first and reports which control applied.
