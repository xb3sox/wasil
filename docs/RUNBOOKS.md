# Runbooks — Wasil AI

Operator playbooks for the six recurring failure scenarios — **one file**
(ISSUE-132 / ADR D40; merged from the 7-file `docs/runbooks/` set, originals
frozen whole in `docs/archive/runbooks/`). Each follows the fixed skeleton
**Symptoms → Diagnosis → Action → Verify**; every step is a runnable command or
an observable check. Constants (watchdog guard, caps) are **cited, never restated** —
read them from their single source of truth before acting.

| Runbook | Scenario | Typical severity |
|---|---|---|
| [§SERVER_DOWN](#server_down) | App unreachable / process dead, watchdog recovery | SEV2 (self-heals ≤ ~16s) |
| [§MEMORY_PRESSURE](#memory_pressure) | Anon-memory guard trips, kernel OOM risk | SEV2 → SEV3 if looping |
| [§GATEWAY_5XX](#gateway_5xx) | 5xx through the gateway — which layer is broken | SEV3 |
| [§DB_LOCKED_MIGRATION](#db_locked_migration) | SQLite locked / migration interrupted | SEV2 |
| [§ROLLBACK](#rollback) | Bad deploy, env change, or config bootstrap failure | SEV1–SEV2 |
| [§BACKUP_RESTORE_RUNBOOK](#backup_restore_runbook) | Backup & restore (D22: VACUUM INTO bundle + manifest + drill) | SEV1 (data recovery) |

## Ground rules

- **Read-only first.** All diagnosis commands here are safe to run anytime. Actions that
  stop/restart processes are marked **[operator]** and are never auto-run.
- Sandbox law: **never run `next build` while the dev server is up** — see D18b in
  [`DECISIONS.md`](./DECISIONS.md) (D18 = memory caps + watchdog,
  D18a = tuning evidence, D18b = incident addenda, D19 = production config gate).
- Escalate (stop and hand to a human) instead of improvising when: restarts loop, data
  loss is suspected, or a command here fails unexpectedly.
- Related work: backup/restore drill → ISSUE-016 · migration discipline → ISSUE-014 ·
  liveness/readiness probe split → ISSUE-020 · tagged releases/GHCR → ISSUE-005 ·
  container restart semantics → ISSUE-034.

## SERVER_DOWN

**Scenario:** the Next.js server process is gone or not answering; the gateway surfaces
"Internal Server Error". Expected self-healing: the watchdog detects death within one
poll interval and performs a controlled, pre-warmed restart (~16s to warm). Facts and
constants: see D18/D18b in [`DECISIONS.md`](./DECISIONS.md) and
the header of `scripts/dev-watchdog.sh` (authoritative for its own semantics).

### Symptoms

- Gateway returns 502/504 or "Internal Server Error" for every route.
- `curl` to the app port fails (connection refused / 000).
- `pgrep -f next-server` is empty.

### Diagnosis (read-only)

```bash
# 1. Is the process there? Is the app answering locally (bypass the gateway)?
pgrep -af next-server || echo "no next-server process"
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/health   # 000 = dead

# 2. Watchdog alive? What did it do recently?
pgrep -af dev-watchdog || echo "watchdog NOT running"
tail -20 dev-watchdog.log            # restart decisions, backoff, grace messages

# 3. Crash evidence: previous boot's log (preserved on every restart), then current.
tail -30 dev.log.1 2>/dev/null | rg -i "error|kill|oom" || echo "prev log clean/unavailable"
tail -30 dev.log
```

**Interpret:** watchdog log shows a restart decision → it acted; long silence + dead
process → watchdog itself is down (go to Action step 2).

### Action

1. **[operator] If the watchdog is running:** do nothing for one poll interval — it
   restarts automatically and pre-warms hot routes. Verify (below) after ~20s.
2. **[operator] If the watchdog is NOT running:** start it detached (sandbox boot step),
   then verify:
   ```bash
   setsid -f bash -c 'exec scripts/dev-watchdog.sh'
   ```
3. **Escalate instead of acting** if `dev-watchdog.log` shows 3+ restarts in 10 minutes
   (backoff engaged) — that is a looping crash, not a one-off death → follow
   [§MEMORY_PRESSURE](#memory_pressure).

### Verify

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/health   # expect 200
curl -s -o /dev/null -w '%{http_code} %{time_total}\n' http://localhost:3000/  # warm, sub-second
pgrep -af next-server                                                        # exactly one process
```

### Forensics

- `dev.log.1` = the log of the boot that died (watchdog v5.0 rotation); `dev.log` = current boot.
- Kernel OOM involvement: `dmesg | rg -i "killed process" | tail -5` → if present,
  continue with [§MEMORY_PRESSURE](#memory_pressure).

## MEMORY_PRESSURE

**Scenario:** the dev server's memory approaches the kernel kill zone; the watchdog's
anonymous-memory guard trips proactively, or the kernel OOM-killer fires first.
Constants live in exactly one place — read them, never trust memory:

```bash
rg -n "RSS_LIMIT_KB|BACKOFF_SEC" scripts/dev-watchdog.sh     # guard + backoff defaults
rg -n "turbopackMemoryLimit" next.config.ts
```

Rationale, tuning evidence, incident history: D18 / D18a / D18b in
[`DECISIONS.md`](./DECISIONS.md).

### The law (D18b, binding)

The kernel's OOM kill line **moves with total host pressure** — headroom measured on an
idle machine is not headroom. Therefore: **never run `next build` while the dev server is
up**; a co-resident build has caused kernel kills twice (D18b). If a build is required:
stop dev → build → restart dev.

### Symptoms

- `dev-watchdog.log` shows repeated guard trips / restarts within minutes.
- Latency spikes then a ~16s gap (controlled pre-warmed restart).
- `dmesg` shows `Killed process … next-server` (kernel got there first — bad).

### Diagnosis (read-only)

```bash
# 1. Current anonymous memory of next-server (the metric the OOM-killer acts on):
PID=$(pgrep -f next-server | head -1)
rg -o "^Anonymous:\s+\d+" /proc/$PID/smaps_rollup          # e.g. Anonymous: 1450000 kB
# Compare against RSS_LIMIT_KB read from the script above (KB). Do NOT use total RSS:
# file-backed Turbopack caches inflate RSS but are harmlessly evictable (D18).

# 2. Kernel kill history:
dmesg | rg -i "killed process" | tail -5

# 3. Restart cadence (looping guard trips?):
tail -30 dev-watchdog.log

# 4. Is anything co-resident stealing the kill line? (the #1 cause — D18b)
pgrep -af "next build|tsc|vitest" || echo "no co-resident heavy processes"
```

### Action

1. **[operator] Kill any co-resident build** (`kill <pid>` of the `next build` process —
   the dev server restarts cleanly afterwards; never the reverse order).
2. **[operator] If the guard loops without a co-resident build:** capture diagnosis
   output above, then restart the server once manually. If it immediately climbs again,
   stop and escalate with the evidence — do not raise `RSS_LIMIT_KB`: the guard must sit
   below the LOWEST observed kernel kill (D18a ladder).
3. **Do not** disable the watchdog, edit caps ad hoc, or "test" the kill drill here —
   drills are operator-run outside this sandbox.

### Verify

```bash
PID=$(pgrep -f next-server | head -1)
rg -o "^Anonymous:\s+\d+" /proc/$PID/smaps_rollup          # back near steady plateau
dmesg | rg -i "killed process" | tail -5                   # no new lines after the fix
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/health   # 200
```

For a full pass under load: `scripts/load-validate.sh` (dev server must be up; see D18
"Consequence (measured)" for the green profile).

## GATEWAY_5XX

**Scenario:** users see 5xx / "Internal Server Error" through the gateway, but the app
itself may be fine. The gateway (Caddy) proxies to the app on `localhost:3000`; other
ports are selected via the `XTransformPort` query parameter (see `Caddyfile`).

**Probe model today:** one combined probe, `GET /api/health` — 200 + `checks.db:"up"`
when the DB answers, 503 + `checks.db:"down"` when it does not. Liveness/readiness split
is planned (ISSUE-020); until then, read the JSON payload to tell the two apart.

### Symptoms

- External/gateway URL returns 5xx; users report "Internal Server Error".
- Health may or may not answer when curled directly.

### Diagnosis (read-only) — decision tree

```bash
# A. Direct app probe (bypasses gateway):
curl -s http://localhost:3000/api/health ; echo            # JSON payload + status
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/health

# B. Through the gateway (the user-visible path):
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:81/
```

**Branch on the results:**

| Case | Direct health | Gateway | Meaning | Go to |
|---|---|---|---|---|
| (a) | **200** | **5xx** | App healthy → gateway path broken | this runbook, Action 1 |
| (b) | **503** (`checks.db:"down"`) | 5xx | App up, dependency (DB) down | [§DB_LOCKED_MIGRATION](#db_locked_migration) |
| (c) | **000 / refused** | 5xx | Process dead | [§SERVER_DOWN](#server_down) |

### Action

1. **Case (a) — gateway path:**
   ```bash
   pgrep -af caddy || echo "caddy not running"              # gateway process present?
   rg -n "reverse_proxy|:81|XTransformPort" Caddyfile        # expected route config
   ```
   **[operator]** If caddy is dead, restart the gateway process (sandbox infra — see the
   platform's caddy setup; the app does not own it). If caddy is alive but misrouted,
   compare `Caddyfile` against the running config; escalate config changes.
2. **Case (b)/(c):** follow the linked runbooks — do not restart the app for a DB
   failure; fix the dependency first.
3. **Escalate** if (a) persists with a healthy caddy config — the mismatch is
   infrastructure-side, outside this repo's control.

### Verify

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:81/                      # 200
curl -s http://localhost:3000/api/health | rg -o '"ok":\w+'                        # ok:true
```

Note: the health payload intentionally excludes version/uptime (fingerprinting — F-20
audit note in `src/app/api/health/route.ts`). Uptime monitoring is ISSUE-020's scope.

## DB_LOCKED_MIGRATION

**Scenario:** API routes fail with SQLite "database is locked" / SQLITE_BUSY, health
flips 503 with `checks.db:"down"`, or a `prisma` schema/migration command hangs or dies
mid-run. Migration discipline and the Postgres baseline are owned by ISSUE-014 — this
runbook covers recovery, not schema strategy.

### Symptoms

- `GET /api/health` → 503, payload `checks.db:"down"`.
- API 500s whose details mention `SQLITE_BUSY` / `database is locked`.
- `bun run db:push` or `bun run db:migrate` hangs, or is interrupted (Ctrl-C / crash).

### Diagnosis (read-only)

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

### Action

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

### Verify

```bash
curl -s http://localhost:3000/api/health | rg -o '"db":"\w+"'        # "up"
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/auth/me   # route answers
```

### Escalate when

- Locks recur after a graceful restart (an app-level connection is not releasing —
  file an issue with the `lsof` output).
- Any migration left the schema ambiguous — resolve with `migrate status` evidence
  before the next deploy.

## ROLLBACK

**Scenario:** a deployed instance breaks after a release or configuration change —
typically boot-time 500s (the D19 class of failure) or a bad artifact. Covers three
rollback surfaces: environment, standalone artifact, database. Backup/restore drill and
scripts: **ISSUE-016**. Tagged releases & GHCR: **ISSUE-005**. Config bootstrap facts:
**D19** in [`DECISIONS.md`](./DECISIONS.md).

### Symptoms

- Every request 500s immediately after a deploy or env change (gateway-level
  "Internal Server Error", not route-specific).
- Boot log shows the app exiting (instrumentation/config gate crash).
- Data appears missing/corrupted after a deploy that touched the DB volume.

### Diagnosis (read-only)

```bash
# 1. What layer changed? Check the three surfaces in order:
env | rg "DATABASE_URL|AUTH_SECRET|APP_URL|RESEND_API_KEY"   # env surface (values masked in shared logs)
ls -la "$(dirname "$DATABASE_URL")"/.auth-secret 2>/dev/null  # auto-generated secret present? (D19)
tail -30 server.log                                           # artifact/boot errors

# 2. Which artifact is running?
pgrep -af "standalone/server.js" || pgrep -af next-server

# 3. D19 pairing rule: APP_URL is only required when RESEND_API_KEY is set —
#    an APP_URL gate crash with no email config means the artifact predates D19.
```

### Action

#### 1. Env rollback

- **[operator]** Restore the previous env values and restart.
- **AUTH_SECRET caution:** the secret keys AES-256-GCM field encryption (TOTP seeds,
  webhook secrets, WhatsApp tokens). Rolling back to an older `AUTH_SECRET` is fine only
  if the data was encrypted with it; **rotating it requires a re-encrypt migration**
  (decrypt with old key → write with new — see Security notes in the root
  [`README.md`](../README.md)). Deleting `.auth-secret` intentionally triggers
  regeneration (D19) — only do this when field re-encryption is acceptable (it makes
  existing encrypted fields unreadable).

#### 2. Artifact rollback

- **[operator]** Rebuild/redeploy the previous release:
  ```bash
  # tags/GHCR are ISSUE-005 scope; until then, rebuild from the previous commit:
  git checkout <previous-tag-or-sha>
  bun run build          # operator-run: NEVER beside the dev server (D18b)
  bun run start          # serves .next/standalone/server.js, logs to server.log
  ```
- Keep the same `DATABASE_URL` volume — the artifact is stateless, data is not.

#### 3. Data rollback

- **[operator]** Do not improvise. Follow the backup/restore drill (ISSUE-016 owns the
  scripts and RPO/RTO targets); stop application writes first.

### Verify

```bash
curl -s http://localhost:3000/api/health | rg -o '"ok":\w+'            # ok:true
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3000/api/auth/login # auth surface answers
# Log in once in the browser; open one data view (Overview/Inbox) to prove sessions + data.
```

### Escalate when

- The same failure reappears after a clean rollback → the change is in data or an
  external dependency, not the artifact; capture `server.log` and file an issue.
- Field-encrypted features (2FA, webhook secrets) fail after secret restoration →
  run the re-encrypt migration path before more signups occur.

## BACKUP_RESTORE_RUNBOOK

> **The secret is worth more than the database.** The SQLite file without its
> key material boots fine but silently cannot decrypt AES-256-GCM fields
> (`crypto.ts`: TOTP secrets, webhook endpoint secrets, WhatsApp verify
> tokens). ALWAYS restore the secret bundle together with the DB (D19, D22).
> In production the key lives in `.auth-secret` (mode 0600, written beside the
> DB when `AUTH_SECRET` is unset); where `.env` exists it is the carrier and
> is bundled too.

### What is protected

| Asset | Where | Bundled as |
|---|---|---|
| SQLite database (all rows incl. knowledge chunks) | `db/custom.db` (WAL mode) | `db.sqlite` (VACUUM INTO snapshot) |
| Field-encryption secret | `.auth-secret` (prod) / `.env` (dev) | `.env` + `.auth-secret` (0600) |
| Knowledge raw files | IN the DB today (ISSUE-015 adds object storage — name its command here when it lands) | included via DB |

### Strategy (and why)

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

### Scheduled procedure

Cron lines (verbatim; RPO = 6 h claimed by this schedule):

```
# Wasil AI DB backup — every 6 hours (RPO 6h), 00:10 UTC start
10 */6 * * * cd /home/z/my-project && ./scripts/backup.sh >> /var/log/wasil-backup.log 2>&1
```

`BACKUP_KEEP=7 ./scripts/backup.sh` overrides retention. The backup is
read-only against the live DB — safe while the app serves traffic.

### Restore procedure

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

### RPO / RTO (stated numerically)

- **RPO 6 h** — set by the cron cadence above; demo-scale data (≈0.5 MB
  snapshot) makes frequent full snapshots free. Revisit at Postgres migration
  (ISSUE-014 changes tooling to pg_dump/WAL archiving).
- **RTO ≈ 1 minute** — measured in the 2026-11-12 drill (below); the
  mechanical steps are seconds, the budget covers a human running them and
  the dev-server restart.

### Drill record — 2026-11-12 (EXECUTED)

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
