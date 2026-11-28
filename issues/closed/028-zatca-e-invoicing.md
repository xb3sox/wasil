---
name: "ZATCA e-invoicing"
id: "ISSUE-028"
labels: ["epic:production-blockers", "agent-ready", "production-grade", "priority:critical"]
depends_on: ["ISSUE-014", "ISSUE-027"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-028 — ZATCA e-invoicing

## Overview
Saudi law requires ZATCA-compliant e-invoicing for paid subscriptions. Legal/tax
review is pending (docs/archive/TASKS.md:61,91 mark this `[B]`) and the UI still displays
draft notices. This issue cannot reach "done" without a reviewed spec **and**
ZATCA sandbox credentials — so the deliverable is a decision-recorded phase
scope, the smallest compliant implementation behind that decision, and an
explicit blocked-items list for anything credential-gated.

## Current State & Identified Gap
- `src/lib/server/billing.ts` invoice/checkout records are the source data for
  any invoice generation (created by the ISSUE-027 PSP adapter flow).
- Billing UI carries ZATCA note + draft notices
  (`src/components/app/billing/billing-view.tsx` — see the sandbox/DRAFT copy).
- No ZATCA fields on the invoice data model; no QR/TLV tagging; no Fatoora
  integration stub. Gap: scope is undecided (Phase 1 vs Phase 2) because legal
  review is open.

## Target Files & Path Scope
**Create:**
- `src/lib/server/zatca.ts` — invoice serialization (Phase 1 XML / TLV QR, or
  Phase 2 Fatoora client stub) behind the recorded phase decision.
- `DECISIONS.md` entry (edit, not create) — phase + scope outcome of legal review.
**Modify:**
- `prisma/schema.prisma` + a migration — ZATCA fields on the invoice model
  (only if Phase 1) — coordinate with ISSUE-014's migrations baseline.
- `src/components/app/billing/billing-view.tsx` — replace draft notices with the
  compliant invoice flow (or keep notices if still blocked, with status shown).
**Do Not Modify:**
- `src/lib/server/billing.ts` PSP adapter surface (ISSUE-027), plan/pricing
  definitions in `src/lib/plans.ts`, `src/lib/server/usage.ts` metering.

## Detailed Technical Requirements
1. **Gate first:** record the legal-review outcome as a `DECISIONS.md` entry
   (phase + scope) before implementation. No entry ⇒ only prep work allowed.
2. Phase 1 (XML generation): invoices serializable to ZATCA XML, TLV-base64 QR
   (hash + signature fields per current spec revision), passing ZATCA sample
   validators where tooling is available offline.
3. Phase 2 (integration): Fatoora API client stub behind env slots
   (`ZATCA_*` in `.env.example`), no live calls without sandbox credentials.
4. Invoice data model extension must not break the ISSUE-027 webhook reconcile
   path (additive fields only).
5. Every deliverable blocked on credentials/legal is listed explicitly in the PR
   (archive TASKS.md blocked-list style) — no silent partials.

## Implementation Constraints
- Hard gate: no live ZATCA credentials or signed-off spec in this environment —
  implementations are test-tool/sandbox-verified only.
- Out of scope: PSP choice/payment flow (ISSUE-027), tax rate changes, VAT
  computation engine, invoice UI redesign.
- Sandbox rules: no `next build` beside the dev server (D18b); no restarts.

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/health   # 200
bun -e "import {decodeTlv} from './src/lib/server/zatca.ts'" 2>/dev/null || echo "phase decision pending"
git grep -n "ZATCA" DECISIONS.md   # decision entry must exist
```

## Acceptance Criteria
- [x] Legal review outcome recorded as a `DECISIONS.md` entry (phase + scope).
      *D44: review NOT landed — outcome recorded honestly as a deferred phase
      decision with the both-phase-only scope; nothing guessed.*
- [x] Invoice data model extended for ZATCA fields (Phase 1) or Fatoora stub
      created (Phase 2) — matching the recorded decision.
      *Fatoora stub created behind ZATCA_* env slots (getZatcaClient() null when
      unconfigured; both operations throw not-implemented — fail-closed), plus
      the phase-neutral QR TLV encoder/decoder + invoice field map. Schema
      extension deliberately NOT shipped (Phase-1-only; phase undecided).*
- [x] QR/tagging generation passes ZATCA sample validators (offline tooling), or
      the validation gap is documented.
      *Validation gap documented (D44): offline ZATCA sample validators are
      unavailable in this environment — encoder proven by 17 structural
      round-trip tests (Arabic multi-byte framing, truncation rejection, 2-dec
      formatting, fail-closed validation); validator run is on the blocked list.*
- [x] Draft notices in billing UI replaced by compliant flow — or remain with an
      explicit status + blocked-items list.
      *Notices remain with explicit status (bl.zatca AR+EN: "in setup — receipts
      are display only"); blocked-items list recorded in D44 + execution record.*
- [x] `bun run lint` 0 errors · `bun run typecheck` exit 0 · health 200.
      *lint 0 errors (68 warnings, pre-existing) · typecheck exit 0 · health 200
      · suite 710 passed / 2 todo · `bun -e "import {decodeTlv} from
      './src/lib/server/zatca.ts'"` exit 0.*

## Context & Hints for AI Agents
- Do not guess the phase. If legal review hasn't landed, do the model/serial-
  ization groundwork that is valid under BOTH phases (QR TLV encoder, invoice
  field map) and stop; list the rest as blocked.
- Prisma schema edits: additive-only, and only alongside ISSUE-014's migration
  discipline — never `db push --accept-data-loss` ad hoc (sandbox DB is live).
- Related: ISSUE-027 (invoice source data), ISSUE-016 (backups must cover the
  new fields), ISSUE-036 (external-blocker status table).

## Execution record (closing)

- **Decision first (D44):** phase NOT guessed — deferred to the pending
  legal/tax review; scope recorded as both-phase-only groundwork. No entry,
  no implementation beyond it (the issue's own gate, honored).
- **`src/lib/server/zatca.ts` shipped:**
  - QR TLV encoder/decoder per the simplified-tax-invoice spec — 5 fixed tags
    (seller · VAT no · timestamp · total w/ VAT · VAT amount), UTF-8 values,
    single-byte tag+length framing, base64 payload (`zatcaQrBase64`), strict
    decoder (truncation → ZatcaQrError).
  - Fail-closed validation: 15-digit KSA VAT number, ISO-8601 timestamp,
    non-negative 2-decimal amounts with ceiling, 255-byte TLV cap — a
    malformed QR can never be generated.
  - `ZATCA_QR_FIELD_MAP` + `buildQrFields` — documented per-value source of
    truth wired to `ZATCA_SELLER_NAME`/`ZATCA_SELLER_VAT`; VAT math stays out
    (issue out-of-scope line preserved).
  - Fatoora client stub behind `ZATCA_MODE/BASE_URL/CLIENT_ID/CLIENT_SECRET` —
    `getZatcaClient()` null when unconfigured; `reportInvoice`/`clearInvoice`
    throw `not implemented — phase decision pending`.
- **Config:** ZATCA_* zod slots + exports (optional — zero behavior change with
  no env set); `.env.example` block with per-slot comments.
- **Tests:** `tests/unit/zatca.test.ts` — 17 cases: validation matrix, spec
  tag order, full round-trip, Arabic multi-byte byte-length framing,
  truncation rejection, base64 inverse, field-map completeness, fail-closed
  stub (unconfigured → null; operations → ZatcaIntegrationError).
- **Not shipped (explicit blocked list):** legal/tax spec review (phase
  choice), ZATCA sandbox credentials, Fatoora compliance/production CSID
  issuance, invoice-model schema extension (Phase-1-only), ZATCA sample-
  validator run (no offline tooling here), billing-UI compliant-invoice flow
  (notice stays, explicit). None silent — all named in D44 + here.
- **Gates:** lint 0 errors · typecheck exit 0 · suite **710 passed / 2 todo**
  (693 baseline + 17 new) · health 200 · decodeTlv import gate exit 0.

## Status

CLOSED — verified (both-phase groundwork per D44; credential/legal legs
recorded blocked, never faked — matches the issue's deliverable definition:
decision-recorded phase scope + smallest implementation + explicit blocked
list).
