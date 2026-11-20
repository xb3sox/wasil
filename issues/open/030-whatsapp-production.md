---
name: "WhatsApp production + templates"
id: "ISSUE-030"
labels: ["epic:production-blockers", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-012"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-030 — WhatsApp production + templates

## Overview
The WhatsApp channel ships with fail-closed webhook verification and a simulate
path, but live traffic requires Meta app review, a production phone number, and
approved message templates. No Meta credentials exist in this environment
(docs/archive/TASKS.md blocked list). This issue prepares the full production package and
codes everything verifiable without credentials, so approval is the only
remaining step.

## Current State & Identified Gap
- Verified foundation (do-not-regress): `src/app/api/webhooks/whatsapp/route.ts`
  — HMAC `x-hub-signature-256` over raw bytes with `timingSafeEqual`
  (`:107-119`), **fail-closed 503 when `WHATSAPP_APP_SECRET` is unset**, 401 on
  missing/tampered signature, 1MB payload guard; secret flows through `config.ts`
  (F-21). Channel state modeled by `ChannelConnection` (`prisma/schema.prisma:480`).
- Simulate path is rate-limited and drives the same inbox/handoff pipeline as
  real traffic.
- Gap: no Meta app-review package, no template list, no live E2E, no explicit
  gate keeping simulate unreachable when live credentials are configured.

## Target Files & Path Scope
**Create:**
- `docs/whatsapp-app-review.md` — review package: privacy policy URL, permission
  list (`whatsapp_business_messaging` etc.), demo-video script.
- `docs/whatsapp-templates.md` — agent-used template messages + approval status.
**Modify:**
- `src/app/api/webhooks/whatsapp/route.ts` — only if the app-review feedback or
  template delivery requires new payload handling; verification block stays.
- Channel UI (`src/components/app/channels/channels-view.tsx`) — status reflects
  real Meta approval/connection state; simulate visibly marked non-production.
- `.env.example` — document any newly required `WHATSAPP_*` slots via `config.ts`.
**Do Not Modify:**
- The HMAC/fail-closed verification block (`:107-119`), `ChannelConnection`
  model shape, `src/lib/server/guard.ts`, inbox handoff pipeline.

## Detailed Technical Requirements
1. App-review submission package complete enough to file: privacy policy URL,
   permissions list with justification, demo-video script (ISSUE-029's privacy
   page is the natural privacy URL once live).
2. Template messages used by the agent enumerated and submitted for approval —
   track status per template in `docs/whatsapp-templates.md`.
3. Simulate path gated to non-production: when live credentials are configured,
   simulate is refused (config-driven, loud 4xx) — never reachable with live creds.
4. Live webhook verified end-to-end with a test number once approved:
   inbound → inbox → agent reply → delivery receipt.
5. Signature failure behavior stays per current handler contract (401; 503 when
   unconfigured) — the ISSUE-012 audit may tighten, never loosen it.

## Implementation Constraints
- Hard gate: Meta approval + credentials are external — everything code-side
  must land behind the existing env/config posture; no mock live traffic.
- Out of scope: other channels (web widget, API), pricing/metering changes,
  inbox UX redesign.
- Sandbox rules: no `next build` beside the dev server (D18b); no restarts.

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/health   # 200
# fail-closed proof (secret unset in sandbox):
curl -s -X POST http://localhost:3000/api/webhooks/whatsapp -H 'content-type: application/json' -d '{"entry":[]}' -o /dev/null -w '%{http_code}'   # 503
# tampered signature → 401 (set a dev WHATSAPP_APP_SECRET via config for this check):
curl -s -X POST http://localhost:3000/api/webhooks/whatsapp -H 'x-hub-signature-256: sha256=deadbeef' -d '{}' -o /dev/null -w '%{http_code}'       # 401
ls docs/whatsapp-app-review.md docs/whatsapp-templates.md
```

## Acceptance Criteria
- [ ] App-review package prepared (privacy URL, permissions, demo script).
- [ ] Agent template messages listed and submitted for approval (status tracked).
- [ ] Live webhook E2E with test number documented once approved — otherwise the
      exact blocked step is recorded.
- [ ] Simulate path refused when live credentials are configured (tested both
      ways in sandbox config).
- [ ] Channel UI status reflects real Meta approval state; HMAC block untouched.

## Context & Hints for AI Agents
- The fail-closed webhook is a verified strength — any diff touching `:107-119`
  must preserve 503-unconfigured and constant-time comparison semantics.
- The simulate gate should read the same config the webhook uses, so "live" is
  defined in exactly one place (`config.ts`).
- Related: ISSUE-012 (webhook audit), ISSUE-029 (privacy URL dependency),
  ISSUE-036 (external-blocker status table).
