---
name: "Settings security cluster migrates to Field grammar (D24 opportunistic pass #2)"
id: "ISSUE-074"
labels: ["epic:product-quality", "agent-ready", "priority:medium"]
depends_on: ["ISSUE-073"]
milestone: "v1.0-readiness"
---

# ISSUE-074 — Settings security cluster → Field grammar (D24 pass #2)

## Overview
Second opportunistic Field-grammar migration per D24, continuing ISSUE-073's
pattern: the settings Security tab cluster — password change + 2FA enable +
2FA disable dialogs (`src/components/app/settings/settings-view.tsx`).

## Changes
- **Password-change form**: 3 hand-rolled label stacks → `FieldGroup`/`Field`/
  `FieldLabel`. Error routing added (one state var, auth-panel pattern):
  `pwShort` → new-password field, `pwMismatch` → confirm field (both via
  `FieldError` with `role="alert"` + `sec-pw-*-error` describedby ids);
  server errors stay form-wide.
- **2FA enable dialog**: code + current-password fields → Field grammar; the
  secret readout + copy row stays a plain block (not a form control).
- **2FA disable dialog**: code field → Field grammar.
- **Hand-rolled destructive callouts retired**: the three
  `p[role=alert].border-destructive…` divs → kit `Alert variant="destructive"`
  (ISSUE-072's "never hand-roll Alert" rule; the kit owns dark-mode handling).
- `Label` import retained (workspace/team/integrations forms migrate in a
  later pass — small-batch discipline).

## Verification (all actually executed)
- `bun run typecheck` exit 0 · `bun run lint` 0 errors (5 pre-existing
  warnings) · `bun run test` 275/275.
- Coordinated D23 rebuild + watchdog swap (23:39:24) → browser E2E on the
  fresh artifact: signed in (demo@wasil.ai), Settings → Security tab
  (keyboard activation), password form renders via Field slots; mismatch
  submit → 1 invalid Field, FieldError "كلمتا المرور غير متطابقتين" under
  confirm, `aria-describedby=sec-pw-cf-error`, no double alert; 900px
  responsive layout correct.

## Do Not Modify
- `submitPassword` server contract · 2FA enable/disable flows (FN-3
  re-auth proof) · `destructiveDialogAction` shared class · other settings
  tabs (workspace/team/integrations) — separate later pass.
