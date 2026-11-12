---
name: "shadcn UI engineering system: Field grammar adoption + last hand-rolled micro-affordances retired"
id: "ISSUE-072"
labels: ["epic:ep5-platform", "agent-ready", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-072 — shadcn UI engineering system: Field grammar adoption + last hand-rolled micro-affordances retired

## Overview
Mission-driven shadcn/ui audit (official shadcn skill + `shadcn info/search/docs` CLI
evidence) found a codebase already at exceptional convention adherence — **zero**
physical direction classes (vs 172 logical), semantic tokens only (one documented
share-page exception, D21-3), 33/33 dialogs titled, uniform Skeleton→ErrRetry→
EmptyState trio, `space-y` only in stock kit. The remaining high-value work was NOT
new components (registry search: no `@shadcn` items beyond the installed kit) but
adopting the installed-but-unused Field kit (the D21-named "next form-polish pass")
and retiring the last hand-rolled micro-affordances, then freezing the grammar in
AGENTS.md so future agents develop faster.

## Current State & Identified Gap (pre-fix evidence)
- `ui/field.tsx` (244 ln, full Field/FieldGroup/FieldLabel/FieldError/FieldSeparator
  API) had **zero imports** — every form stacked raw `div.flex-col.gap-1.5` + `Label`.
- Last hand-rolled bits: `auth-panel.tsx:524` absolute border-t divider;
  `app-shell.tsx:599` bare `<p>` notification empty state; `app-shell.tsx:734` inline
  span progress bar; direct `Loader2` in `app/loading.tsx` + `app-root.tsx` (bypassed
  the localized-label Spinner contract); `overview-view.tsx:438` template-literal
  className instead of `cn()`; `chat-client.tsx` `h-4 w-4`/`h-5 w-5` square pairs.

## Target Files & Path Scope
**Modified:**
- `src/components/app/leads/leads-view.tsx` — add-lead dialog → FieldGroup/Field/
  FieldLabel/FieldError pilot: `data-invalid` on the Field pairs with `aria-invalid`
  on the control; FieldError keeps `role="alert"` + the exact `aria-describedby` ids.
- `src/components/app/auth-panel.tsx` — demo divider → `FieldSeparator` (kit grammar).
- `src/components/app/app-shell.tsx` — notification empty → shared `EmptyState`
  (compact); quota-banner meter → `Progress` primitive (`indicatorClassName` tone).
- `src/app/loading.tsx` + `src/components/app/app-root.tsx` — direct `Loader2` →
  `ui/spinner` (single localized-label spinner).
- `src/components/app/overview/overview-view.tsx` — status-dot className → `cn()`.
- `src/app/chat/[publicId]/chat-client.tsx` — 2 square pairs → `size-*`.
**Docs:** `AGENTS.md` (UI engineering section + staleness fixes), `DECISIONS.md` D24,
`docs/CHANGELOG.md`, `issues/README.md` index.
**Do Not Modify:** sidebar (`app-shell.tsx` chrome — B5 deferral, D24), all kit
`src/components/ui/*`, `.zscripts/*`, i18n dicts (no string changes).

## Deliberate non-adoptions (evidence-based, D24)
- **Badge for count chips inside `<button>`:** rejected — the kit Badge renders a
  `<div>`; `<button>` accepts phrasing content only. HTML validity > primitive dogma.
- **`data-icon` convention:** installed button kit implements
  `[&_svg:not([class*='size-'])]:size-4` sizing, not data-icon CSS — adoption would
  churn 100+ call sites with zero visual benefit. Re-evaluate at kit refresh (040).
- **RHF + zod client layer:** existing manual validation + per-field focus contract
  works and is uniform; adding two dependencies is not justified now.
- **ui/sidebar migration (B5):** working RTL-correct hand-rolled sidebar; high-risk
  chrome rewrite vs zero functional gain. Stays on D21 ordering.
- **Internal registry project:** NOT built — the shared layer
  (`src/components/shared/ui-bits.tsx` families over the kit) already fills that
  role; re-evaluate only if a second app/monorepo appears.

## Agent Self-Verification Commands
```bash
bun run typecheck && bun run lint && bun run test   # 0 errors / 0 / 275
# Coordinated production build + artifact swap (watchdog v5, D23):
bash .zscripts/build.sh   # exit 0, 56MB tarball, :3000 swapped, health 200
# Browser E2E on the fresh artifact:
#  - leads dialog: [data-slot=field]=4, [data-invalid=true]=2 on bad input,
#    [role=alert]=2 FieldErrors, aria-describedby → data-slot=field-error
#  - notification popover: EmptyState slots; EN/LTR + dark + 390px verified
```

## Acceptance Criteria
- [x] Field grammar live in the add-lead dialog — verified in the browser on the
      rebuilt artifact (data-slots, invalid pair, alert contract, RTL rendering).
- [x] FieldSeparator replaces the hand-rolled divider (TS-verified; renders only
      when demoMode=true — browser check deferred, noted honestly).
- [x] EmptyState / Progress / Spinner / cn() / size-* sweeps applied (7 files).
- [x] `bun run lint` 0 errors (5 pre-existing warnings) · typecheck exit 0 ·
      `bun run test` 275/275 (29 files).
- [x] Coordinated production build exit 0 → artifact swapped to :3000 (~7s window,
      health ok) → browser E2E on the new artifact: AR-RTL dashboard, leads Field
      dialog, notification EmptyState, EN/LTR, dark mode, 390px mobile.
- [x] AGENTS.md gains the permanent UI-engineering workflow (skill-first, search
      order, Field grammar, styling laws, gates) — Phase 7 of the UI mission.

## Honest Limitations
- FieldSeparator browser verification deferred (demo-mode-only surface; compiled +
  typechecked, zero-risk composition of already-shipped kit parts).
- Existing forms keep the Label+Input grammar until their next touch (opportunistic
  migration, documented in D24) — the pilot + AGENTS.md rule make new code consistent.
