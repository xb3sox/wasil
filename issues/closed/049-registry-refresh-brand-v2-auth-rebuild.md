---
name: "Registry refresh (shadcn@latest) + brand logo v2 + auth rebuild on registry kits"
id: "ISSUE-049"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-047", "ISSUE-048"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-049 — Registry refresh + brand logo v2 + auth rebuild

## Overview
Stacked user directives: "ok n also use relevant components for new agent ui from
shadcnui and fix all issues" · "also improve the design of avatar using shadcnui
avatar and improve the avatar dropdown list with shadcn dropdown component and also
ensure using shadcn input on all pages and ensure using latest shadcn ui version and
updates" · "review the auth ux ui and fix and use platform logo and fix all ux ui
design issues and bugs from all aspects" · "also this recreate it with clean
implementation and fix the logo everywhere don't use z logo use the wasil platform
logo u can create logo for it" (screenshot: the auth dialog still showing the OLD
scaffold "Z" mark).

## Root causes found
1. **The "Z" logo was a stale browser cache** — `public/logo.svg` had been the Wasil
   sparkle since ISSUE-048, but browsers cache favicon/brand SVGs aggressively, so
   users kept seeing the scaffold Z. Fix = a genuinely new mark (not another cache
   gamble) + `?v=N` cache-busting on every reference.
2. **Registry files shipped physical RTL utilities** (`pl/pr/ml/mr`, `left/right`) that
   never mirror in RTL — the app had hand-fixed the worst (`input-group`, `select`,
   `dropdown-menu`), but `field`, `marker`, `alert`, `avatar` still carried them.
3. **Auth panel** was hand-rolled (absolute-positioned icons, custom divs) instead of
   the registry kits the rest of the app already uses.

## Target Files & Path Scope
- Modify: `public/logo.svg` (v2), `public/og.png` (branded card), `src/components/shared/brand-mark.tsx`,
  `src/app/layout.tsx`, `src/components/app/auth-panel.tsx`, `src/components/app/agents/agent-wizard.tsx`,
  `src/components/app/app-shell.tsx`, `src/lib/i18n/dicts/core.ts`,
  `src/components/ui/{input-group,field,marker,alert,avatar,tabs,separator,sonner,item,kbd,label,input,textarea,button}.tsx`
- Do Not Modify: auth API routes, demo seeding, `select.tsx` + `dropdown-menu.tsx` +
  `dialog.tsx` (kept local — see "Registry update policy" below), dir="ltr" input islands.

## Execution record — 2026-11-08 (branch `feat/issue-059-b1-followup2-auth-logo-wizard`)

### Brand logo v2 (everywhere)
- New mark: speech bubble carrying two nodes joined by a link — "واصل" (connecting):
  customer ↔ business through one conversation. Symmetric (no direction-dependent
  tail), legible 16px→hero, brand teal gradient `#0A7F7F→#055B5B`, white bubble.
- `BrandMark` + favicon references cache-busted to `/logo.svg?v=2` (comment explains
  the bump rule); every brand surface (header, sidebar, loader, auth, footer, legal,
  404) renders the new mark through the shared component — zero Z anywhere.
- `public/og.png` regenerated 1200×630: real logo + واصل AI / Wasil AI wordmark +
  Arabic tagline on the brand gradient (was an unbranded generic wave).

### shadcn registry refresh (CLI 4.23, `shadcn@latest add --overwrite`)
- Updated 14 components: field, marker, input-group, input, avatar, button, label,
  textarea, tabs, alert, separator, sonner, kbd, item (sonner gains lucide toast
  icons; tabs gains cva variants + orientation; item/kbd/separator move to the
  unified `radix-ui` + `cn` packages — both installed).
- **Registry update policy (evidence-based, not blind):** `select.tsx` (upstream
  flipped to `position="item-aligned"` + physical `pr-8/pl-2`/`right-2` indicator —
  an RTL + behavior regression for this app), `dropdown-menu.tsx` (upstream physical
  `pl-8/pr-2/left-2/ml-auto` — pure RTL regression), and `dialog.tsx` (upstream
  hardcoded sr-only "Close", killing the `CloseLabelContext` i18n bridge, and
  `end-4`→`right-4`) were **kept local on purpose**. Documented here so a future
  refresh re-reviews exactly these three.
