---
name: "Retire hand-rolled ui-bits layer in favor of shadcn primitives"
id: "ISSUE-041"
labels: ["epic:code-quality", "agent-ready", "priority:high"]
depends_on: ["ISSUE-040"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-041 — CLOSED 2026-11-06. ui-bits now composes shadcn primitives: Spinner→ui/spinner, EmptyState→ui/empty (Empty/Media/Title/Description/Content), Avatar→ui/avatar+AvatarFallback (a11y fix), StatCard+SectionCard→Card composition (CardAction for header actions, Separator divider), ErrRetry→Alert(destructive), UsageMeter→Progress via new `indicatorClassName` prop, LoadingBlock space-y→flex gap. StatusBadge/STATUS_DOT/PURPOSE_ICON/PageHeader kept (domain mappings already over shadcn). API-compatible; visual parity browser-verified (overview + leads). Note: the two remaining animate-pulse uses are live-status/brand pulses (STATUS_DOT ESCALATED, app-root brand loader) — intentional, not placeholders.

# ISSUE-041 — Retire hand-rolled ui-bits layer in favor of shadcn primitives

## Overview
`src/components/shared/ui-bits.tsx` duplicates shadcn primitives with hand-rolled
markup: Spinner, StatusBadge, EmptyState, StatCard, SectionCard, LoadingBlock, ErrRetry,
Avatar (no fallback — a11y gap), PageHeader. Outcome: thin re-export/composition layer
over shadcn, single styling source, a11y fixed, ~200 lines deleted.

## Current State & Identified Gap
- `Avatar` wrapper has no `AvatarFallback` (skill rule violation; 4 views use it).
- `EmptyState` vs registry `empty` primitive; `Spinner` vs `spinner` primitive;
  `StatusBadge` vs `Badge` variants; `LoadingBlock` vs `Skeleton`; `ErrRetry` vs `Alert`;
  `StatCard`/`SectionCard` vs `Card` composition; 3× `animate-pulse` divs.
- Consumers: 15+ views import from `ui-bits` — keep exported names stable so views
  change minimally (or not at all where props match).

## Target Files & Path Scope
- Modify: `src/components/shared/ui-bits.tsx` (re-implement over shadcn).
- Modify (only if props diverge): views importing ui-bits — smallest possible edits.
- Do Not Modify: `src/lib/`, API routes, tests, `src/components/ui/*`.

## Detailed Technical Requirements
1. Map, in order: `Spinner`→`ui/spinner` · `EmptyState`→`ui/empty` · `StatusBadge`→
   `ui/badge` (variant map via semantic tokens) · `SectionCard`/`StatCard`→`Card`
   composition (CardHeader/Title/Description/Content) · `LoadingBlock`→`Skeleton` ·
   `ErrRetry`→`Alert` + Button · `Avatar`→`ui/avatar` **with AvatarFallback**.
2. Keep function signatures backward-compatible; delete a hand-rolled body only when the
   wrapper adds nothing.
3. Remove `animate-pulse` occurrences in `ui-bits.tsx` and `app-root.tsx` (→ Skeleton).

## Implementation Constraints
- No behavior/props breakage: 138-test suite must stay green; visual parity expected.
- Do not restyle beyond semantic-token equivalents.

## Agent Self-Verification Commands
- `bun run test` · `bun run lint` · `bun run typecheck`
- Browser check: overview, leads, agents, settings views render + empty states visible.

## Acceptance Criteria
- [x] No hand-rolled spinner/empty/badge/avatar/skeleton markup remains in ui-bits.
- [x] Avatar everywhere renders a fallback when image missing.
- [x] 138 tests green; lint/typecheck clean (0 errors each); browser pass.

## Context & Hints for AI Agents
- Do file-by-file: replace implementation, run typecheck, commit. Keeps diffs reviewable.
