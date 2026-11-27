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

## Execution record (closing)

- **Adapter registry (D43):** `src/lib/server/payments/` — `adapter.ts`
  (interface + `PAYMENTS_PROVIDER` registry + shared helpers) · `sandbox.ts`
  (inert default) · `stripe.ts` (the EXTRACTED legacy flow — helpers stay in
  `billing.ts`, the seam the test-suite mocks; `constructEventAsync` raw-bytes
  verification byte-unchanged) · `moyasar.ts` (Saudi PSP). Unset
  `PAYMENTS_PROVIDER` = legacy auto-detect (`STRIPE_SECRET_KEY` → stripe, else
  sandbox) — existing deployments never regress. Unknown value → sandbox +
  warn (fail-closed: production surfaces as `unavailable`, paid plans 503).
- **Moyasar provider (chosen from the issue's candidate list, D43):**
  Invoices API hosted payment pages (halalas amounts, `metadata:{orgId,plan}`,
  `callback_url` = the webhook route, `success_url`/`back_url` →
  `?view=billing&payments=success|cancel`), zero-dependency fetch client with
  Basic auth (ISSUE-115 no-SDK law). Webhook verification is DOUBLE-gated and
  fail-closed: account-webhook envelope → timing-safe `secret_token` equality
  vs `MOYASAR_WEBHOOK_SECRET`; BOTH envelope and the unsigned invoice-callback
  shape → authoritative **fetch-back** (`GET /v1/invoices/{id}`) — only the
  API's own status/metadata/amount are trusted, plan-price integrity checked
  against `plans.ts`. `payment_paid` → checkout.completed; `payment_refunded`
  / `voided` → subscription.canceled (drop to TRIAL); everything else acked.
  No native subscriptions (D43): invoice-per-period; renewal invoicing is a
  recorded FUTURE product decision.
- **Webhook route:** now the provider-neutral state machine — 503 while the
  adapter is unconfigured (provider-aware AR message), 1MB guard, raw-bytes
  handoff, `null` → 400, transient throw → 500 (PSP retry). Idempotency,
  stale-replay (`createdMs` vs `planActivatedAt`), and superseded-payment
  guards (best-effort `cancelAtPeriodEnd`) all preserved; audit `actorRef` =
  the provider id. `stripeSubscriptionId`/`stripeCustomerId` double as the
  provider payment/customer reference (schema frozen per scope).
- **Subscribe route:** live branch via `adapter.isCheckoutConfigured()` →
  `isPlanEnabled` 503 → `createCheckout` (Stripe customer+session internally);
  audit metadata `{provider, sessionId}`. Plans API: `mode` via
  `adapter.isLiveMode()` (Stripe = isStripeConfigured parity) + new
  `provider` field; billing UI confirm copy provider-aware (new i18n key
  `confirmDescLivePsp` AR+EN), return handler accepts `?payments=` alongside
  legacy `?stripe=`.
- **Env:** `PAYMENTS_PROVIDER` + `MOYASAR_SECRET_KEY` + `MOYASAR_WEBHOOK_SECRET`
  in `config.ts` (zod) + `.env.example`. `usage.ts`/`plans.ts` untouched
  (verified via git status) — entitlement path byte-identical in all modes.
- **Verification:** 693 tests / 2 todo (baseline parity — the signature-gate
  and billing-mode suites pass UNCHANGED, proving Stripe semantics survived
  the extraction; one auto-detect fix was needed: it keyed on
  `isStripeConfigured` (all prices) before the test env's secret-only setup
  exposed the master-switch truth — `STRIPE_SECRET_KEY` alone). Live curls:
  health 200 · webhook `{}` → 503 · tampered sig → 503 (unconfigured gate
  first — never 2xx) · subscribe unauth 401 · plans →
  `{"mode":"sandbox","sandbox":true,"provider":"sandbox"}`. Browser E2E
  (agent-browser, EN): billing view sandbox banner ✓ · paid-plan confirm
  dialog shows sandbox copy ✓ · activate → plan flips locally + audited
  `billing.plan_change {sandbox:true}` ✓ · `?payments=success` toast + URL
  cleanup ✓ · zero page errors (screenshots `audit/issue-027/`). Demo org
  plan restored to seed state after the test.
- **BLOCKED (recorded, per Implementation Constraints):** the test-key E2E
  (subscribe → pay → entitlements unlock → webhook reconcile) — no PSP test
  credentials exist in this sandbox (never faked). The Moyasar adapter is
  implemented against the public docs (invoices/metadata/webhook reference —
  docs.moyasar.com) and needs one credentialed run: set
  `PAYMENTS_PROVIDER=moyasar` + test keys, register the account webhook with
  a `secret_token`, and walk the flow. This unblocks ISSUE-028's Phase-1
  decision and ISSUE-107 P3-4 (pricing ADR: self-serve vs sales-led).

## Status

CLOSED — adapter shipped + Stripe parity fully verified (sandbox default,
extraction, fail-closed gates); Moyasar leg implemented per public docs with
the credentialed E2E recorded as the explicit blocked step (D43).
