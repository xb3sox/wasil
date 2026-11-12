---
name: "Backup/restore runbook + drill"
id: "ISSUE-016"
labels: ["epic:data-scale", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-016 — Backup/restore runbook + drill

## Overview
No backup/restore story existed (assessment domain 14: PARTIAL, no runbook, no DR
targets). Full state to protect: the SQLite DB, the `.auth-secret` file persisted beside
it (D19 — restoring without it silently breaks field decryption: sessions, encrypted
channels), `.env`, and knowledge content. Knowledge content lives IN the DB (chunked
text, `KnowledgeChunk`); raw files exist only after ISSUE-015's storage backend lands.
Outcome: a scheduled, sandbox-compatible backup procedure, a drill-performed-and-timed
restore, and stated RPO/RTO.

## Current State & Identified Gap
- D19: `AUTH_SECRET` unset in production auto-generates and persists `.auth-secret`
  (mode 0600) beside the DB (`config.ts` resolveAuthSecret). A DB restored WITHOUT it
  boots but cannot decrypt AES-256-GCM fields (`crypto.ts`) — the classic silent
  failure this runbook prevents.
- The retention sweeper deletes continuously (per-org cutoffs, `retention.ts`) —
  backups must be consistent snapshots, not random file grabs.
- Sandbox constraints: no root, no daemons (D18) → verified file-copy chosen;
  litestream documented as the prod upgrade path. `/api/health` is the post-restore
  smoke check.
- ISSUE-029 (PDPL) depends on this issue; the runbook feeds ISSUE-021's data lifecycle.

## Target Files & Path Scope
**Create:**
- `docs/backup-restore-runbook.md` — runbook, RPO/RTO, drill record.
- `scripts/backup.sh` — snapshot (VACUUM INTO via bun:sqlite) + secret bundle + sha256
  manifest + retention; unprivileged.
- `scripts/restore.sh` — manifest verify, refuse-live-DB guard, scratch-target restore.
**Modify:**
- Nothing in `src/` (no runtime behavior change). `.gitignore` (`backups/` — bundles
  contain secrets). `DECISIONS.md` (D22 strategy + RPO/RTO rationale).
**Do Not Modify:**
- `config.ts` secret resolution (D19), `retention.ts` sweep logic, the running dev DB
  (drill ran on a SCRATCH copy), `scripts/dev-watchdog.sh`, Dockerfile (ISSUE-034).

## Detailed Technical Requirements
1. Coverage: SQLite DB (VACUUM INTO consistent snapshot), `.auth-secret`, `.env`
   (secrets handling documented — bundle dir mode 0700, gitignored, off-box copies
   must be encrypted-at-rest), storage-backend objects named after ISSUE-015.
2. Strategy justified for no-root constraints: verified file-copy; litestream fallback
   documented with the reason it cannot run here (resident daemon).
3. Scheduled procedure: cron lines verbatim; frequency = claimed RPO.
4. Restore drill EXECUTED and timed on a scratch copy: restore → boot → login 200 →
   secret byte-identity (dev has no encrypted rows — control documented honestly) →
   `/api/health` 200 with `db: up` proven against the restored file.
5. RPO/RTO stated numerically with justification; DECISIONS entry recorded (D22).

## Implementation Constraints
- Never restore OVER the running dev server's DB — drill against a scratch
  `DATABASE_URL=file:…/db/drill.db` copy (restore.sh hard-refuses the live path).
- No root, no new daemons in the sandbox; scripts are plain bun/bash.
- Out of scope: Postgres backup tooling (follows ISSUE-014), object-storage snapshots
  (follows ISSUE-015), vendor/DR-site selection, ISSUE-034's signal handling.

## Agent Self-Verification Commands
```bash
bash -n scripts/backup.sh && bash -n scripts/restore.sh   # syntax check
./scripts/backup.sh && ./scripts/restore.sh <bundle> --target-db db/drill.db \
  --secrets-dir /tmp/… && DATABASE_URL=file:…/db/drill.db boot → /api/health 200
rg -n 'RPO|RTO|litestream|file-copy|\.auth-secret' docs/backup-restore-runbook.md
```

## Acceptance Criteria
- [x] Runbook committed: scope (DB + `.auth-secret` + env + storage objects post-015),
      scheduled procedure with exact commands, restore steps, secrets handling.
- [x] Strategy justified under no-root constraints (verified file-copy; litestream
      fallback documented).
- [x] Restore drill executed END-TO-END on a scratch copy and timed; login 200 +
      secret byte-identity + `/api/health` `db:up` against the restored file
      (evidence in the drill record table).
- [x] RPO 6 h / RTO ≈ 1 min stated numerically and justified; DECISIONS D22 recorded.
- [x] `bun run lint`/`typecheck` green; no runtime code changed.

## Landed (2026-11-13)
- `scripts/backup.sh` (43 ms, 452 KB snapshot) · `scripts/restore.sh` (9 ms, manifest
  verified) · `docs/backup-restore-runbook.md` · DECISIONS D22 · `.gitignore` backups/.
- Drill: 8-table row-count parity; boot on `db/drill.db` proven via process env +
  WAL files; health `{"checks":{"db":"up"}}` 200 in 3 s; login 200; teardown verified
  (live DB back on `db/custom.db`, watchdog healthy, browser pass).
- Honest scope: dev encryption disabled (no `enc1:` rows) — the decrypt control is
  secret byte-identity via the manifest; production drill step documented in the runbook.
- Unblocks ISSUE-029 (PDPL).
