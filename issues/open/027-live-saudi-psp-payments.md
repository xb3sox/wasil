---
name: "Live Saudi PSP + webhook verification"
id: "ISSUE-027"
labels: ["epic:production-blockers", "agent-ready", "production-grade", "priority:critical"]
depends_on: ["ISSUE-012"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-027 — Live Saudi PSP + webhook verification

## Overview
Billing (Starter/Growth/Business in SAR) currently runs sandbox-labeled only: the
Stripe client is lazy and inert without `STRIPE_SECRET_KEY`, and the UI shows a
sandbox banner. Live revenue requires a Saudi PSP with Mada/Apple Pay settlement
(candidates per docs/archive/TASKS.md:60: Moyasar / PayTabs / Tap). No live credentials exist
in this environment, so the integration must land as a tested adapter behind
`PAYMENTS_PROVIDER` and be verified with PSP **test keys** only.

## Current State & Identified Gap
- `src/lib/server/billing.ts` — lazy Stripe SDK (`stripeClient` built on first
  use, returns null while key unset), per-plan price map
  (`STRIPE_PRICE_STARTER/GROWTH/BUSINESS` via `config.ts`), checkout session with
  `metadata: { orgId }` / `{ orgId, plan }` (`billing.ts:59,88-89`).
- `src/app/api/billing/webhook/route.ts` — signature verification ALREADY correct:
  `constructEventAsync` over exact raw bytes (`:71-74`), 400 on bad signature,
  503 while billing unconfigured, 1MB payload guard. Adapter work must **reuse**
  this, not rebuild it.
- `src/components/app/billing/billing-view.tsx:120-124` — sandbox banner driven
  by a `sandbox` flag from the plans API.
- `.env.example:37-41` documents the Stripe slots. Gap: no provider abstraction —
  the flow is Stripe-shaped; Moyasar/PayTabs/Tap have different webhook schemes.

## Target Files & Path Scope
**Create:**
- `src/lib/server/payments/adapter.ts` — provider-agnostic interface
  (createCheckout, parseWebhook, verifySignature) + `PAYMENTS_PROVIDER` switch.
**Modify:**
- `src/lib/server/billing.ts` — delegate to the adapter; keep helper signatures.
- `src/app/api/billing/webhook/route.ts` — route to adapter parsing; keep the
  verified raw-bytes + 400/503 semantics intact.
- `src/lib/server/config.ts` + `.env.example` — `PAYMENTS_PROVIDER` slot.
- `src/components/app/billing/billing-view.tsx` — sandbox label switches off only
  when the active provider is live.
**Do Not Modify:**
- `src/lib/server/usage.ts` / `src/lib/plans.ts` entitlement + quota path (429s
  must stay byte-identical), `src/lib/server/guard.ts`, subscription DB schema.

## Detailed Technical Requirements
1. Adapter registry keyed by `PAYMENTS_PROVIDER` (`sandbox|stripe|moyasar|paytabs|
   tap|...`); default `sandbox` preserves today's inert behavior exactly.
2. Checkout → invoice records → subscription state wired for the chosen PSP;
   `orgId`/`plan` must survive into every webhook event (parity with the existing
   Stripe metadata contract).
3. Webhook signature verification + replay tolerance per ISSUE-012's contract —
   the Stripe path keeps `constructEventAsync` (`:71-74`) unchanged.
4. Sandbox↔live parity: entitlement enforcement flows through the same code path
   in both modes (quota 429s unchanged).
5. Test-mode E2E: subscribe → pay (test key) → entitlements unlock → webhook
   reconcile. If credentials stay unavailable, ship the adapter + document the
   blocked E2E step explicitly in the PR (archive TASKS.md blocked-list style).

## Implementation Constraints
- No live PSP credentials in the sandbox — never fake them; test keys or nothing.
- Fail-closed: an unconfigured/unknown provider must yield the existing 503/4xx
  semantics, never free entitlements.
- Out of scope: ZATCA e-invoicing (ISSUE-028), VAT engine changes, plan/pricing
  edits, UI redesign beyond the sandbox label switch.
- Sandbox rules: no `next build` beside the dev server (D18b); no restarts.

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/health   # 200
curl -s -X POST http://localhost:3000/api/billing/webhook -d '{}' -H 'content-type: application/json' -o /dev/null -w '%{http_code}'  # 400/503, never 2xx
curl -s http://localhost:3000/api/billing/subscribe -X POST -H 'content-type: application/json' -d '{"plan":"STARTER"}' -o /dev/null -w '%{http_code}'  # 401 unauth / unchanged behavior
git diff --stat   # confirm usage.ts, plans.ts untouched
```

## Acceptance Criteria
- [ ] Adapter behind `PAYMENTS_PROVIDER` env; default = today's sandbox behavior.
- [ ] Checkout, invoice records, subscription state wired for the chosen PSP.
- [ ] Webhook verification reuses the existing `:71-74` path + replay tolerance
      from ISSUE-012; unsigned/tampered payloads → 400 (503 when unconfigured).
- [ ] Sandbox↔live parity: same entitlement path; quota 429s unchanged.
- [ ] UI sandbox label only when provider is sandbox (`billing-view.tsx`).
- [ ] Test-key E2E documented in the PR, or blocked step explicitly recorded.

## Context & Hints for AI Agents
- The webhook handler is the crown jewel — its raw-bytes + fail-closed semantics
  are on the do-not-regress list. Extend, never rebuild.
- `config.ts` schema-validates env (see F-21 pattern in the WhatsApp route);
  add `PAYMENTS_PROVIDER` there, not raw `process.env`.
- Related: ISSUE-012 (webhook audit/replay), ISSUE-028 (ZATCA consumes invoices),
  ISSUE-036 (gate tracks this issue's external-blocker status).
