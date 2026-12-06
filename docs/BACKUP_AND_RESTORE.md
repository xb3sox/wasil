# Wasil — Backup, Recovery & Disaster Restoration Guide

**Version:** 1.1.0  
**Date:** 2026-12-05  
**Status:** Targets and procedures only (issue #50). Nothing is deployed yet and **no backup is configured or drilled**: hosting is an owner decision (#135) and the drills are launch gates G5–G7 in [`runbooks/go-live.md`](runbooks/go-live.md) (#142). The runbook has the detailed, host-independent drill steps.

---

## 1. Objectives (targets)

| Objective                      | Target   | Status                                                                                       |
| :----------------------------- | :------- | :------------------------------------------------------------------------------------------- |
| Recovery Point Objective (RPO) | < 1 hour | Planned: needs the host's PITR / WAL archiving (#135); a nightly dump alone gives up to 24 h |
| Recovery Time Objective (RTO)  | < 30 min | Planned: a timed restore drill is go-live gate G5 (#142)                                     |

---

## 2. What holds data

| Store                    | Holds                                                                                                     | Evidence                                                                                                            |
| :----------------------- | :-------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| PostgreSQL 18 + pgvector | Users, workspaces, billing, agents, conversations, audit events, **and knowledge chunks with embeddings** | `docker-compose.yml` (`pgvector/pgvector:pg18`), `packages/db/src/schema/knowledge.ts`                              |
| S3-compatible storage    | Uploaded source documents, chat attachments, audit exports                                                | `packages/storage/`, `packages/api/src/modules/knowledge/router.ts`, `packages/api/src/modules/chat/attachments.ts` |
| `SECRETS_ENCRYPTION_KEY` | Key for encrypted tool secrets and WhatsApp tokens; restored data is unreadable without it                | `packages/api/src/modules/tools/secrets-vault.ts`                                                                   |

There is no separate vector database: backing up Postgres backs up the vectors.

---

## 3. Backup procedures

### 3.1 PostgreSQL (includes vectors)

Planned (#135, #142). Host-independent fallback:

```bash
# Logical dump (custom format)
pg_dump -U wasil -d wasil -F c -b -v -f /backups/postgres_$(date +%Y%m%d_%H%M%S).dump
```

Meeting the 1-hour RPO needs point-in-time recovery (continuous WAL archiving or the host's managed backups). Which one depends on the host (#135).

### 3.2 S3 source documents

Planned (go-live gate G6, #142): bucket versioning or a scheduled copy. Cross-region replication is not decided (data residency, #135).

### 3.3 Encryption key

Planned (go-live gate G7, #142): escrow `SECRETS_ENCRYPTION_KEY` outside the host and use that copy in the restore drill.

---

## 4. Restoration

1. **Restore PostgreSQL** (restores relational data and pgvector embeddings together):
   ```bash
   pg_restore -U wasil -d wasil -v /backups/postgres_latest.dump
   ```
   The pgvector extension must exist in the target database. Run the restore checks in [`runbooks/go-live.md`](runbooks/go-live.md#postgres-backup-and-restore-drill).
2. **Restore S3 objects** from versioning or the copy (recipe in the runbook).
3. **Re-embedding fallback:** embeddings can be regenerated per agent from the stored chunk text with `POST …/migrate-embeddings` (`packages/api/src/modules/knowledge/router.ts`, `packages/api/src/modules/knowledge/embedding-migration.ts`). A one-shot script that re-embeds every workspace is not built; planned with embedding provenance (#199).
