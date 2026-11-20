# Accessibility audit — Wasil AI (واصل AI)

**Scope:** ISSUE-023 systematic a11y pass (axe-core 4.11.1, WCAG 2.0/2.1 A+AA tags)
on every public and dashboard surface, plus keyboard walkthroughs and the
icon-button label sweep. This file is the live evidence record; re-run the
commands below after any UI change on a scanned surface.

## Scan method

The sandbox `@axe-core/cli` cannot run (no Chrome binary for Selenium); the
equivalent engine runs headless via Playwright + the project's own
`node_modules/axe-core` injected as an inline script (CSP `script-src` allows
`'unsafe-inline'`). **Runner-script status (2026-11-20, ISSUE-129): the
original runners lived outside the repo at `/home/z/.scripts-tmp/` and no
longer exist — the commands below are the preserved procedure, not runnable
paths. Recreate the runners inside the repo (e.g. `scripts/a11y/`) and
re-run the audit: ISSUE-128.**

```bash
node /home/z/.scripts-tmp/axe-audit.js http://localhost:3000            # landing
node /home/z/.scripts-tmp/axe-auth.js workspace-admin@wasil.ai demo1234 "/" "/?view=inbox" "/?view=agents" "/?view=settings" "/?view=channels" "/?view=knowledge" "/?view=leads" "/?view=appointments" "/?view=analytics" "/?view=billing"
node /home/z/.scripts-tmp/axe-audit.js http://localhost:3000/login
node /home/z/.scripts-tmp/axe-audit.js http://localhost:3000/help
node /home/z/.scripts-tmp/axe-audit.js http://localhost:3000/chat/public-demo
node /home/z/.scripts-tmp/icon-sweep.js                                  # icon-button labels
```

## Results (2026-11-13, artifact post `bash .zscripts/build.sh`)

| Surface | WCAG 2.x A/AA violations | Notes |
|---|---|---|
| `/` landing (AR-RTL SSR) | **0** (24 passes) | skip link, focus-managed anchor nav |
| `/help` | **0** (21 passes) | |
| `/login` | **0** (was 1 serious) | contrast fix, see below |
| `/legal/privacy` | **0** (17 passes) | |
| `/chat/public-demo` | **0** (22 passes) | share/chat surface |
| `/?view=overview` | **0** (was 1 serious) | pie sector names, see below |
| `/?view=inbox` | **0** (27 passes) | |
| `/?view=agents` | **0** (23 passes) | |
| `/?view=agent-detail` | covered by agents scan components | |
| `/?view=settings` | **0** (was 1 serious) | dl structure fix, see below |
| `/?view=channels` | **0** (was 1 serious) | focusable snippet, see below |
| `/?view=knowledge` / `leads` / `appointments` / `analytics` / `billing` | **0** each | |

### Fixes landed in this round

1. **`/login` color-contrast (serious 4.26:1)** —
   `login-view.tsx` brand aside badge used `text-primary-foreground/80`;
   Tailwind v4 alpha modifiers mix in oklab, and /80 over `--primary` measured
   4.26:1 (needs 4.5:1). Bumped to `/90` (~4.9:1). Empirically verified that
   `/85`, `/90` siblings pass; only `/80` failed (axe measured, not hand-mathed).
2. **Overview `svg-img-alt` (serious ×2)** — Recharts Pie marks each sector
   `role="img"` with no accessible name. First attempt (`aria-hidden` wrapper)
   was WRONG: Recharts 2.15's `accessibilityLayer` keeps the chart keyboard-
   operable, so hiding it tripped `aria-hidden-focus`. Final fix: `Cell
   aria-label={label}` — chart stays keyboard-navigable and named (verified:
   2/2 sectors named post-fix).
3. **Settings `definition-list` (serious)** — shadcn `Separator` (decorative →
   `role="none"`) as a direct `<dl>` child is illegal HTML structure. Replaced
   the two in-dl Separators with `border-t border-border/70 pt-4` on the row
   `<div>`s. Exception to the "use Separator, not border-t" styling law,
   documented inline: HTML validity > primitive dogma (ISSUE-072 precedent).
   Unused `Separator` import removed.
4. **Channels `scrollable-region-focusable` (serious)** — the embed-snippet
   `<pre>` scrolls horizontally but was not keyboard-focusable. Added
   `tabIndex={0}` + focus-visible ring + a new dict label `ch.snippetAria`
   (ar + en: "Widget embed code — scrollable region").

### Waivers

None. Every serious/critical violation was fixed; nothing was waived.

## Keyboard walkthrough (agent-browser, AR-RTL)

- **Landing bypass**: first Tab lands on the skip link
  ("تجاوز إلى المحتوى", `outline: auto` visible); Enter moves focus to
  `MAIN #main` (tabIndex=-1 target). WCAG 2.4.1 verified live.
- **Landing anchor nav**: Enter on a desktop nav button smooth-scrolls AND
  moves focus to the section (`scrollToSection` explicit `el.focus()` —
  verified: focus landed on `SECTION #features`).
