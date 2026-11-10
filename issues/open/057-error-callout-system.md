---
id: ISSUE-057
name: "Error & callout system — one destructive recipe, Alert info/warning/success variants, unified query-error shape"
labels: [design-system, refactor, epic-EP9]
depends_on: [ISSUE-056]
milestone: EP9
status: open
---

# ISSUE-057 — Error & callout system (from audit DS-02 + DS-03 + DS-06)

## Scope (audit findings)
- **DS-02 (high)**: two alpha recipes for the identical destructive-callout class — `/40+/5` (agents-view:132, source-manager:290, agent-detail:1886, agent-wizard:449, settings:810, inbox:950, chat-bubble:124) vs `/30+/10` (auth-panel:80, app-shell:692, billing:121 mirror at /40). Pick ONE (recommend `/30` border + `/10` bg) and migrate all sites.
- **DS-03 (high)**: 6 different query-error shapes across views. Rule to encode: query-level failure renders `ErrRetry` (extend it with an optional `errorMessage` slot) — including agent-detail:309, appointments:197, leads:294, inbox:471,718 (currently EmptyState-as-error), sources; field-level → `text-xs text-destructive`; settings pills (1708,1784,1825) → bordered destructive recipe.
- **DS-06 (med)**: add `info | warning | success` variants to `ui/alert.tsx` (tokens already exist), then migrate the hand-rolled overrides: appointments:127 (info), billing:121 (warning), inbox:950 + wizard:449 (destructive tints), auth-panel Feedback:79-93 (delegate to Alert), inbox:775-779 (borderless warning strip).

## Acceptance
- `rg "border-destructive/40|border-destructive/30"` → only the canonical recipe remains (documented in alert.tsx or a shared class).
- Every async view's query-failure path renders the same component with retry.
- `ui/alert.tsx` ships default + destructive + info + warning + success; overrides removed from views.
- DoD battery: lint 0 / tsc 0 / tests 141 baseline / browser AR+EN / zero console errors.

## Addendum (ISSUE-062 audit, 2026-11-10)

- Destructive-callout census now shows **three** combos to unify: `/40 + /5`
  (agents-view:132, source-manager:290, agent-detail, wizard:449, settings:811,
  chat-bubble:124), `/30 + /10` (auth-panel:80, app-shell:693), and
  `border-/30 + bg-/5` (inbox-view:950 — name this combo explicitly in the migration).
- platform-view:87-97 is a 7th query-error shape → include in the ErrRetry rule.