- Re-applied the RTL logical-utility fixes ON TOP of the updated files:
  `input-group` (ps/pe + ms/me negatives, comment re-added), `field` (`ml-4`→`ms-4`
  error list), `marker` (`before:mr-1/after:ml-1`→`me/ms`), `alert` (re-added
  `rtl:tracking-normal` on AlertTitle), `avatar` (badge `right-0`→`end-0`).

### Auth panel rebuild (clean implementation, zero logic changes)
- All auth logic preserved verbatim: modes (signin/signup/forgot/reset), deep links
  (`?invite/?reset/?verified`), `authErrorField` mapping, 2FA challenge, demo
  personas, role-aware landing. Only the render layer was rebuilt.
- Fields now use the registry kits: `Field`/`FieldLabel` (with `data-invalid` wiring
  so labels join the error state) + `InputGroup` (`Mail`/`Lock`/`KeyRound` addons,
  eye toggle as `InputGroupButton` in the `inline-end` addon) inside `dir="ltr"`
  islands — identical AR/EN geometry, no absolute positioning.
- `Feedback` rebuilt on shadcn `Alert` (error/success/info tones) — one visual
  language with the rest of the app. `CreateOrgPanel` migrated to Field kit too.
- Small UX fixes: error now also tints the label + field (was input-only); demo
  password chip and grid unchanged (already good).

### New-agent wizard (AgentWizard)
- Website + knowledge-URL inputs → `InputGroup` with leading `Link` glyph
  (LTR-anchored like auth inputs; consistent pair in AR and EN).
- Required markers made consistent (business name now marked like description).
- Website hint → `FieldDescription`.

### Other UX/UI fixes found by the sweep
- Nav mobile `Sheet` had no description → Radix `DialogContent missing Description`
  console warning on every open; added sr-only `SheetDescription` + new i18n keys
  `a11y.mainNavDesc` (ar/en parity). Console is now completely clean.
- Raw `<input>` audit: the only remaining native input is source-manager's HIDDEN
  file-picker (`type="file" className="hidden"`) — the correct pattern for file
  triggers; every visible input in the app is shadcn `Input`/`InputGroupInput`.
- Avatar + user dropdown: verified already on registry `Avatar` primitives +
  `DropdownMenu` (ISSUE-047) — identity row, role/staff badges, org row, destructive
  sign-out, RTL-correct alignment; no further changes needed.

## Evidence
- `bun run lint` → 0 errors; `bunx tsc --noEmit` → exit 0.
- `bun run test` → **139 passed, 2 todo, 0 failures** — identical to clean HEAD
  (verified via `git stash` + re-run; the "160" floating in older notes was a stale
  count including the DB-gated knowledge-upload file that now skips).
- Browser (agent-browser): AR auth modal — new logo, InputGroup metrics
  (`logoSrc=/logo.svg?v=2`, email padLeft 8px / padRight 12px), eye toggle present;
  wrong-password state — `role=alert` "بيانات الدخول غير صحيحة", `data-invalid=true`
  on Field, red label, `aria-invalid` on input (`/tmp/au-ar-error2.png`,
  `/tmp/au-ar-login.png`); AR demo login → app shell with v2 logo in both brand
  slots; user dropdown open (identity/badges/org/help/sign-out, RTL-correct,
  `/tmp/au-ar-usermenu2.png`); wizard step 1 (Link-icon URL field, 2 required marks,
  RTL step chips, `/tmp/au-ar-wizard.png`); EN modal — dir=ltr, mirrored paddings,
  mirrored close X, v2 logo (`/tmp/au-en-login.png`); nav sheet open/close → console
  **0 warnings 0 errors**.
- `GET /logo.svg` → 200 (v2 SVG served); favicon refs `?v=2`.
- Not verified live: full sign-up/2FA flows (would need an email catch-up account —
  logic untouched; error/2FA rendering paths share the rebuilt Feedback/Field kit).

## Result
- AC met. ISSUE-049 → closed. Follow-ups: B2 (⌘K Command palette), B3 (charts),
  B4 (Breadcrumb/HoverCard), B5 (sidebar migration), B6 (ContextMenu/Resizable/
  Combobox/ButtonGroup), B7 (copy + toast/loading completeness).
