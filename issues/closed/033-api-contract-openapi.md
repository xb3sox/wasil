---
name: "OpenAPI contract for public/widget APIs"
id: "ISSUE-033"
labels: ["epic:code-quality", "agent-ready", "production-grade", "priority:medium"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-033 — OpenAPI contract for public/widget APIs

## Overview
~85 REST routes exist but there is no OpenAPI/API contract anywhere (grep clean)
for the two surfaces outside developers actually integrate against: the public
API (`/api/v1/messages`, Bearer `wasil_` key) and the embeddable widget API
(`/api/widget/[publicId]/*`). This issue documents the contract as OpenAPI 3.x,
with the existing zod schemas + `API_ERROR_CODES` as the declared source of
truth — documentation, not duplicated validation.

## Current State & Identified Gap
- Public API: `src/app/api/v1/messages/route.ts` — auth via
  `requireApiKey` (`src/lib/server/integrations.ts:30`, Bearer `wasil_`, scopes
  e.g. `messages:send`; missing scope → 403).
- Widget API (verified routes): `src/app/api/widget/[publicId]/session/route.ts`
  (token + `conversationId` resume, hash-at-rest), `message/route.ts` (SSE
  streaming reply), `messages/route.ts` (poll history), `rate/route.ts`
  (per-IP rate-limited), `config/route.ts`.
- Error shape is consistent: `{code,message,details}` (`http.ts:43-45`), codes
  from `API_ERROR_CODES` (`src/lib/types.ts:430`).
- Gap: integrators must read source to integrate; SSE reply has no documented
  frame/error contract beyond code.

## Target Files & Path Scope
**Create:**
- `docs/api/openapi.yaml` — or split `docs/api/public-v1.yaml` +
  `docs/api/widget.yaml` if the single file exceeds ~400 lines (pick one, state
  why in the PR).
- `docs/api/README.md` — how the contract maps to zod/types (mapping table,
  regen notes), plus the SSE frame sequence.
**Modify:**
- `README.md` — one paragraph + link to the published contract.
**Do Not Modify:**
- Route implementations, `API_ERROR_CODES` enum (`src/lib/types.ts`), zod
  schemas, `requireApiKey` semantics, CORS/widget token logic.

## Detailed Technical Requirements
1. Cover: `POST /api/v1/messages` (auth scheme: Bearer `wasil_`; scope
   requirement documented) and the five widget endpoints (Requirement sources
   above), including path param `publicId`, header auth (widget session token),
   and rate-limit response semantics.
2. Error responses use the real enum: `UNAUTHORIZED, FORBIDDEN, NOT_FOUND,
   VALIDATION, RATE_LIMIT, TWO_FA_REQUIRED, QUOTA_EXCEEDED, CONFLICT, INTERNAL,
   EXTERNAL_DEPENDENCY` (`types.ts:430`) with the `{code,message,details}` shape.
3. SSE representation: document the `message` route as a 200
   `text/event-stream` response (OpenAPI 3.x: no streaming bodies in schema —
   use `text/event-stream` content type + an appendix describing event frames
   incl. the localized error frames and disconnect behavior, matching
   `chat-engine.ts` semantics).
4. Schema sources: derive request/response models from the routes' zod
   `parseBody` schemas; the mapping doc must state that zod remains the runtime
   truth and how to keep the YAML in sync (manual review checklist in the PR
   template is acceptable; no codegen requirement).
5. Contract must be servable or at least linked from README; include curl
   examples for one call per surface.

## Implementation Constraints
- Docs-only issue: zero runtime code changes; if writing the spec reveals a
  real bug (e.g. undocumented 4xx), file a follow-up issue instead of patching.
- Out of scope: covering all ~85 internal routes, OpenAPI codegen, client SDKs,
  API versioning policy, Swagger UI hosting.
- Sandbox rules: no `next build` beside the dev server (D18b); no restarts.

## Agent Self-Verification Commands
```bash
bun -e "const y=require('yaml'); const fs=require('fs'); y.parse(fs.readFileSync('docs/api/openapi.yaml','utf8')); console.log('yaml ok')"   # yaml pkg is in the lock graph
bun run lint && bun run typecheck
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/health   # 200
# spot-check one documented call against reality:
curl -s -X POST http://localhost:3000/api/v1/messages -H 'content-type: application/json' -d '{}' -o /dev/null -w '%{http_code}'   # 401 unauthorized, matches spec
```

## Acceptance Criteria
- [x] `docs/api/` contract exists covering `/api/v1/messages` + all 5 widget
      endpoints (or the documented split).
- [x] Auth schemes + `API_ERROR_CODES`/error shape match the enum exactly.
- [x] SSE reply documented incl. event frames and error-frame semantics.
- [ ] Mapping doc states zod-as-truth and sync process; no validation logic
      duplicated into code.
- [x] README links the contract; YAML parses; lint/typecheck exit 0.

## Context & Hints for AI Agents
- Read each route's zod schema before writing its spec — the schemas encode
  field limits (e.g. widget `visitorId` 8-64, `sessionToken` 32-64).
- `details` is optional/free-form in `http.ts` — spec it as an object, don't
  invent required fields.
- Related: ISSUE-008 (docs consolidation may move README anchors), ISSUE-026
  (help content can embed the widget contract), ISSUE-036 (gate requires the
  published contract).


## Execution record (2026-11-07)

- Branch `docs/issue-033-openapi`; created `docs/api/public-v1.yaml` +
  `docs/api/widget.yaml` + `docs/api/README.md` (mapping table, zod-as-truth
  statement, manual sync checklist, SSE frame appendix, curl examples);
  README.md docs-table row links the contract. **Split rationale**: two
  audiences (integrators vs embedders), different auth models, single file
  would exceed the ~400-line budget. Zero runtime code changes (docs-only
  per constraint); schemas derived from the actual zod parseBody schemas,
  STATUS_BY_CODE mapper, rate-limit calls, and chat-engine SSE events read
  route-by-route.
- Evidence: js-yaml parse of both files clean; `bun run lint` 0 errors ·
  `bun run typecheck` exit 0; `/api/health` 200. Live spot-checks match the
  spec exactly: `POST /api/v1/messages` with `{}` → 401
  `{code:"UNAUTHORIZED", message:"مفتاح API مفقود أو غير صالح"}`;
  `GET /api/widget/public-demo/config` → full blob (active/publicId/
  displayName/greeting/color/position/defaultLanguage/suggestedPrompts/
  showBranding/delay/hideBranding/avatarInitial);
  `POST /api/widget/public-demo/session` → 64-char sessionToken +
  conversationId + branding fields, shape per spec.
