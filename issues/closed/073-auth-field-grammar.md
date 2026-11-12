---
name: "Auth forms migrate to Field grammar (D24 opportunistic pass — landing funnel)"
id: "ISSUE-073"
labels: ["epic:product-quality", "agent-ready", "priority:medium"]
depends_on: ["ISSUE-072"]
milestone: "v1.0-readiness"
---

# ISSUE-073 — Auth forms migrate to Field grammar (D24 opportunistic pass)

## Overview
ISSUE-072/D24 made the shadcn Field kit (`FieldGroup`/`Field`/`FieldLabel`/`FieldError`)
the form standard and piloted it on the leads add-lead dialog. The highest-traffic
remaining pre-D24 form is the auth surface (`src/components/app/auth-panel.tsx`) —
the login funnel every landing CTA routes to. This issue migrates it render-layer
only: zero state/logic changes.

## Changes (closed in one batch, 2026-11-13)
- `AuthPanel` — all four modes (signin/signup/forgot/reset): 8 hand-rolled
  `div.flex.flex-col.gap-1.5` + `Label` stacks → `FieldGroup` + `Field` +
  `FieldLabel`; `Label` import dropped.
- Field-scoped errors now render via `FieldError` (id `auth-email-error` /
  `auth-password-error`, `role="alert"`) under their field with
  `data-invalid` on the Field ↔ `aria-invalid` on the control, following the
  exact leads-dialog contract. Form-wide errors (rate limit, network, wrong
  2FA code — `errorField === null`) stay in the Feedback alert; no double
  display.
- 2FA challenge block → `Field` (keeps the tinted wrapper classes).
- `CreateOrgPanel` — 2 fields → `FieldGroup`/`Field`/`FieldLabel`; the
  industry `SelectTrigger` drops its redundant `aria-label` (FieldLabel
  `htmlFor` now owns the accessible name, per the D24 contract).
- No i18n changes (all strings pre-existed); no dependency changes.

## Verification (all actually executed)
- `bun run typecheck` exit 0 · `bun run lint` 0 errors (5 pre-existing
  warnings) · `bun run test` 275/275 (29 files).
- Coordinated rebuild per D23 (`bun run build`, watchdog v5 swap at
  23:32:45, health `{"ok":true,...}` post-swap).
- Browser E2E against :3000 production: sign-in wrong-password → password
  Field renders `data-invalid=true`, input `aria-invalid`, FieldError text
  visible, `aria-describedby=auth-password-error`, no form-wide alert;
  demo sign-in golden path boots the dashboard; signup mode AR/RTL desktop
  (4 fields) + 390px mobile render correctly; native `minLength=8` blocks
  short passwords before JS (defense-in-depth unchanged).

## Do Not Modify
- `src/components/app/app-root.tsx` session gate · server auth routes ·
  the Feedback/alert component contract · the `authErrorField` mapping.
