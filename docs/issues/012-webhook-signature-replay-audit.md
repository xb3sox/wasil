# 012 — Webhook signature & replay audit (Stripe/WhatsApp)

| | |
|---|---|
| **Epic** | EP3 — Security hardening |
| **Labels** | `security` `hardening` |
| **Priority** | P0 |
| **Estimate** | M |
| **Depends on** | — |

## Problem
Public endpoints accept external payloads; any handler that mutates state without
verifying the caller is a write primitive for attackers (fake payments, forged
WhatsApp messages). Issue 027 (live PSP) and issue 030 (WhatsApp production) both
build on this signature + replay contract, so it must be proven first.

## Context
- Inbound external-payload endpoints today: `src/app/api/billing/webhook/route.ts`
  (Stripe-shaped), `src/app/api/webhooks/whatsapp/route.ts` (HMAC via
  WHATSAPP_APP_SECRET, `src/lib/server/integrations.ts`), widget endpoints
  (`src/app/api/widget/[publicId]/*`, session tokens), `/api/v1/messages` (API keys)
- `/api/webhooks/*` (non-WhatsApp) is outbound delivery config, not ingestion — include in the audit to confirm
- Signatures must be computed over the exact raw body bytes received

## Acceptance criteria
- [ ] Audit table (PR description or docs/): every public endpoint accepting external payloads → auth mechanism (HMAC / session token / API key / none) → verdict + action
- [ ] Every webhook verifies HMAC/signature server-side before any state change; failure returns 403
- [ ] Timestamp tolerance + replay cache (seen event IDs with TTL) on billing and WhatsApp webhooks; duplicate deliveries are idempotent
- [ ] Stripe path uses `constructEvent` (or equivalent provider verify) when a provider is live — flagged, not blocking sandbox
- [ ] 403 on missing / tampered / stale / replayed signatures proven by curl transcript per webhook
- [ ] Audit conclusion recorded: zero endpoints mutate state on unauthenticated payloads

## Out of scope
- PSP go-live (issue 027); WhatsApp production approval (issue 030)
- Signing outbound webhook deliveries; rate-limit backends (issue 010)

## Verification
- `bun run lint && bun run typecheck`
- curl matrix per webhook, kept in the PR: valid signature → 200 + state change; bad sig / no sig / stale timestamp / replayed event ID → 403 and no state change

## References
- `src/app/api/billing/webhook/route.ts`, `src/app/api/webhooks/whatsapp/route.ts`, `src/lib/server/integrations.ts`
- Consumers: issue 027 and issue 030 (both Depend on 012)
