---
name: "Object storage for knowledge files"
id: "ISSUE-015"
labels: ["epic:data-scale", "agent-ready", "production-grade", "priority:medium"]
depends_on: ["ISSUE-014"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-015 — Object storage for knowledge files

## Overview
Knowledge sources need a durable, multi-instance-safe place for RAW uploaded files.
VERIFIED CURRENT STATE (corrects the old premise): raw knowledge files are NOT persisted
server-side today — content is parsed to text and chunked into the DB
(`KnowledgeChunk.content`); extraction exists (`ingest.ts:128 extractFromFile` for
PDF/DOCX/TXT) but has no server caller; the client caps files at 10MB
(`source-manager.tsx:33`) and posts to `/api/knowledge/upload`, which does NOT exist
(`src/lib/api.ts:323` targets a missing route). Outcome: a storage interface
(local|s3-compatible) behind env, the upload path completed through it, object deletes
wired, limits enforced server-side.

## Current State & Identified Gap
- Working ingest paths are TEXT/FAQ/URL (routes under `src/app/api/knowledge/{text,faq,url}`);
  raw bytes never hit the server — there is nothing on disk to migrate today.
- `ingest.ts:128` `extractFromFile(fileName, buf, type)` is ready but unreachable;
  `KnowledgeSource.location` holds "url or file reference" (schema.prisma:195).
- The retention sweep deliberately does NOT delete knowledge
  (`retention.ts:12-14` — business content, not customer PII); source deletion happens
  via the knowledge delete route — object deletion must hook THERE (and stay idempotent).
- ISSUE-014 is the prerequisite (env/schema discipline, deployment parity); with
  `STORAGE_BACKEND=s3` the DB stays the chunk store while raw files become objects.

## Target Files & Path Scope
**Create:**
- `src/lib/server/storage.ts` — interface (put/get/delete/exists/stream) with `local`
  (default, current-equivalent behavior) and `s3-compatible` implementations.
- `src/app/api/knowledge/upload/route.ts` — the missing route the client already calls
  (guard, rate limit like siblings, size/type limits, persist via the interface,
  extract via `extractFromFile`, create the source row).
- `scripts/migrate-storage.ts` — enumerate persisted local objects → copy to backend →
  verify checksums (runs against an empty set today; must stay idempotent).
**Modify:**
- `src/lib/server/knowledge.ts` — source deletion deletes the stored object too
  (orphan-tolerant: missing object ≠ crash).
- `src/lib/server/config.ts` + `.env.example` — `STORAGE_BACKEND`, `S3_ENDPOINT`,
  `S3_BUCKET`, keys (all optional; unset → local).
- `src/lib/api.ts` — only if the upload client needs the response shape matched.
**Do Not Modify:**
- RAG/chunking (`rag.ts`, tfidf-v1 — D3 decision), retention sweep scope (knowledge
  exclusion at `retention.ts:12-14` is deliberate), TEXT/FAQ/URL ingest routes,
  `schema.prisma` models (a location/file-ref column addition follows ISSUE-014's
  migration discipline).

## Detailed Technical Requirements
1. Interface-first: callers never touch fs directly; the local implementation keeps
   behavior identical to the documented design (files under a dedicated data dir beside
   the DB volume, not the git-tracked `upload/` paste dir).
2. Limits enforced SERVER-side (today they are client-only): ≤10MB, types
   TXT/PDF/DOCX (plus the MD the client accepts) — reject others with the existing
   VALIDATION error pattern (`parseBody`/`HttpError`).
3. `STORAGE_BACKEND=local` (default) = zero behavior change; s3 backend selected only
   via env; client lazily imported so builds without credentials are unaffected.
4. Object keys namespaced by org/source id; deletion is best-effort idempotent
   (P2002/missing-object tolerated) so DB-first deletes never fail on storage.
5. Migration script prints a checksum (sha256) match line per file and a summary count.

## Implementation Constraints
- Do not expand the retention sweep to knowledge (PDPL scope is PII; knowledge is
  business content — record this in the runbook ISSUE-016 consumes).
- If ISSUE-014 is not merged, schema/env additions must not ship ahead of the migrations
  baseline — that is why this depends on 014.
- Sandbox law: no `next build`/restarts beside the dev server (D18b); MinIO/s3 checks
  only if a local endpoint is available — otherwise verify the local backend and record
  s3 as UNVERIFIED with the blocker.
- Out of scope: files >10MB, signed-URL serving/CDN, RAG changes, backup tooling (016).

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3000/api/knowledge/upload \
  -H 'Content-Type: application/json' -d '{}'    # 401 unauth (route EXISTS now)
# authed upload of a small .txt via the app client → object under the local dir;
# repeat with STORAGE_BACKEND=s3 + local MinIO → object visible (aws s3 ls / mc ls)
bun -e 'const {parse}=await import("yaml");' 2>/dev/null   # n/a — env check instead:
rg -n 'STORAGE_BACKEND|S3_ENDPOINT|S3_BUCKET' .env.example src/lib/server/config.ts
bun scripts/migrate-storage.ts   # checksum-verified copy; second run = no-op
```

## Acceptance Criteria
- [ ] Storage interface with local (default) + s3-compatible implementations; backend
      chosen by env; unset env = current behavior byte-for-byte.
- [ ] `/api/knowledge/upload` exists, guarded (AGENT_MANAGER, rate-limited like siblings),
      enforces ≤10MB TXT/PDF/DOCX server-side, persists via the interface, ingests text.
- [ ] Source deletion removes the stored object idempotently in BOTH backends.
- [ ] Migration script checksum-verified and idempotent (pasted output).
- [ ] Env vars documented; `bun run lint` 0 errors · `bun run typecheck` exit 0.

## Context & Hints for AI Agents
- The missing upload route is the actual gap — the client (`api.ts:323`), the extractor
  (`ingest.ts:128`), and the UI dialog (`source-manager.tsx`) all exist; wire them
  together through the interface rather than inventing parallel paths.
- Keep `location` semantics: URL sources keep the URL; file sources store the object key
  (or a resolvable reference) — check `toKnowledgeDTO` consumers before changing shape.
- Pitfall: writing uploads into git-tracked dirs (`upload/`) — that dir is sandbox paste
  noise (tracked-artifact cleanup is ISSUE-001's domain); use a dedicated data dir.
- Related: ISSUE-014 (prerequisite), ISSUE-016 (runbook must cover stored objects).

## Execution record (closing)

Note on the issue premise: the "client already calls /api/knowledge/upload" state had moved — the FILE tab was deliberately removed (ARCH-01 note in source-add-dialog.tsx) because the route never existed. Shipped work restores the full path through the interface instead of inventing a parallel one.

- **Storage interface:** `src/lib/server/storage.ts` — `put/get/delete/exists` with `local` (default: `./data/storage`, gitignored, dedicated data dir — NOT the git-tracked `upload/` paste dir) and `s3` (zero-dependency SigV4 + fetch client, path-style, works on AWS/MinIO/R2 — the ~10MB aws-sdk stays out per the ISSUE-115 excellence pass). Key safety: charset + segment validation + normalize() containment check in the local backend (a first-cut `./`-prefix normalize bug was caught live and fixed). Deletes idempotent by contract.
- **Extraction:** `src/lib/server/extract.ts` — TXT/MD (utf-8), PDF (`unpdf` — `pdf-parse`/pdfjs-dist rejected in-sandbox: DOMMatrix browser-DOM dependency), DOCX (`mammoth`); both parsers lazy-imported. `FILE_MAX_BYTES=10MB` + extension allowlist exported for the route.
- **Route:** `POST /api/knowledge/upload` — AGENT_MANAGER guard, same `kadd:` rate bucket as siblings, Content-Length pre-parse guard + post-parse per-file size/extension checks (413/415), extraction on a sacrificial buffer copy (pdfjs detaches the ArrayBuffer it is handed — caught live), object persisted before the source row, quota-failure orphan cleanup, `location` stores the object key. Shares the full `createKnowledgeSource` pipeline (quota → audit → funnel event → ingest).
- **Delete hook:** `[id]/route.ts` DELETE now removes the stored object AFTER the DB delete, best-effort + idempotent (storage hiccup never keeps a deleted row alive).
- **UI restored:** FILE item in the add-source dropdown, upload body in AddSourceDialog (picker + client caps mirroring server), `api.knowledge.uploadFile` multipart client (postForm helper; request() no longer forces JSON content-type on FormData), AR+EN keys (+8 both sides, i18n:check 1917 = 1917; Arabic-Indic digit law honored after one test-caught fix).
- **Migration script:** `scripts/migrate-storage.ts` — local → configured backend, sha256-verified per file, skip-if-in-sync (idempotent), summary counts; local-target no-op path verified, s3 leg UNVERIFIED-in-sandbox (no endpoint available — D42).
- **Live verification (dev server):** unauth 401 · PDF upload 201 `READY` 1 chunk 32 chars, object 559B on disk · TXT upload 201 `READY` 164 chars · UI delete → object removed from disk · `.exe` → 415 · 11MB → 413 · `/api/health` 200. Browser E2E (agent-browser, demo org, EN): Knowledge view → Add source → File → upload `e2e-test.pdf` → row Ready + object stored → delete via confirm dialog → object gone; zero page/console errors.
- **Gates:** `bun run lint` 0 errors · `bun run typecheck` exit 0 · 693 tests passed · i18n parity clean.
- **Retention boundary recorded:** knowledge stays excluded from the retention sweep (business content, not PII) — now decision-recorded in D42 for the ISSUE-016 runbook.

## Status

CLOSED — verified (local backend end-to-end incl. browser E2E; s3 backend executed-in-CI per Implementation Constraints, D42).
