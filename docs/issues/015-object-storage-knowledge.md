# 015 — Object storage for knowledge files (S3-compatible)

| | |
|---|---|
| **Epic** | EP4 — Data & scale |
| **Labels** | `infra` |
| **Priority** | P2 |
| **Estimate** | L |
| **Depends on** | 014 |

## Problem
Knowledge ingest writes uploaded files (TXT/PDF/DOCX, ≤10MB) to local disk
(`src/lib/server/ingest.ts`, `knowledge.ts`, `rag.ts`). Local disk is
per-instance: it doesn't survive ephemeral hosts, can't be shared by N
instances, and the retention sweeper deletes DB rows without touching the
stored bytes. A storage interface unblocks scale-out (with 014) and backups.

## Context
- Upload path: `src/app/api/knowledge/*` → `src/lib/server/ingest.ts` (parse) → local file + DB row
- Retention sweeper (`src/lib/server/retention.ts`) is cutoff-based `deleteMany`, idempotent, safe across instances (`src/instrumentation.ts`)
- 014 (Postgres + migrations) is the production-scale prerequisite for the same reason

## Acceptance criteria
- [ ] Storage interface (put/get/delete/exists/stream) with `local` (default, current behavior) and `s3-compatible` implementations
- [ ] Backend selected by env (e.g. `STORAGE_BACKEND=local|s3`, `S3_ENDPOINT`/`S3_BUCKET`/keys); unset → local, zero behavior change
- [ ] Knowledge upload path routes through the interface; no direct fs writes outside the local implementation
- [ ] Retention sweeper deletes stored objects too — idempotent and orphan-tolerant (missing object ≠ crash)
- [ ] Migration script for existing local files (enumerate → copy to backend → verify checksums), executed once in dev
- [ ] Both backends covered by tests; env vars documented

## Out of scope
- RAG/chunking changes; files >10MB; signed-URL serving/CDN; backup tooling (issue 016)

## Verification
- `bun run lint && bun run typecheck`
- Upload a TXT via the knowledge API: `STORAGE_BACKEND=local` → file under the local dir; with an S3-compatible endpoint (e.g. MinIO) → object visible via `mc ls` / `aws s3 ls`
- Delete the knowledge item (or run the sweeper) → object removed in both backends
- Migration script output shows checksum match for every moved file

## References
- `src/lib/server/ingest.ts`, `knowledge.ts`, `rag.ts`, `retention.ts`, `src/instrumentation.ts`, issue 014
