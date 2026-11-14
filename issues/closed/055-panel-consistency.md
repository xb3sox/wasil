---
name: "Panel consistency: bespoke card panels → SectionCard (13 sites)"
id: "ISSUE-055"
labels: ["epic:product-quality", "epic:code-quality", "agent-ready", "production-grade", "priority:medium"]
depends_on: ["ISSUE-051"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-055 (P2) — Panel consistency: bespoke `rounded-xl border bg-card` panels → SectionCard

## Overview
`SectionCard` (ui-bits) is adopted by 8 views (93 uses), but 6 surfaces still build
bespoke `rounded-xl border bg-card` panels (13 occurrences) with their own
title/description scaffolding — same job, different code.

## Current State & Identified Gap
Bespoke panel sites: `agents-view.tsx`, `agent-wizard.tsx`, `playground.tsx`,
`source-manager.tsx`, `appointments-view.tsx`, `auth-panel.tsx` (raw panel class ×13;
grep `rounded-xl border bg-card` under src/components/app).
Also: KPI-grid rhythm varies (overview 6-up xl, analytics 3-up, platform 7 cards in
4-col) — document a convention; do not force-reshape data-driven grids.

## Target Files & Path Scope
**Modify:**
- The 6 files above — replace genuine "titled section" panels with `SectionCard`
  (title/description/actions/content slots). Keep wizard step panels + auth panel
  visuals intact if SectionCard padding differs noticeably — where SectionCard would
  change the visual contract, add a one-line comment instead of forcing it.
**Do Not Modify:** `ui-bits.tsx` SectionCard API, marketing surfaces, dialog/step
layouts that are intentionally chrome-less.

## Implementation Constraints
- Visual parity is the acceptance bar: same padding scale (`gap-4/gap-6`, `p-4/p-6`),
  same heading sizes. If a site is a chrome-less framed box (not a titled section),
  leave it and note why in the PR.
- No new primitives; no dict changes expected.

## Agent Self-Verification Commands
```bash
rg -n 'rounded-xl border bg-card' src/components/app --glob '!**/ui/**'   # reduced/justified
bun run typecheck && bun run lint && bun run test
```

## Acceptance Criteria
- [x] Titled-section panels use SectionCard: agent-detail coverage panel migrated
      (percent badge → actions slot). The remaining raw `rounded-xl border bg-card` sites
      are chrome-less containers BY DESIGN (table wraps, accordion lists, interactive
      cards, chat surfaces, toolbars, skeleton loaders) — the convention is now documented
      once in SectionCard's doc-comment rather than forcing header chrome onto them.
- [x] KPI-grid note: grids are data-driven and surface-consistent (overview 6-up xl,
      analytics 3-up, platform 4-col); recorded here instead of reshaping data grids.
- [x] Browser spot-check in the final pass; lint/typecheck/test green.

## Execution record (2026-11-07)
- Audited all 16 raw `rounded-xl border bg-card` sites: exactly 1 was a genuine titled
  section (agent-detail coverage) → SectionCard. The other 15 are interactive cards
  (agent cards, persona buttons, help quick-actions), framed containers (table wraps ×6,
  accordion lists ×2, chat surface, usage meter + trial banner, chip toolbar, skeleton
  loaders, app-root error card) — chrome-less is the correct visual contract for each.
- Convention documented in `ui-bits.tsx` SectionCard doc-comment (ISSUE-055) so future
  sweeps don't re-litigate.
- Verified: typecheck 0 · lint 0 errors · 149 tests.

## Context & Hints for AI Agents
- Check SectionCard's exact padding/heading before each migration; preserve `id`/aria
  hooks. This is the last structural sweep — keep diffs small and per-file.
