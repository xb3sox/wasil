---
name: "Production-readiness audit R2 (5 parallel auditors)"
id: "ISSUE-063"
labels: ["epic:code-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-056", "ISSUE-062"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-063 — Production-readiness audit R2 (5 parallel auditors)

## Overview

Second full evidence-driven audit round (after ISSUE-062's first). Five
parallel read-only auditors — backend security & API (A), database & data
integrity (B), frontend design/RTL/i18n (C), functionality & critical
journeys (D), performance & test gaps (E) — produced 44 findings, every one
dispositioned in `docs/archive/2026-11-11-audit-r2-matrix.md`. All HIGH/MED
items fixed this round with tests; LOW accepted/blocked items are explicit.

## Key fixes (with evidence)

- **SEC-1 (HIGH)** delivery-time SSRF: `guardedPublicFetch` (ingest.ts) —
  manual redirect following + per-hop `assertPublicHop` — now wraps webhook
  `deliver`/`testWebhook` and visitor-triggered custom actions. Blocked hops
  degrade to status 0 → existing failCount/auto-quarantine.
- **DB-1/DB-2 (HIGH/MED)** contact-purge full scans: `@@index([contactId])`
  on Conversation/Lead/AppointmentRequest + `@@index([orgId, contactId,
  lastMessageAt])` (EXPLAIN-verified; single-writer SQLite no longer blocks
  on retention day).
- **DB-3/DB-5/DB-6/DB-7**: retention purges Notification+AnalyticsEvent per
  cutoff (PII outlives contacts no more); email tokens consumed
  conditionally (`usedAt:null` guard); WhatsApp connect + contact
  find-or-create races arbitrated by new uniques + P2002 fallbacks (3 dup
  contact rows deduped before push).
- **FN-1 (HIGH)** 2FA lost-device lockout: reset-password now clears
  `totpSecret` (email = recovery trust root). **FN-3**: 2FA enable re-auths
  with `currentPassword` (server + settings dialog).
- **FN-4/5/6/7/8/9**: boot sweep marks crashed ingests FAILED; ACTIVE agents
  can re-publish (new version snapshot when config drifted + "Publish
  update" button); partial mid-stream AI replies persist as FAILED rows;
  takeover is RESOLVED-guarded + 409-arbitrated; appointment confirm runs
  clash-check+update in one transaction; simulator accepts `agentId`.
- **FE (C)**: 21-site touch-target sweep (`size-11 sm:size-*`, desktop
  preserved), /login h1, share-page semantic tokens, help-view PageHeader,
  localized DialogFooter close, marketing gap conversion.
- **PF (E)**: Landing + 5 views now `next/dynamic`; 18 whole-store `useApp()`
  subscriptions → per-field selectors.
- **Tests**: baseline 174 → **238** (+64): auth-flows, api-key-auth,
  team-lifecycle (P0 work order) + i18n AR/EN parity pins (15 dicts × 3).

## Constraints honored

Frozen contracts untouched (health keys, SSE frames, API_ERROR_CODES, CSRF/
orgId/webhook-HMAC/quota, directive tokens). Topbar size-10 controls kept per
ISSUE-055 design freeze. No unnecessary rewrites; all diffs minimal.

## Self-verification (DoD battery — pasted from the final run)

- `bun run test` → **238 passed (238)**, 22 files, ~4.2s
- `bunx tsc --noEmit` → exit 0
- `bun run lint` → 0 errors, 5 pre-existing warnings (untouched files)
- Health → `{"ok":true,"service":"wasil-ai","checks":{"db":"up"}}`
- Browser: /login h1 ✓ · AR/EN dashboard ✓ · settings lazy-load ✓ · 2FA
  dialog password field + disabled confirm ✓ · help EN ✓ · mobile 390×844 ✓
  · zero page errors ✓

## Acceptance criteria

- [x] 44/44 findings dispositioned, none silently skipped (matrix)
- [x] All CRITICAL/HIGH/MED fixed and verified
- [x] P0 test-gap work order landed (+64 pins)
- [x] DoD battery green; frozen contracts intact
- [x] Second-round quality gate (R2-GATE) re-audit

## Context & hints

Accepted deviations (FE-5/FE-6 chip grammar variants, PF-04/05 pagination,
PF-06 widget minify) are documented in the matrix with owners. DB-8's dead
migrate scripts belong to ISSUE-014. Recovery codes beyond the reset flow:
candidate for ISSUE-022's CI/UX wave.
