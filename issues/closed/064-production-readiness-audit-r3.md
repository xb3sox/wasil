---
name: "Production-readiness audit R3 (5 parallel auditors, cross-team challenge)"
id: "ISSUE-064"
labels: ["epic:code-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-056", "ISSUE-063"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-064 — Production-readiness audit R3 (cross-team challenge round)

## Overview

Third evidence-driven audit round (after ISSUE-062/R1, ISSUE-063/R2). Five
parallel read-only auditors — security & AI-risk (A), database & financial
integrity (B), frontend design/RTL (C), functionality & journeys (D),
performance & QA (E) — cross-challenged the post-R2 codebase with priority on
the newest fixes (highest regression risk) and the AI surfaces. 22 findings
+ 7 test-quality items (2 added by GATE-R3), every one dispositioned in
`docs/archive/2026-11-11-audit-r3-matrix.md`. All HIGH/MED fixed with tests;
LOW items fixed or explicitly blocked.

## Key fixes (with evidence)

- **R3-PF-1 (HIGH)** RAG vector cache was keyed org-only — agent B answered
  without its own chunks for one TTL window whenever agent A warmed the cache.
  Fixed: per-agent key + org-prefix invalidation sweep + integration pin.
- **R3-FE-1 (HIGH)** Switch thumb escaped the track in RTL (physical
  translate-x, no mirror) — the recurring RTL defect class in the kit. Fixed
  with `rtl:` mirror; browser-verified geometry (overflow=false both states).
- **R3-DB-1 (MED)** Stripe webhook stale-event replay could downgrade a paying
  org (checkout replays; superseded-sub `deleted` events). Fixed: event.created
  vs planActivatedAt guard + superseded-subscription-id guards.
- **R3-FE-2 (MED)** Marketing mobile hamburger missed the touch-target sweep —
  44px verified at 390×844.
- **Security low-batch**: cross-origin redirect hops no longer re-send caller
  headers (HMAC/Auth); cron/retention prod gate no longer exempts DEMO_MODE;
  custom-action results demoted ASSISTANT→USER (injection-weight); requireApiKey
  gained the org-suspension gate.
- **Data low-batch**: transfer-ownership conditional demotion inside the tx
  (no two-OWNER race); WhatsApp thread resolution keyed lock (no split
  histories); simulator contact P2002 fallback; conversations inbox index
  `@@index([orgId, lastMessageAt])`.
- **Frontend low-batch**: help marker flip-rtl; share card → D20 rounded-2xl
  p-6; dialog/sheet close → focus-visible recipe; share-page SSE error frames
  now code-keyed localized copy (widget ERR_COPY parity); inbox 409 lost-race
  refetches immediately; appointment P2034 → localized 409; knowledge FAILED
  ingest no longer toasts success.
- **Ops**: `PRAGMA synchronous=NORMAL` + `connection_limit=1` (deterministic
  busy_timeout); vitest sidecar cleanup.
- **Tests**: 240 → **241** — new per-agent RAG cache pin; brute-force pin
  strengthened (no early-trip + cross-IP per-email 429); enumeration equalizer
  full-envelope; revoked-key lastUsedAt pin; retention cutoff boundary pins.

## Constraints honored

Frozen contracts untouched (health keys, SSE frames, API_ERROR_CODES, CSRF/
orgId/webhook-HMAC/quota, directive tokens). Topbar design freeze (055) kept.
No unnecessary rewrites; minimal diffs. In-fix incident recorded: the per-agent
cache key initially broke invalidateRagCache — caught in review, fixed with a
prefix sweep (see matrix).

## Self-verification (DoD battery — pasted from the final run)

- `bun run test` → **244 passed (244)**, 24 files, ~4.5s (incl. GATE-R3 pins TQ-6/TQ-7)
- `bunx tsc --noEmit` → exit 0
- `bun run lint` → 0 errors, 5 pre-existing warnings (untouched files)
- Health → `{"ok":true,"service":"wasil-ai","checks":{"db":"up"}}`
- Browser: AR/RTL dashboard + agent-detail (switch geometry) ✓ · help marker
  mirrored ✓ · share card D20 ✓ · mobile 390×844 (hamburger 44×44) ✓ · EN
  toggle ✓ · zero page errors ✓

## Gate (GATE-R3)

Independent verifier verdict: **PASS** — all fixes re-inspected hunk-by-hunk,
battery + browser re-run (switch geometry 4-way RTL/LTR), frozen contracts
untouched, no test weakened. Gate actions: 23→22 count correction, TQ-6/TQ-7
pins added, clock-skew residual documented, cosmetic fixes.

## Acceptance criteria

- [x] 22/22 findings + 7/7 TQ items dispositioned, none silently skipped
- [x] All CRITICAL/HIGH/MED fixed and verified (browser where visual)
- [x] Test-quality weaknesses strengthened; new core pin added
- [x] DoD battery green; frozen contracts intact
- [x] Honest record of the in-fix invalidation regression + its fix

## Context & hints

Dispositioned-without-code: R3-FN-5 sessions UI → already owned by open
ISSUE-046. R3-PF-4's `connection_limit=1` lives in untracked `.env` — the
db.ts comment documents the pairing for deployment. load-validate.sh was
deliberately NOT run (state-mutating) — EXPLAIN-based structural evidence
used instead. Residual risks unchanged: LLM-level injection resistance
(static mitigations verified), DNS-rebinding TOCTOU (ISSUE-014),
multi-instance caches (ISSUE-010/017).
