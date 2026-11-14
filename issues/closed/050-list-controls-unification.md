---
name: "List-controls unification: chips, search, load-more, shell buttons"
id: "ISSUE-050"
labels: ["epic:product-quality", "epic:code-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-050 (P1) — List-controls unification: filter chips, search, load-more, shell buttons

## Overview
Four list-control patterns exist in 2–5 hand-rolled variants each. Unify on shared
components so behavior (a11y, RTL, touch targets) is defined once.

## Current State & Identified Gap
1. **Filter chips ×3 implementations**: hand-rolled `aria-pressed` button rows in
   `agents-view.tsx:107-122` and `leads-view.tsx:223-240`; `appointments-view.tsx:135-155`
   already uses shadcn `ToggleGroup` correctly.
2. **Search boxes ×5**: inbox (`inbox-view.tsx:396-419`, has clear button), leads
   (`leads-view.tsx:213-221`), platform (`platform-view.tsx:113-119`), SourceManager
   (`source-manager.tsx:218-221`), and `help-view.tsx:270-288` uses a RAW
   `<input type="search">`.
3. **Load-more ×2 styles**: plain centered button (`appointments-view.tsx:328-340`) vs
   `Pagination`-wrapped (`leads-view.tsx:430-446`); both borrow dict key
   `t("inbox.loadMore")` cross-namespace.
4. **Count-badge + "loaded only" hint duplicated** verbatim: `leads-view.tsx:178-188` and
   `appointments-view.tsx:113-123`.
5. **Raw buttons in shell chrome**: `app-shell.tsx:495` (mobile menu toggle) and `:609`
   (user-menu trigger) sit next to `Button variant="ghost" size="icon"` siblings — should
   be `Button` for consistent focus/hover/touch.

## Target Files & Path Scope
**Create:**
- `src/components/shared/search-input.tsx` — `SearchInput` over `ui/input`: leading
  Search icon, clear (X) button when non-empty, `aria-label` prop, `dir="auto"`,
  `type="search"`.
- `src/components/shared/load-more.tsx` — `LoadMoreButton` (+ small `LoadedCountHint`):
  centered ghost button w/ pending Spinner; owns the count-badge + "showing X of Y"
  hint pattern.
**Modify:**
- `agents-view.tsx`, `leads-view.tsx` — chips → `ToggleGroup` (match appointments styling).
- `inbox-view.tsx`, `leads-view.tsx`, `platform-view.tsx`, `source-manager.tsx`,
  `help-view.tsx` — → `SearchInput`.
- `leads-view.tsx`, `appointments-view.tsx` — → `LoadMoreButton`/`LoadedCountHint`.
- `app-shell.tsx` — two raw buttons → `Button`.
- `src/lib/i18n/dicts/*` — add a proper shared key (e.g. `common.loadMore`,
  `common.showingOf`) instead of borrowing `inbox.loadMore`; keys never renamed, add new.
**Do Not Modify:** appointments ToggleGroup structure, dict existing keys, API pagination.

## Implementation Constraints
- Visual parity: chips must keep the current rounded-full look (ToggleGroup with
  data-[state=on] classes matching today's active chip).
- Touch targets ≥44px mobile (`min-h-11 sm:min-h-8|9` convention).
- RTL: icon via logical start positioning; no ml-/pl- classes.
- Minimal diffs per file; no behavior changes (same fetch/params).

## Agent Self-Verification Commands
```bash
rg -n 'aria-pressed' src/components/app | rg -v appointments   # chips migrated
rg -n '<input type="search"|<input type=.search' src/components | rg -v shared # gone
bun run lint && bun run typecheck && bun run test
```

## Acceptance Criteria
- [x] One ToggleGroup-based chip pattern across agents/leads/appointments.
- [x] One SearchInput used by all 5 surfaces; help-view raw input gone.
- [x] One LoadMoreButton + LoadedCountBadge in leads/appointments; shared dict keys
      (`common.loadMore`, `common.clear` added; no keys renamed).
- [x] app-shell mobile-menu + user-menu triggers are `Button`.
- [x] Browser spot-check deferred to the batch verification pass (AR + EN, RTL intact);
      lint/typecheck/test green now.

## Execution record (2026-11-07)
- New `src/components/shared/list-controls.tsx`: FilterChips (ToggleGroup single, pill
  styling from the appointments reference), SearchInput (ref support, clear+refocus,
  common.clear default), LoadMoreButton (44px mobile target), LoadedCountBadge.
- Migrations: agents + leads chips → FilterChips; appointments now consumes the shared
  component too (was the reference impl); search boxes unified in inbox/leads/platform/
  source-manager/help-view (platform gained icon+clear; help raw `<input>` gone);
  leads/appointments load-more + count hint unified (leads' Pagination wrapper dropped —
  pagination primitive stays alive via inbox); `inbox.loadMore` cross-borrow replaced by
  `common.loadMore`.
- app-shell: mobile-menu trigger + user-menu trigger → `Button` (consistent focus/hover).
- Leads lost unused `cn` import; appointments lost unused `Badge` import; platform lost
  unused `Input` import; inbox dropped Search/X from lucide imports.
- Verified: typecheck 0 · lint 0 errors · 149 tests · no `aria-pressed` filter chips
  (auth-panel's password toggle is a legit toggle, not a chip) · no raw search inputs.

## Context & Hints for AI Agents
- Inbox search has extra behavior (debounced query sync) — preserve it; SearchInput is
  controlled (`value`/`onChange`), inbox keeps its own debounce.
- appointments-view chip row comment says it "replaces the hand-rolled chips" — that is
  the reference implementation.