- **Login form**: email input receives focus on load (`autoFocus`); Tab order
  password → show/hide → submit → mode toggle → back link; all reachable, no
  traps observed.

### Full keyboard walkthroughs (2026-11-13, Playwright keyboard-only, AR-RTL)

Every stop recorded the focused element + focus visibility (computed
`box-shadow` ring / `outline`). Runner: `/home/z/.scripts-tmp/keyboard-walk.js`
+ `/home/z/.scripts-tmp/walk-b.js`; raw evidence:
`/home/z/.scripts-tmp/keyboard-walk-results.json`, `walkb-results.json`.

1. **Auth sign-in (keyboard only)** — email field is the load `autoFocus`
   target (`#auth-email`); Tab order email → password → show/hide → submit;
   Enter on the password field submits; dashboard reached (`/`). Tab order
   recorded from live stops, not assumed (v1's assumed order was wrong — the
   forgot-password link sits between email and password).
2. **Auth 2FA challenge (keyboard only)** — 2FA armed via the real API
   (setup → RFC-6238 TOTP code → enable 200), then a fresh keyboard-only
   sign-in: the challenge input `#auth-2fa` receives `autoFocus` on mount,
   typed the computed code, Enter → dashboard reached. 2FA then disabled via
   the real API (disable 200 — state restored to pre-audit).
3. **Inbox triage (keyboard only)** — conversation rows are real `<button>`s
   (reachable by Tab; status-dot `span[role=img]` inside). Enter opens the
   conversation; composer receives focus; Enter-in-composer sends (the
   composer's own `onKeyDown` contract, hint chip documented). For an
   AI-handled conversation the operator path is Takeover ("تسليم لي") first —
   walked it: takeover → reply sent (draft cleared + message in thread) →
   Resolve ("تم الحل") → AlertDialog confirm focused and Enter'd → resolved
   banner ("تم حل هذه المحادثة") verified. No traps; every stop focus-visible
   (`ring` via box-shadow).
4. **Chat send (keyboard only, public demo `/chat/public-demo`)** — composer
   `#wasil-composer` focused by keyboard, Arabic message typed, Enter →
   visitor turn rendered AND the AI reply streamed back end-to-end.

## Dark-mode axe scans (2026-11-13, `axe-dark.js` / `axe-dark-auth.js`)

`localStorage.theme=dark` pre-hydration (next-themes boots `.dark` on
`<html>`), then the same WCAG 2.x A/AA pass. Theme-aware surfaces only —
`/help` + `/legal/*` are standalone server pages without the ThemeProvider
(always light; already scanned clean) and `/chat/*` is fixed-light by design
(D21-3):

| Surface (dark) | critical/serious | passes |
|---|---|---|
| `/` landing | **0** | 24 |
| `/login` | **0** | 24 |
| `/?view=overview` | **0** | 26 |
| `/?view=inbox` | **0** | 27 |
| `/?view=agents` | **0** | 23 |
| `/?view=settings` | **0** | 30 |
| `/?view=channels` | **0** | 27 |
| `/?view=knowledge` | **0** | 28 |
| `/?view=leads` | **0** | 27 |
| `/?view=appointments` | **0** | 25 |
| `/?view=analytics` | **0** | 26 |
| `/?view=billing` | **0** | 26 |

**TOTAL: 0 critical/serious across all 12 theme-aware surfaces in dark mode.**

## Icon-only buttons

`node icon-sweep.js`: 41 `<Button size="icon">` callsites checked — 38 carry
`aria-label` within their JSX block. 3 flagged are false positives, verified by
reading the call sites:

- `agents/agent-detail.tsx:356` — `asChild` anchor child carries
  `aria-label` + `title` (`agents.sharePage`).
- `ui/calendar.tsx:194` — day button renders the day number as text content
  (not icon-only).
- `ui/sidebar.tsx:268` — kit `SidebarTrigger` is never imported (hand-rolled
  sidebar per D24/B5 deferral); stock kit file stays untouched.

## Global focus-visible baseline (deliberate non-change)

`globals.css` has no dedicated `:focus-visible` rule, but
`* { @apply border-border outline-ring/50 }` colors the browser-default focus
outline with the ring token on every element, and 57 component-level
`focus-visible:ring-*` rules cover interactive surfaces (verified present in
the audit). Adding a global `outline` rule would double-ring the ~57 surfaces
that already ring. The issue's intent — focus is never invisible — is met by
the existing baseline; a literal `:focus-visible` block is deferred until the
kit refresh (ISSUE-040) revisits focus CSS.

## Status (2026-11-13): ISSUE-023 CLOSED

All remaining work completed:

- ✅ Full keyboard walkthroughs — sign-in, 2FA challenge (armed + walked +
  disarmed via the real API), inbox triage (list → takeover → reply →
  resolve), chat send — recorded above with per-stop focus evidence.
- ✅ Dark-mode axe scans — 0 critical/serious on all 12 theme-aware surfaces.
- ✅ ISSUE-007 DoD a11y bullet — added to the issue's Technical Requirements
  (the `docs/definition-of-done.md` deliverable does not exist yet; 007 is
  still open, so its owner bakes the bullet in when creating the file).
