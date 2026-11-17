# Relluma — Backup, Recovery & Disaster Restoration Guide

**Version:** 1.0.0-draft  
**Date:** 2026-11-05  
**Status:** Approved for Phase 0 Review

---

## 1. Backup Strategy & Objectives

Relluma enforces enterprise Recovery Point Objectives (RPO) and Recovery Time Objectives (RTO):

- **Recovery Point Objective (RPO):** < 1 hour (maximum 1 hour of potential transactional loss).
- **Recovery Time Objective (RTO):** < 30 minutes (time to restore primary services from cold backup).

---

## 2. Subsystem Backup Procedures

### 2.1 PostgreSQL Relational Database

PostgreSQL stores user identities, workspace memberships, billing records, agent metadata, conversations, and audit events:

```bash
# Automated Daily Logical Dump
pg_dump -U turbostarter -d core -F c -b -v -f /backups/postgres_$(date +%Y%m%d_%H%M%S).dump

# Point-in-Time Recovery (PITR)
# Continuous archiving of WAL logs to S3 bucket: s3://relluma-backups/postgres-wal/
```

### 2.2 Qdrant Vector Collections

Qdrant provides native snapshotting APIs to backup vector collections and payload indexes:

```bash
# Create collection snapshot
curl -X POST "http://qdrant:6333/collections/knowledge_chunks/snapshots" \
  -H "api-key: ${QDRANT_API_KEY}"

# Upload snapshot archive to S3
aws s3 cp /qdrant/snapshots/knowledge_chunks_*.snapshot s3://relluma-backups/qdrant/
```

### 2.3 S3 Source Document Storage

- Document buckets configured with **S3 Versioning** enabled.
- Cross-region replication (CRR) to a secondary backup region to protect against regional S3 outages.

---

## 3. Disaster Restoration Drill & Recovery Verification

### Step-by-Step Restoration Procedure

1. **Restore PostgreSQL Database:**
   ```bash
   pg_restore -U turbostarter -d core -v /backups/postgres_latest.dump
   ```
2. **Restore Qdrant Snapshot:**
   ```bash
   curl -X POST "http://qdrant:6333/collections/knowledge_chunks/snapshots/upload" \
     -H "api-key: ${QDRANT_API_KEY}" \
     -H "Content-Type: multipart/form-data" \
     -F "snapshot=@knowledge_chunks_latest.snapshot"
   ```
3. **Re-index Fallback Protocol:**
   If a vector snapshot is corrupted, Qdrant can be 100% reconstructed from PostgreSQL:
   ```bash
   pnpm with-env tsx ./packages/db/src/scripts/reindex-all.ts
   ```
   The script reads raw text and metadata from `document_chunk` in PostgreSQL, regenerates embeddings, and upserts them into a fresh Qdrant collection.
