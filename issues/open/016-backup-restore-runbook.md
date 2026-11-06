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
No backup/restore story exists (assessment domain 14: PARTIAL, no runbook, no DR
targets). Full state to protect: the SQLite DB, the `.auth-secret` file persisted beside
it (D19 — restoring without it silently breaks field decryption: sessions, encrypted
channels), `.env`, and knowledge content. VERIFIED CORRECTION: knowledge content lives
IN the DB (chunked text, `KnowledgeChunk`); raw files exist only after ISSUE-015's
storage backend lands. Outcome: a scheduled, sandbox-compatible backup procedure, a
drill-performed-and-timed restore, and stated RPO/RTO.

## Current State & Identified Gap
- D19: `AUTH_SECRET` unset in production auto-generates and persists `.auth-secret`
  (mode 0600) beside the DB (`config.ts:71-100`, write at :93). A DB restored WITHOUT it
  boots but cannot decrypt AES-256-GCM fields (`crypto.ts:65-74`) — the classic silent
  failure this runbook must prevent.
- The retention sweeper deletes continuously (per-org cutoffs, `retention.ts:64-70`;
  single-flight :37-46) — backups must be consistent cutoffs, not random file grabs.
- Sandbox constraints: no root, no swap (D18) → litestream (runs unprivileged) or plain
  verified file-copy; no heavyweight agents. `/api/health` is the post-restore smoke check.
- ISSUE-029 (PDPL) depends on this issue; the runbook is also a feed for the data
  lifecycle section of the production runbooks (ISSUE-021).

## Target Files & Path Scope
**Create:**
- `docs/backup-restore-runbook.md` — the runbook (below), RPO/RTO, drill record.
- `scripts/backup.sh` — scheduled-capable backup (DB + `.auth-secret` + env bundle),
  unprivileged, integrity-checked (sha256 manifest), retention-cutoff aware.
- `scripts/restore.sh` — the inverse, driving the drill.
**Modify:**
- Nothing in `src/` (no runtime behavior change) unless the runbook reveals a defect —
  defects become follow-up issues, not drive-by fixes.
- `DECISIONS.md` — chosen strategy + RPO/RTO rationale entry.
**Do Not Modify:**
- `config.ts` secret resolution (D19), `retention.ts` sweep logic, the running dev DB
  (drill runs on a SCRATCH copy), `scripts/dev-watchdog.sh`, Dockerfile (ISSUE-034).

## Detailed Technical Requirements
1. Coverage: SQLite DB file (or `.backup`/VACUUM INTO for a consistent snapshot),
   `.auth-secret`, `.env` (handling documented — secrets stay off shared storage or are
   encrypted-at-rest in the backup target), and — after ISSUE-015 — storage-backend
   objects (the runbook names the command per backend; local backend = the data dir).
2. Strategy chosen and justified for no-root constraints: litestream replication
   (continuous, unprivileged) OR scheduled file-copy with integrity checks; the runbook
   states why, and the fallback if the primary is unavailable.
3. Scheduled procedure: cron/systemd-timer line(s) provided verbatim; backup frequency
   = the claimed RPO; cutoff consistency argued against the sweeper's delete cadence.
4. Restore drill EXECUTED and timed on a scratch copy: restore → boot → login works →
   an encrypted field decrypts (e.g. a WhatsApp channel verify token) → `/api/health`
   200. Drill timing recorded in the runbook (observed RTO).
5. RPO and RTO stated numerically with justification (demo-scale today; revisit note
   for Postgres — ISSUE-014 changes the tooling, and the runbook says so).

## Implementation Constraints
- Never restore OVER the running dev server's DB — drill against a scratch
  `DATABASE_URL=file:./db/drill.db` copy.
- No root, no new daemons in the sandbox; scripts must be plain bun/bash runnable.
- Out of scope: Postgres backup tooling (follows ISSUE-014), object-storage snapshots
  (follows ISSUE-015 — runbook references them), vendor/DR-site selection, ISSUE-034's
  signal handling.

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck   # if scripts are TS; bash scripts: shellcheck if available
bash -n scripts/backup.sh && bash -n scripts/restore.sh   # syntax check
DATABASE_URL=file:./db/drill.db bun scripts/restore.sh 2>&1 | tee /tmp/drill.log
# drill log: restore steps + timings; then against the drill DB:
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/health   # 200
rg -n 'RPO|RTO|litestream|file-copy|\.auth-secret' docs/backup-restore-runbook.md
```

## Acceptance Criteria
- [ ] Runbook committed: scope (DB + `.auth-secret` + env + storage objects post-015),
      scheduled procedure with exact commands, restore steps, secrets handling.
- [ ] Strategy justified under no-root constraints (litestream or verified file-copy);
      fallback documented.
- [ ] Restore drill executed END-TO-END on a scratch copy and timed; login + decryption
      + `/api/health` all verified (evidence pasted in PR).
- [ ] RPO/RTO stated numerically and justified; DECISIONS entry recorded.
- [ ] `bun run lint`/`typecheck` green; no runtime code changed (or defects filed).

## Context & Hints for AI Agents
- `.auth-secret` is the highest-value tiny file in the repo — losing it is worse than
  losing the DB (data without keys). The runbook should call that out at the top.
- SQLite hot-copy risk: prefer `VACUUM INTO`/`.backup` (sqlite3 CLI may be absent in the
  sandbox — use `bun -e` with better-sqlite3/Prisma, or litestream which snapshots safely).
- The sweeper means a restore lands at the last cutoff — document expected data loss
  window honestly instead of promising point-in-time.
- Related: ISSUE-029 depends on this; ISSUE-021 (runbooks) should absorb/link it;
  ISSUE-014/015 change the backup surface — keep the runbook versioned with pointers.
