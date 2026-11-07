---
name: "Adopt idle shadcn kit where it accelerates features"
id: "ISSUE-043"
labels: ["epic:product-quality", "agent-ready", "priority:medium"]
depends_on: ["ISSUE-041"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-043 — Adopt idle shadcn kit where it accelerates features

## Overview
17 installed components have 0 app imports. Highest-leverage adoptions (verified gaps):
analytics charts, inbox/leads list ergonomics, appointments date picking, filter
segment controls. Outcome: faster feature work using maintained primitives instead of
custom markup.

## Current State & Identified Gap
- `chart` unused — `analytics-view.tsx` builds recharts markup by hand.
- `scroll-area` unused — long lists use raw overflow divs.
- `toggle-group` unused — filter rows use manual button arrays.
- `calendar` unused — appointments date fields are native inputs.
- `pagination` unused — inbox/leads tables paginate by hand.
- Also idle: command, sidebar, drawer, menubar, navigation-menu, resizable,
  breadcrumb, hover-card, aspect-ratio, input-otp, slider.

## Target Files & Path Scope
- Modify: `src/components/app/analytics/analytics-view.tsx` (Chart),
  `src/components/app/inbox/inbox-view.tsx` + `leads/leads-view.tsx` (ScrollArea,
  Pagination, ToggleGroup), `src/components/app/appointments/appointments-view.tsx`
  (Calendar + Popover).
- Optional (separate follow-up, do not bundle): Sidebar for `app-shell.tsx`,
  ⌘K Command palette.
- Do Not Modify: server code, API responses.

## Detailed Technical Requirements
1. Analytics: replace hand recharts wrappers with `ChartContainer`/`ChartTooltip`/
   `ChartLegend`; keep the same data + AR labels.
2. Lists: `ScrollArea` (max-h + custom scrollbar styling already required by UI rules),
   `Pagination` for table footers, `ToggleGroup type="single"` for status filters.
3. Appointments: `Popover` + `Calendar` date picker (AR week labels).

## Implementation Constraints
- Preserve all data contracts (TanStack Query hooks unchanged); visual parity.
- RTL: Calendar/ToggleGroup must render correctly in Arabic (logical props).

## Agent Self-Verification Commands
- `bun run test` · `bun run lint` · `bun run typecheck`
- Browser: analytics overview renders charts; inbox filters work; appointment picker opens.

## Acceptance Criteria
- [x] Chart/ScrollArea/ToggleGroup/Calendar/Pagination each have ≥1 real consumer.
- [x] No duplicate chart tooltip/legend code; 138 tests green.

## Context & Hints for AI Agents
- One component family per commit. Skip `sidebar`/`command` without explicit approval —
  they restructure the shell.

## Execution Notes (2026-11-06)
- Landed as 3 commits: Chart+Calendar (`429ba7f`), ToggleGroup status chips in
  appointments (`0a50f5a`), ScrollArea lists + Pagination footers (`5b0e886`).
- Consumer counts at close: chart 1 (analytics bar+line via ChartContainer), scroll-area 2,
  toggle-group 1 (appointments filter chips), calendar 1 (analytics custom-range Popover,
  AR locale arSA + RTL verified), pagination 2 (inbox, leads).
- Note: Calendar landed in the analytics custom-range picker instead of appointments —
  appointments has no date-entry field of its own; range picker was the real gap.
- Browser-verified (demo owner, RTL): analytics charts render with AR axis labels;
  custom-range Calendar opens with AR week labels + disabled future dates; ToggleGroup
  chips switch; inbox/leads lists scroll via ScrollArea with custom scrollbar.
- `sidebar`/`command` intentionally skipped per constraint (shell restructuring) —
  remains a candidate for a future approved issue.
- Verified: `bun run test` 138 passed + 2 todo · `bun run typecheck` 0 errors ·
  `bun run lint` 0 errors (1 benign font warning).
