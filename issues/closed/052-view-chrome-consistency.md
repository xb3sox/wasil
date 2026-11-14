---
name: "View chrome consistency: PageHeader adoption, back-navigation, per-view document.title, data-view cleanup"
id: "ISSUE-052"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-052 (P1) — View chrome consistency: PageHeader, back-nav, document.title, data-view

## Overview
10/13 views use the shared `PageHeader`; 2 hand-roll its exact type scale
(`help-view.tsx:262-265` comment admits it; `agent-detail.tsx:340-351` with back arrow);
`inbox` legitimately uses an sr-only h1 (split-pane). The SPA never updates
`document.title`, so every view/history entry shows the root title. A `data-view`
debug attribute exists on only 6/13 views and is unused by tests — dead drift.

## Current State & Identified Gap
- `help-view.tsx` — hand-rolled h1 + subtitle duplicating PageHeader; also self-narrows
  to `max-w-3xl` (keep the narrow content column, but via the standard header).
- `agent-detail.tsx` — custom header card (back Button + h1 + status + share chip);
  needs a PageHeader extension (back slot) rather than a hand-roll.
- `document.title` — 0 updates in src/; browser tab and back/forward entries are
  indistinguishable across the 13 views + agent/conv deep links.
- `data-view` attribute — on 6 views only; grep shows no consumer (tests, scripts).

## Target Files & Path Scope
**Modify:**
- `src/components/shared/ui-bits.tsx` — extend `PageHeader` with optional
  `back?: { onClick; label }` slot (ghost icon-button, logical-end placement) and keep
  existing `title/description/actions` API source-compatible.
- `src/components/app/help/help-view.tsx` — swap hand-rolled h1 → `PageHeader`
  (keep `max-w-3xl` column via wrapper).
- `src/components/app/agents/agent-detail.tsx` — header → `PageHeader` with `back`
  slot + existing actions/badges in `actions`.
- `src/components/app/app-shell.tsx` — effect keyed on `[view, agentId, convId, lang]`:
  set `document.title = human(view) + " · " + brand` using existing nav dict labels
  (`core.ts` nav keys / `pl.nav`); restore default title on landing/unauth (app-root).
  Do not touch URL/history mechanics (viewToQuery stays).
- Views with `data-view` (settings, platform, overview, channels, billing, analytics) —
  remove the attribute (6 small deletions).
**Do Not Modify:** inbox-view sr-only h1 pattern, store.ts, view registry, breadcrumbs
(ui/breadcrumb stays unused; if agent-detail's back slot suffices, do not add breadcrumbs).

## Implementation Constraints
- RTL: back arrow must flip (use `.flip-rtl` utility already in globals.css or Chevron
  with rtl:rotate-180) and sit at the logical start.
- document.title strings: reuse existing dict keys only (no new copy), AR + EN both.
- No layout/behavior change beyond the header swap; agent-detail tabs/dirty-guard
  untouched.

## Agent Self-Verification Commands
```bash
rg -n "data-view" src/components/app   # zero matches
rg -n "document.title" src/components/app/app-shell.tsx
bun run lint && bun run typecheck && bun run test
```

## Acceptance Criteria
- [x] help-view + agent-detail render via shared PageHeader (agent-detail keeps back
      nav + status/share controls in the actions cluster; header card border dropped for
      parity with every other view).
- [x] Browser tab title changes per view + language (shell effect reuses sidebar labels;
      agent-detail maps to nav.agents) — browser check in the batch pass.
- [x] `data-view` fully removed (6 views).
- [x] lint/typecheck/test green; RTL back arrow verified in AR in the batch pass
      (`rtl:-scale-x-100` on the shared arrow).

## Execution record (2026-11-07)
- `PageHeader` gained optional `back` slot (ghost icon-button, ArrowRight + `rtl:-scale-x-100`).
- help-view: hand-rolled h1 → PageHeader (max-w-3xl column kept).
- agent-detail: 100-line header card → PageHeader (back slot, StatusBadge + publicId chip
  + share/copy buttons + status GatedButtons + menu into `actions`); decorative purpose
  icon chip dropped (icon remains on agent cards); ArrowLeft/Tooltip/Icon locals cleaned.
- app-shell: `document.title` effect keyed on [view, t, lang] — labels from the NAV table
  (`nav.*` / `pl.nav`), agent-detail → `nav.agents`; suffix `· ` + brand.
- data-view attribute removed from settings/platform/overview/channels/billing/analytics.
- Verified: typecheck 0 · lint 0 errors · 149 tests.

## Context & Hints for AI Agents
- Human view names: reuse `NAV` label keys in app-shell (`core.ts:70-86` ar / `324-340`
  en, `pl.nav` platform) — agent-detail can use the agents label + agent name.
- Keep the effect cheap: it runs on view change only; no layout thrash.
