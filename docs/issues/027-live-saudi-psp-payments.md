# 027 — Live Saudi PSP payments + webhook verification

| | |
|---|---|
| **Epic** | EP7 — Production blockers |
| **Labels** | `billing` `blocked` |
| **Priority** | P0 |
| **Estimate** | L |
| **Depends on** | 012 |

## Problem
Billing (Starter/Growth/Business in SAR) runs in clearly-labeled sandbox mode.
Live revenue requires a Saudi PSP with Mada/Apple Pay settlement. Credentials
are unavailable in the dev sandbox, so the integration must land behind a
feature flag and be verified with PSP test keys only.

## Context
- `src/lib/server/billing.ts` + `src/app/api/billing/subscribe/route.ts`,
  `src/app/api/billing/webhook/route.ts` (Stripe-shaped flow exists)
- `.env.example` documents the PSP slots; UI copy says "secure Stripe checkout"
- PSP candidates: Moyasar / PayTabs / Tap (per TASKS.md Slice H)
- Webhook handler must reuse the signature/replay contract from issue 012

## Acceptance criteria
- [ ] PSP adapter behind `PAYMENTS_PROVIDER` env (`sandbox|stripe|moyasar|...`)
- [ ] Checkout, invoice records, and subscription state wired for the chosen PSP
- [ ] Webhook signature verification + replay protection passing with test keys
- [ ] Sandbox↔live parity: same entitlement enforcement path (429s unchanged)
- [ ] UI copy switches off "sandbox" label only when provider is live
- [ ] Test-mode E2E: subscribe → pay → entitlements unlock → webhook reconcile

## Out of scope
- ZATCA e-invoicing (issue 028), VAT engine changes, plan/pricing edits

## Verification
- `bun run lint && bun run typecheck`
- curl E2E against PSP sandbox keys (documented in the PR)

## References
- TASKS.md Slice H, DECISIONS.md billing entries, `.env.example`
