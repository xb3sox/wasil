---
id: ISSUE-057
name: "Error & callout system — one destructive recipe, Alert info/warning/success variants, unified query-error shape"
labels: [design-system, refactor, epic-EP9]
depends_on: [ISSUE-056]
milestone: EP9
status: closed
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

## Resolution (closed)

### Kit (`ui/alert.tsx`)
- `destructive` now carries the canonical tint recipe: `border-destructive/30 bg-destructive/10 text-destructive` (description at `/90`) — documented in-source as the only permitted destructive callout recipe.
- New variants `info` / `warning` / `success` on the same `/30 border + /10 bg` grammar.
- Existing `variant="destructive"` consumers (ErrRetry, wizard step-error, wizard creating-error) inherit the canonical tint — wizard's ad-hoc `/40+/5` overrides deleted.

### ErrRetry (`ui-bits.tsx`)
- Optional `errorMessage` slot: renders the server error (`dir="auto"`, max-w-sm) instead of generic `common.errorDesc`.

### Query-error migrations → ErrRetry (DS-03 rule, 14 shapes retired)
agents-view · source-manager (default errorState) · appointments · leads · agent-detail (whole-view) · inbox ×4 (convs sidebar compact `px-3 py-6`; msgs pane; leads + appts details cards compact `px-4 py-6`) · settings ×4 (team/keys/webhooks/audit) · platform-view (7th shape) · channels · analytics. All pass `errorMessage` from the failed query.

### Callout/tint migrations (DS-02 + DS-06)
- appointments info Alert → `variant="info"`; billing sandbox → `variant="warning"`; inbox escalation-reason → `variant="destructive"`; inbox:950 `/30+/5` combo retired.
- auth-panel `Feedback` delegates to kit Alert (variants carry tints; explicit `role` — a spread `role:undefined` clobbers the kit's `role="alert"`, caught live in browser verification and fixed).
- Danger zones (agent-detail:1897, settings:807) `/40+/5` → canonical `/30+/10`; settings form-error pills ×3 → bordered canonical recipe; 2FA challenge box `/25+/5` → `/30+/10`; chat-bubble note bubble + CSAT rating pair `/40` → `/30`.

### Intentional non-Alert surfaces (documented, conforming to the recipe)
- app-shell trial/quota banner and inbox escalation hint strip: full-width chrome banners/strips already using the canonical `/30+/10` tints — banners stay banners (converting to rounded cards would fight the chrome).
- inbox convQ header strip (pane-header row): compact inline error + retry, same affordance; ErrRetry block would break the 56px header row.
- billing `MeterError`: field-level (meter cell) error — field-level rule (`text-destructive` micro-shape) applies.

### DoD evidence
- `rg "border-destructive/(4|5)"` and `"bg-destructive/[57]"` → 0 hits (only canonical `/30`/`/10` remain).
- Live browser (AR/RTL): appointments info Alert → computed `border oklab(…/0.3)`, `bg oklab(…/0.1)`, primary text; login wrong-credentials → destructive Feedback with `role="alert"`, `id="auth-error"` (aria-describedby intact), canonical `/30+/10`, copy «بيانات الدخول غير صحيحة». 0 page errors.
- `bun run lint` → 0 errors / 5 pre-existing warnings · `bunx tsc --noEmit` → exit 0 · `bun run test` → 174 passed (18 files).
