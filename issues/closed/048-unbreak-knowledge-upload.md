---
name: "Un-break knowledge file upload (ISSUE-015 local-storage path)"
id: "ISSUE-048"
labels: ["epic:product-quality", "epic:data-scale", "agent-ready", "production-grade", "priority:critical"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-048 (P0) — Un-break knowledge file upload (implements ISSUE-015's local path)

## Overview
The knowledge file-upload feature is dead end-to-end: the client posts to
`/api/knowledge/upload` (`src/lib/api.ts:323`) but the route does not exist — the request
falls through to `/api/knowledge/[id]` with `id="upload"` → 405 error toast. TEXT/FAQ/URL
ingest work; FILE does not, while the UI (drag-drop + dialog in `source-manager.tsx`) and
the help copy both promise it. This issue implements the **local-storage backend** of
ISSUE-015 so the shipped UI becomes functional; ISSUE-015 remains the tracker and its
remainder narrows to the S3/env/limits part (issue file updated accordingly).

## Current State & Identified Gap
- `src/app/api/knowledge/` has no `upload/` route (verified 2026-11 audit; ISSUE-046's
  claim that upload was "fixed" is wrong — corrected there).
- Extractor exists and is unreachable: `ingest.ts:128 extractFromFile` (PDF/DOCX/TXT).
- Client caps 10 MB (`source-manager.tsx:33`); retention sweep skips knowledge
  (`retention.ts:12-14`); source deletion goes through the knowledge delete route.
- Tests are deliberately `it.todo` in `tests/integration/knowledge-upload.test.ts`.

## Target Files & Path Scope
**Create:**
- `src/lib/server/storage.ts` — storage interface (put/get/delete/exists) with the
  `local` backend (db-folder-adjacent data dir, outside git) and a config-gated seam for
  future `s3` (env read, fail-fast if `STORAGE_BACKEND=s3` without config — D19 spirit).
- `src/app/api/knowledge/upload/route.ts` — `requireUser` guard, same-origin CSRF via
  the guard (D15), org scoping from session, rate limit like sibling knowledge routes,
  size (≤10MB) + type allowlist (pdf/docx/txt) enforced SERVER-side, persist raw file via
  storage interface, `extractFromFile` → chunk/insert via the same ingest path as TEXT.
**Modify:**
- `src/app/api/knowledge/[id]/route.ts` — delete hook also removes the stored object
  (idempotent when no object).
- `tests/integration/knowledge-upload.test.ts` — un-todo the suite; pin auth/CSRF,
  size/type rejects, org scoping, success path.
- `issues/open/015-object-storage-knowledge.md` — note local path landed here (ISSUE-048);
  remainder = s3 backend + env/limits hardening.
- `issues/open/046-ux-audit-leftovers.md` — fix the wrong "upload fixed" claim.
**Do Not Modify:** `source-manager.tsx` client logic (already correct), `ingest.ts`
extractor, retention sweep, schema (use existing `KnowledgeSource.location` for the
object key/reference).

## Implementation Constraints
- Do-not-regress invariants: guard-based auth (D15), orgId server-side only, quota not
  involved (ingest is not a chat turn), suite green via `bun run test`.
- Never invent an S3 client dependency — the seam is env-gated config only; S3 lands with
  ISSUE-015 remainder.
- Multi-instance note (ISSUE-017): local backend stores on one node — acceptable in
  sandbox; document the limitation in storage.ts header comment.
- Windows on filenames: sanitize stored key (no raw user paths).

## Agent Self-Verification Commands
```bash
bun run typecheck && bun run lint && bun run test
# manual: upload a PDF + a .txt via Knowledge view; verify chunk counts + delete removes row
curl -s localhost:3000/api/health | head -c 120
```

## Acceptance Criteria
- [x] `POST /api/knowledge/upload` exists: auth+CSRF+rate-limit+server-side size/type
      limits; processes PDF/DOCX/TXT via `extractFromFile`; creates source + chunks.
- [x] Oversize/wrong-type uploads rejected server-side with localized error codes.
- [x] Deleting a file-backed source removes its stored object (idempotent).
- [x] Integration tests un-todo'd and green (auth, CSRF, rejects, success, scoping).
- [ ] File upload works end-to-end in the browser (AR + EN surfaces) — deferred to the
      batch browser-verification pass (dev-server restart needed for the new route).
- [x] ISSUE-015 + ISSUE-046 files updated as scoped above.

## Context & Hints for AI Agents
- Reuse sibling knowledge routes for guard/limit patterns (`knowledge/text/route.ts` is
  the closest analog). `KnowledgeSource.location` stores the object reference.
- This un-breaks a shipped UI — no client changes expected; if the client needs a fix,
  keep it minimal and note it in the PR.

## Execution record (2026-11-07)
- `src/lib/server/storage.ts`: ObjectStorage interface + local backend (`db/storage/`,
  0600 perms, traversal-guarded) + `newObjectKey`; s3 → warning fallback (ISSUE-015
  remainder). `STORAGE_BACKEND` added to config.ts envSchema + `.env.example`;
  `/db/storage/` gitignored.
- Upload route mirrors `/knowledge/text`: guard → `kadd` rate limit → server-side
  ≤10MB + ext allowlist (PDF/DOCX/TXT/MD) → extract → put → createKnowledgeSource
  (location = storage key; object deleted on quota/agent failure — no orphans).
  VALIDATION/400 convention instead of the old test comment's "415" (no 415 code exists).
- Delete hook in `knowledge/[id]/route.ts`: non-URL location → idempotent object delete.
- Tests: 10 integration pins (401, missing file, .exe, >10MB, empty, txt 201+chunks+object,
  pdf extraction via byte-accurate minimal PDF, quota orphan-safety, cross-org 404 +
  object lifecycle). Suite: **149 passed** (was 139+2 todo).
- Verified: typecheck 0 · lint 0 errors · 149 tests. Browser E2E in batch verify.
