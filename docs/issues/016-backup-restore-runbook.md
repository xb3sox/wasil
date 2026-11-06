# 016 — Backup & restore runbook

| | |
|---|---|
| **Epic** | EP4 — Data & scale |
| **Labels** | `infra` `docs` |
| **Priority** | P1 |
| **Estimate** | M |
| **Depends on** | — |

## Problem
No backup/restore story exists. Full state is: the SQLite DB, the `.auth-secret`
file persisted beside it (D19 — restoring without it silently breaks field
decryption), env config, and locally uploaded knowledge files. Losing any piece
means lost tenants or undecryptable data. Issue 029 (PDPL) depends on this.

## Context
- D19: AUTH_SECRET is auto-generated + persisted next to the DB in production when unset
- Files live on local disk today (issue 015 moves them behind a storage interface — runbook must track that)
- Sandbox constraints: no root, no swap (D18) → litestream (runs unprivileged) or plain file-copy with integrity checks; no heavyweight agents
- The retention sweeper deletes continuously — backups must be consistent cutoffs, not random file grabs
- `/api/health` exists as the post-restore smoke check

## Acceptance criteria
- [ ] Scheduled backup procedure (cron/scheduled script) covering DB + `.auth-secret` + env/secrets (handling documented) + uploaded files
- [ ] Strategy chosen and justified for sandbox constraints: litestream replication or verified file-copy
- [ ] Restore drill executed end-to-end and timed on a scratch copy
- [ ] RPO and RTO stated and justified in the runbook
- [ ] Runbook in `docs/`: step-by-step restore, secrets handling, post-restore verification (login, decrypt, `/api/health`)

## Out of scope
- Postgres backup tooling (follows issue 014); object-storage snapshots (issue 015); vendor/DR-site selection

## Verification
- Follow the runbook literally on a scratch copy: restore → app boots → login works → encrypted fields decrypt → `/api/health` OK
- Record observed RTO (drill timing) and RPO (backup frequency) in the runbook
- `bun run lint && bun run typecheck` for any script added

## References
- DECISIONS D18/D19, `src/lib/server/config.ts` (auth-secret resolution), `src/instrumentation.ts` (sweeper), issue 029 (Depends on 016)
