---
name: "Auth UX/UI review & fixes + unified platform logo (BrandMark)"
id: "ISSUE-048"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-047"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-048 — Auth UX/UI review & fixes + unified platform logo

## Overview
User directive: "review the auth ux ui and fix and use platform logo and fix all ux ui
design issues and bugs from all aspects." The auth surface (sign-in/up/forgot/reset/2FA,
demo grid, CreateOrgPanel) is functionally complete; this pass reviews its UX/UI,
removes the remaining inconsistencies, and unifies the brand mark.

## Current State & Identified Gap
1. **Brand mark drift** — `public/logo.svg` (teal sparkle square) is used raw `<img>` in
   auth-panel, footer, legal, not-found, and as favicon — but the marketing header
   (`site-header.tsx`), the app sidebar (`app-shell.tsx`) and the full-screen loader
   (`app-root.tsx`) hand-roll a `Sparkles`-on-`bg-primary` chip instead. Three sources
   of truth for one brand asset; the chips can (and do) drift from the real mark.
2. **CreateOrgPanel** (signed-in, no org — full-screen standalone page) has: no brand
   anchor at all, a bare `<p role="alert">` error inconsistent with the auth panel's
   `Feedback` block, and a `—` placeholder on the optional Industry select instead of
   real copy.
3. **Auth panel** itself: logo `<img>` is one-off (no shared component); everything else
   (field-level errors, 2FA challenge, inline forgot link, demo grid, dir-isolation for
   LTR inputs) was verified in prior rounds — do not regress it.

## Target Files & Path Scope
- Create: `src/components/shared/brand-mark.tsx`, `issues/in-progress/048-…md`
- Modify: `src/components/marketing/site-header.tsx`, `src/components/app/app-shell.tsx`,
  `src/components/app/app-root.tsx`, `src/components/app/auth-panel.tsx`,
  `src/components/marketing/sections.tsx`, `src/components/marketing/legal-page.tsx`,
  `src/app/not-found.tsx`, `src/lib/i18n/dicts/core.ts`
- Do Not Modify: auth API routes, `src/lib/api.ts` auth methods, dir="ltr" input
  wrappers (hard-won RTL fixes), demo-account seeding, ISSUE-047 registry fixes.

## Detailed Technical Requirements
1. `BrandMark` shared component wrapping `/logo.svg` (decorative: `alt="" aria-hidden`;
   size prop; rounded default `rounded-xl`); adopted in header, mobile Sheet title,
   sidebar, loader, auth panel, footer, legal, 404.
2. CreateOrgPanel: BrandMark + heading anchor, `Feedback tone="error"` for errors,
   real placeholder copy for the industry select (new i18n key `auth.industryPh` ar+en).
3. No physical (left/right) utilities introduced; logical `ps/pe/ms/me` only.
4. Zero API/behavior change on the auth flows.

## Implementation Constraints
- Minimal diff; keep all existing a11y (aria-invalid, role=alert/status, focus
  management, aria-labels) intact.
- i18n parity: new keys must exist in both ar and en blocks.
- Do not touch the DIR-isolated LTR email/password inputs.

## Agent Self-Verification Commands
```bash
bun run lint && bunx tsc --noEmit && bun run test
curl -s localhost:3000/api/health
```
Browser (agent-browser): landing AR+EN header logo, auth dialog (logo, demo grid),
owner demo login → sidebar logo, avatar dropdown regression, 404 page; console clean.

## Acceptance Criteria
- [x] One shared BrandMark used at every brand-mark surface (8 surfaces)
- [x] CreateOrgPanel matches the auth panel's visual language (anchor + Feedback error)
- [x] Industry select shows real optional-copy placeholder (ar+en)
- [x] lint 0 errors · typecheck 0 · tests green (baseline preserved) · health 200
- [x] Browser evidence AR-RTL + EN-LTR, console clean

## Context & Hints for AI Agents
ISSUE-047 (closed, `d7a4b87`) already delivered the avatar/user-menu/wizard/Input sweep
and the shadcn kit refresh — don't redo it. The hand-rolled chips predate logo.svg;
this issue replaces them, not the registry kit. logo.svg colors are fixed (teal/white)
and legible in both themes.

---

## 2026-11-08 — executed (branch `feat/issue-048-auth-ux-brand-logo`)

### Brand unification
- New `src/components/shared/brand-mark.tsx` (`BrandMark`, size + rounded props,
  decorative `alt="" aria-hidden`, natural-size attrs) — single source for the mark.
- Adopted at 8 surfaces: marketing header (desktop chip), mobile Sheet title,
  app sidebar brand row, mobile topbar chip (`lg:hidden`), full-screen loader
  (`app-root`), auth panel anchor, footer, legal page, 404 — all former hand-rolled
  `Sparkles` chips / raw `<img>` now render the real `public/logo.svg`.
- Dead `Sparkles` imports removed (site-header, app-root, app-shell keeps its
  content-area usage).

### Auth/CreateOrgPanel fixes
- `CreateOrgPanel`: brand anchor (BrandMark + centered heading, same identity row as
  auth), error → shared `Feedback tone="error"` block (was a bare `<p>`), Industry
  select placeholder `—` → real copy `auth.industryPh` (ar "اختر المجال — اختياري" /
  en "Select an industry — optional"; parity kept).
- `AuthPanel`: one-off `<img>` → `BrandMark`. Everything else (field errors, 2FA,
  inline forgot, demo grid, dir-isolated LTR inputs) intentionally untouched.

### Evidence
- `bun run lint` → 0 errors (6 pre-existing warnings); `bunx tsc --noEmit` → exit 0.
- `bun run test` → 139 passed, 2 todo, 0 failures (baseline preserved).
- `curl /api/health` → 200 `{"ok":true,"checks":{"db":"up"}}`.
- Browser (agent-browser): EN landing header logo (`/tmp/i048-en-landing.png`), EN auth
  dialog (`/tmp/i048-en-auth.png`), AR landing mirrored (`/tmp/i048-ar-landing2.png`),
  AR auth dialog with LTR input islands (`/tmp/i048-ar-auth2.png`), AR dashboard sidebar
  logo (`/tmp/i048-ar-dashboard.png`), user menu EN (`/tmp/i048-en-usermenu.png`) + AR
  (`/tmp/i048-ar-usermenu.png`), 404 (`/tmp/i048-ar-404.png`), dark mode
  (`/tmp/i048-ar-dark-dash.png`).
- Console clean (HMR/DevTools info only); dev.log all 200s.
- Not browser-verified: CreateOrgPanel live render (requires an org-less account;
  arranging one is destructive). Change mirrors the visually-verified AuthPanel
  patterns; flagged honestly.

### Result
- AC met. ISSUE-048 → closed.
