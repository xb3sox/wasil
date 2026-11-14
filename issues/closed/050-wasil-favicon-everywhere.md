---
name: "Wasil favicon everywhere — kill the stale-Z tab icon for good"
id: "ISSUE-050"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-049"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-050 — Wasil favicon everywhere (stale-Z tab icon)

## Overview
Follow-up user report after ISSUE-049 ("Z logo stil there ! please replace it
everywhere with Wasil logo not Z logo"). ISSUE-049 replaced every in-page brand
surface and concluded the Z was stale browser cache — but it never fixed the
**favicon layer**, which is exactly where the Z survived:

1. **No real `favicon.ico` existed.** Browsers request `/favicon.ico` by
   convention; with no file the dev server 404s and the browser keeps showing
   whatever it cached at that URL long ago (the scaffold Z).
2. **The favicon/apple references pointed at `/logo.svg?v=2`** — a *fixed* URL
   whose cache lifetime nobody controls, and an SVG `apple-touch-icon` that
   Safari/iOS cannot use at all.
3. No file-convention icons, so no hashed immutable URLs existed for icons.

## Fix (branch `fix/issue-059-wasil-favicon-everywhere`)
- **`src/app/favicon.ico`** (new, 32×32 BMP-in-ICO generated from `logo.svg`
  via sharp → ffmpeg): the implicit `/favicon.ico` request now returns the
  Wasil mark with HTTP 200, evicting any cached Z at that URL.
- **`src/app/icon.svg`** (new): Next.js file-convention icon.
- **`src/app/apple-icon.png`** (new, 180×180, sharp): real PNG for Safari/iOS
  home-screen icons (SVG apple icons are ignored).
- **`src/app/layout.tsx`**: removed the manual `icons` metadata entry — file
  conventions now emit `<link>` tags with **hashed, immutable URLs**
  (`/favicon.ico?favicon.<hash>`, `/icon.svg?icon.<hash>`,
  `/apple-icon.png?apple-icon.<hash>`), so a stale cached tab icon can never
  survive a future logo change again.
- **`brand-mark.tsx`**: cache-bust bumped `?v=2 → ?v=3` (force-refresh any
  in-page instance that could have been poisoned mid-transition).
- Repo-wide sweep re-confirmed: zero `z.svg/z.png/z.ico`, zero `>Z<` glyphs,
  widget badge = "واصل AI", og.png = Wasil card. Only `brand-mark.tsx`
  references `/logo.svg`.

## Execution record — 2026-11-08

### DoD battery
- `bun run lint` → **0 errors** (6 pre-existing warnings).
- `bunx tsc --noEmit` → **exit 0**.
- `bun run test` → **139 passed | 2 todo (141)** — byte-identical to clean
  `main` under `git stash` (the earlier "160" note predates the test
  consolidation in ISSUE-047..049; verified not a regression from this branch).
- `GET /api/health` → `{"ok":true,"service":"wasil-ai","checks":{"db":"up"},"latencyMs":18}`.

### Evidence
- `curl /favicon.ico` → **HTTP 200, 4314 bytes, magic `00 00 01 00`** (valid
  ICO, Wasil mark); `/icon.svg` → 200 (1363 bytes); `/apple-icon.png` → 200.
- DOM link tags (agent-browser, both `ar` and `en` sessions):
  `icon → /favicon.ico?favicon.99589ea3.ico`, `icon → /icon.svg?icon.0f1aeae1.svg`,
  `apple-touch-icon → /apple-icon.png?apple-icon.3aeb33e8.png`; in-page brand
  imgs at `/logo.svg?v=3`.
- Screenshots: AR auth dialog (the surface from the user's screenshot) shows
  the Wasil bubble mark (`/tmp/wasil-auth-ar.png`); AR + EN landings, app
  shell sidebar, and the app loading screen all show Wasil
  (`/tmp/wasil-public-ar.png`, `/tmp/wasil-landing-en.png`); no console/page
  errors.

### User note
If a tab still shows Z after this deploy: it is that tab's own cache — close
and reopen the tab once. Every URL that can serve the icon is now either
version-busted (`v=3`) or content-hashed, so this was the last possible
stale-Z source.
