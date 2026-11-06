# 028 — ZATCA e-invoicing

| | |
|---|---|
| **Epic** | EP7 — Production blockers |
| **Labels** | `billing` `blocked` |
| **Priority** | P0 |
| **Estimate** | L |
| **Depends on** | 027 |

## Problem
Saudi law requires ZATCA-compliant e-invoicing for paid subscriptions. Legal
review is pending; UI currently displays draft notices. Cannot reach "done"
without a reviewed spec and ZATCA sandbox credentials.

## Context
- `src/lib/server/billing.ts` invoice records are the source data
- ZATCA Phase 1 (XML invoices) vs Phase 2 (integration/API) scope must be
  decided with legal before implementation
- TASKS.md Slice H marks this `[B]` (blocked on legal/tax review)

## Acceptance criteria
- [ ] Legal review outcome recorded as a DECISIONS entry (phase + scope)
- [ ] Invoice data model extended for ZATCA fields (if Phase 1) or Fatoora
      integration stub (if Phase 2)
- [ ] QR/tagging generation passing ZATCA sample validators
- [ ] Draft notices in UI replaced by compliant invoice flow
- [ ] Blocked items explicitly listed if credentials remain unavailable

## Out of scope
- PSP choice/payment flow (issue 027), tax rate changes

## Verification
- Generated sample invoice validates against ZATCA test tooling (or documented
  block list with what is missing)

## References
- TASKS.md Slice H, billing UI DRAFT notices
