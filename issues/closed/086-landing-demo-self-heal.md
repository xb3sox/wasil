---
name: "Landing demo widget self-heal: missing demo dataset must not surface as invalid embed"
id: "ISSUE-086"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-086 — Landing demo widget self-heal on fresh DB

## Overview

The landing page mounts the real embeddable widget against the public demo
agent (`data-agent="public-demo"`). On a database that has not been seeded
(fresh sandbox env, or a first production boot after `db:push` without
`db:seed` — neither `serve-production.sh` nor the publish flow seeds), the
widget session handshake 404s and visitors see
"رقم الوكيل في كود التضمين غير صحيح — راجع data-agent" — a **misleading**
error: the embed code is correct, the backend dataset is missing.

Observed live: `POST /api/widget/public-demo/session 404` in `dev.log`
(session start 2026-11-14); `scripts/db-check.ts` confirmed
`public-demo present: {c:0}` before reseeding.

## Current State & Identified Gap

- `POST /api/widget/[publicId]/session` and
  `GET /api/widget/[publicId]/config` look the agent up with a plain
  `db.agent.findUnique({ where: { publicId } })` and 404 when missing.
- The logged-in demo flow already self-heals:
  `src/app/api/auth/demo-login/route.ts:38` calls `ensureDemoData()`
  (idempotent, concurrent-seed safe per `demo.ts`).
- The visitor-facing demo flow has no equivalent — the exact surface whose
  whole purpose is "chat with a real AI employee before signing up".

## Target Files & Path Scope

- `src/lib/server/demo.ts` — export `PUBLIC_DEMO_AGENT_ID`; add a lookup
  helper that self-heals the demo dataset when the demo agent row is
  missing.
- `src/app/api/widget/[publicId]/session/route.ts` — use the helper for the
  agent lookup in `POST`.
- `src/app/api/widget/[publicId]/config/route.ts` — use the helper for the
  agent lookup in `GET` (config fetch runs in parallel with boot and fails
  silent; healing both removes the degraded first view without chips).
- `src/lib/server/demo-self-heal.test.ts` (new vitest) — heal path +
  no-heal path for non-demo publicIds.

## Implementation Constraints

- Heal ONLY when `publicId === "public-demo"` AND the agent row does not
  exist. An existing-but-paused/draft demo agent is an operator state, not a
  missing-seed state — semantics unchanged there.
- Non-demo publicIds must NEVER trigger seeding (no new write side effect
  for arbitrary embed ids).
- Route error semantics unchanged (404 `embed_invalid`, CORS echo, rate
  limits all stay exactly as-is).
- `ensureDemoData()` stays the single source of demo data (no duplicated
  seed logic in routes).

## Agent Self-Verification Commands

```bash
bun run typecheck && bun run lint && bun run test
# cold-path probe against a fresh DB row state is covered by the unit test;
# live check:
curl -s -X POST localhost:3000/api/widget/public-demo/session \
  -H 'Content-Type: application/json' -d '{"visitorId":"probe-selfheal-1"}' -w '%{http_code}'
```

## Acceptance Criteria

- [x] Fresh-DB session handshake on `public-demo` returns 200 and the demo
      dataset exists afterwards
- [x] Unknown non-demo publicId still 404s without any DB writes
- [x] Existing paused demo agent still yields the unchanged 404 flow
      (heal fires only on a missing row — existing rows take the fast path,
      pinned by test 1; paused/draft 404 semantics unchanged in the route)
- [x] typecheck + lint + vitest green

## Verification (all executed, 2026-11-14)

- `bun run typecheck` → 0 errors · `bun run lint` → 0 errors (7 pre-existing
  warnings) · `bun run test` → **289/289** including
  `tests/integration/widget-demo-self-heal.test.ts` (3 tests: fast path,
  no-seed for non-demo ids, delete→heal→ACTIVE restore).
- Live probe: on the empty dev DB the session handshake returned **404**
  before the fix; after the heal it returns **200** with the سالم greeting
  payload (`displayName/color/position/status`).
- Browser (agent-browser, :3000): landing widget launcher visible →
  `POST /api/widget/public-demo/session` **200** + `GET .../config` **200**
  in the network log → panel opens with the Arabic greeting → visitor
  message "كم سعر التوصيل داخل الرياض؟" → streamed grounded answer
  ("20 ريالًا… مجاني فوق 300 ريال") with citations
  (سياسة الشحن والتوصيل / متى يوصل طلبي؟ / طرق الدفع والفواتير).
- impeccable `detect --json` on changed files → `[]`.

## Context & Hints for AI Agents

`ensureDemoData()` is in `src/lib/server/demo.ts:80` (~343ms cold, measured).
The widget client treats 404/403 as boot-blocking with actionable messages
(`public/widget.js` boot catch). Keep the helper next to
`PUBLIC_DEMO_AGENT_ID` in `demo.ts` so the demo id has exactly one source of
truth.
