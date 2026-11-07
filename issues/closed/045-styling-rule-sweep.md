---
name: "Styling rule sweep: gap/size/semantic tokens"
id: "ISSUE-045"
labels: ["epic:code-quality", "agent-ready", "priority:low"]
depends_on: ["ISSUE-041", "ISSUE-042", "ISSUE-043"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-045 — Styling rule sweep: gap/size/semantic tokens

## Overview
Mechanical sweep to the shadcn skill styling rules (rules/styling.md). Low risk, zero
behavior change; do it after the structural issues to avoid rebase churn.

## Current State & Identified Gap (audited 2026-11-06)
- 185× `space-x-*`/`space-y-*` (rule: `flex` + `gap-*`).
- 4× manual `dark:` overrides in `ui-bits.tsx` + `app-shell.tsx` (rule: semantic tokens).
- 3× `animate-pulse` (rule: `Skeleton`) — 2 in app code, 1 is the Skeleton itself.
- 0 raw palette colors, 0 `w-* h-*` pairs — already compliant.

## Target Files & Path Scope
- Modify: `src/components/app/**`, `src/components/shared/**` (class-only edits).
- Do Not Modify: `src/components/ui/*` (kit already follows rules), logic, tests.

## Detailed Technical Requirements
1. `space-y-*` → `flex flex-col gap-*` (or `grid gap-*`); `space-x-*` → `flex gap-*`
   with `items-*` preserved.
2. `dark:` overrides → semantic tokens (`bg-background`, `text-muted-foreground`, …).
3. `animate-pulse` placeholder divs → `Skeleton`.
4. Prioritize shared + high-traffic views first; the long tail may be batched.

## Implementation Constraints
- Class-only diffs; no JSX restructure; visual parity (screenshot-compare suspicious ones).

## Agent Self-Verification Commands
- `rg -c "space-[xy]-\d" src/components/app src/components/shared` → 0
- `rg -n "dark:" src/components/app src/components/shared` → only inside ui kit if any
- `bun run test` · `bun run lint` · `bun run typecheck`

## Acceptance Criteria
- [x] `rg -c "space-[xy]-[0-9]" src/components/app src/components/shared` → 0 (181 conversions,
      17 files, all rule-2 `space-y-*` → `flex flex-col gap-*`; zero horizontal `space-x-*` existed).
- [x] `dark:` → semantic tokens: `destructiveDialogAction` (drop `dark:bg-destructive/60`),
      banner close hover → `hover:bg-foreground/10`.
- [x] No visual regressions — browser pass in light + dark: overview, settings, agent detail,
      inbox, appointments, analytics, public widget.
- [x] 138 tests green; lint/typecheck clean.

## Context & Hints for AI Agents
- Tailwind v4 `space-x-*` uses logical props (RTL-safe), so this sweep is stylistic —
  never let it block a release.

## Execution Notes (2026-11-06)
- Delegated mechanical sweep to a subagent with a strict class-only contract; orchestrator
  reviewed diff + browser-verified. All 181 conversions were vertical spacing.
- Kept 3 semantic exceptions (documented, not placeholders): ESCALATED status-dot
  `animate-pulse` (attention signal), app-root logo pulse (branded boot mark), Sun/Moon
  `dark:hidden`/`dark:block` icon swap (canonical shadcn theme-toggle pattern).
- Out-of-scope leftovers for a future tail sweep: `src/components/marketing/sections.tsx`
  (5× `space-y-*`), `src/components/ui/alert-dialog.tsx` (already flex — trivial swap).
