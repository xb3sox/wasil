---
name: "Error/feedback state unification: ErrRetry everywhere, GatedButton, small state gaps"
id: "ISSUE-051"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-047"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-051 (P1) — Error/feedback state unification (ErrRetry + GatedButton + state gaps)

## Overview
The shared `ErrRetry` alert (`ui-bits.tsx:229`) exists and is used in 6 places, yet ~9
surfaces hand-roll divergent error blocks, and the gated-button pattern is hand-rolled
4× while a working abstraction (`GatedButton` in agent-detail) stays private. Unify so
error and gated feedback look/behave identically everywhere.

## Current State & Identified Gap
1. Hand-rolled destructive error bars: `agents-view.tsx:132-137`, `source-manager.tsx:289-296`,
   `agent-wizard.tsx:447` — all re-style `border-destructive/40 bg-destructive/5` + retry.
2. `EmptyState` misused as an error block (icon-less "error + retry"):
   `appointments-view.tsx:196-205`, `leads-view.tsx:293-302`, `inbox-view.tsx:469-479`,
   `679-686`, `988-995`. Query errors should be `ErrRetry` (EmptyState stays for true
   no-data).
3. Inline `role="alert"` error paragraphs re-drawn 6× (`settings-view.tsx:1708,1784,1825`,
   `agent-wizard.tsx:492`, `auth-panel.tsx:598`) — acceptable inline-form errors, but
   standardize styling via one small shared component if diff stays small.
4. Gated disabled button + tooltip hand-rolled 4×: `agents-view.tsx:91-101`, `317-327`,
   `billing-view.tsx:240-249`, `source-manager.tsx:264-275`; `agent-detail.tsx` has a
   private `GatedButton` (385+).
5. Small state gaps: platform tenant-search empty renders bare "—" cell
   (`platform-view.tsx:139-146`); `PageSpinner` called without `label` renders empty
   sr-only span (`app-shell.tsx:42/46/50`); overview channel pie renders all-zero pie for
   non-empty accounts with 0 conversations (`overview-view.tsx:143-151`).

## Target Files & Path Scope
**Create:**
- `src/components/shared/gated-button.tsx` — move `GatedButton` out of agent-detail:
  props `{ disabled, reason?, tooltip?, ...ButtonProps }`; when disabled+reason renders
  Tooltip-wrapped trigger; Touch 44px convention.
**Modify:**
- `agent-detail.tsx` — import the shared component (delete local copy).
- `agents-view.tsx`, `billing-view.tsx`, `source-manager.tsx` — migrate the 4 hand-rolled
  gated buttons.
- `agents-view.tsx`, `source-manager.tsx`, `agent-wizard.tsx` — error bars → `ErrRetry`.
- `appointments-view.tsx`, `leads-view.tsx`, `inbox-view.tsx` — error-EmptyStates →
  `ErrRetry` (keep genuine empty states untouched).
- `platform-view.tsx` — no-match row → compact `EmptyState`.
- `app-shell.tsx` — `PageSpinner` default label (`common.loading` key if present, else
  add one AR+EN).
- `overview-view.tsx` — hide pie block (render existing empty pattern) when total === 0.
**Do Not Modify:** `ErrRetry` itself, settings inline form errors unless trivial, any
query/data hooks.

## Implementation Constraints
- Preserve every existing retry handler and error copy key. ErrRetry takes
  `onRetry` + optional `message` — map each site's existing message key.
- agent-detail's GatedButton may carry extra logic (usage-plan gating) — keep its props
  API; widen shared component to cover all 5 call sites.
- No new dict keys except a loading label if needed (AR + EN together).

## Agent Self-Verification Commands
```bash
rg -n 'border-destructive/40 bg-destructive/5' src/components/app | rg -v ui-bits  # gone
rg -n "EmptyState" src/components/app/inbox/inbox-view.tsx src/components/app/leads/leads-view.tsx src/components/app/appointments/appointments-view.tsx | rg -i "error|retry"  # no error EmptyStates
bun run lint && bun run typecheck && bun run test
```

## Acceptance Criteria
- [x] All query-error surfaces render shared `ErrRetry` (with `message` prop preserving
      the specific API error text; `common.errorDesc` fallback from ISSUE-047).
- [x] One shared `GatedButton` used by 6 call sites (agent-detail 3×, agents-view 2×,
      billing, source-manager); local copy deleted.
- [x] Platform empty-search shows real copy (`pl.tenantsEmpty`, AR+EN); PageSpinner
      always announces a label (`common.loading` default); overview hides zero-data pie.
- [x] Browser verification in the batch pass; lint/typecheck/test green now.

## Execution record (2026-11-07)
- `ErrRetry` gained optional `message` (default `common.errorDesc`) — unified blocks keep
  their specific error text instead of regressing to generic copy.
- New `src/components/shared/gated-button.tsx` (allowed/busy/label/variant/size/
  className/wrapperClassName/ariaLabel); migrated: agent-detail (import shared, local
  copy deleted), agents-view new-agent + card-Ellipsis (icon) gates, billing activate
  gates, source-manager add gate.
- Error bars → ErrRetry: agents-view, source-manager default, agent-wizard create-error.
- EmptyState-as-error → ErrRetry: appointments, leads, inbox list + messages; inbox
  inline AlertTriangle rows (conv header, lead pane, appts pane) → compact ErrRetry
  (`px-4 py-4 text-start` for side panes). Danger-zone scaffolds (settings/agent-detail)
  intentionally untouched — they are confirm-sections, not load errors.
- Platform tenant empty cell: "—" → `pl.tenantsEmpty` (new key, AR+EN).
- PageSpinner: sr-only label defaults to `common.loading`.
- Overview channel pie: `channelTotal === 0` → honest `ov.noConversations` line.
- Verified: typecheck 0 · lint 0 errors · 149 tests.

## Context & Hints for AI Agents
- Do not change fetch hooks or add retry logic — this is presentation-layer only.
- inbox error rows are inside scroll panes; keep compact sizing (`compact` ErrRetry prop
  if needed — extend ErrRetry minimally if a size prop is required).
