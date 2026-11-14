---
name: "Brand mark inlined — root-cause fix for the cache-poisoned /logo.svg path"
id: "ISSUE-051"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-050"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-051 — Inline brand SVG (cache-poisoned /logo.svg path retired)

## Overview
User persisted after ISSUE-050: "Z logo still there please fix root cause" — with
screenshots of the **public header** and the **app loading screen** showing the
dark scaffold Z next to "Wasil AI" text.

## Root cause (confirmed with evidence)
1. `git show df5379f:public/logo.svg` — the ORIGINAL scaffold's `logo.svg` was
   exactly that mark: dark `#2D2D2D` rounded square, white "Z" (3 white paths).
2. The preview delivery layer between the user's browser and this box cached
   that body at path `/logo.svg` and **keys its cache by path, ignoring the
   `?v=` query** — so `?v=2`/`?v=3` cache-busting (ISSUE-049/050) never reached
   the user. Direct `localhost:3000` requests always served the fresh Wasil
   file, which is why every local verification passed while the user kept
   seeing Z. (The Caddyfile itself has no cache directive — the layer is above
   it in the preview system.)
3. Every in-app brand surface fetched the mark via `<img src="/logo.svg?v=N">`,
   so all of them (header, loader, auth, sidebar, footer, 404) showed the
   cached Z on the user's path.

## Fix (branch `fix/issue-051-inline-brand-mark`)
- **`src/components/shared/brand-mark.tsx` rewritten**: renders the Wasil SVG
  **inline as JSX** (gradient + bubble + connection nodes) — no `<img>`, no
  HTTP request, no cache layer can ever substitute a stale body again. The
  component doc explains the history and forbids converting back to
  `<img src="/logo.svg">`.
- `useId()`-suffixed gradient ids (`wasil-g-<uid>`): multiple marks per page
  must not collide on the SVG gradient id (first-in-DOM would win and paint
  later marks wrong).
- `public/logo.svg` kept on disk with correct Wasil content (no in-app
  consumer left; harmless for docs/external references). Favicon stays
  file-based (`favicon.ico`/`icon.svg`/`apple-icon.png` — those paths were
  never the Z).

## Execution record — 2026-11-08

### DoD battery
- `bun run lint` → **0 errors** (5 pre-existing warnings).
- `bunx tsc --noEmit` → **exit 0**.
- `bun run test` → **139 passed | 2 todo (141)** — unchanged baseline.
- `GET /api/health` → `{"ok":true,"service":"wasil-ai","checks":{"db":"up"},"latencyMs":4}`.

### Evidence (agent-browser, both sessions)
- Logged-in app shell: `imgLogo:0` (zero `<img src*=logo>`),
  `inlineSvgMarks:2`, `logo.svg` resource entries: **0**.
- Clean logged-out session (the exact surface from the user's screenshot):
  header renders the inline teal Wasil mark + "Wasil AI", `imgLogo:0`,
  `inline:2`, `logoReq:0` — screenshot `/tmp/inline-public-ar.png`;
  app-shell screenshot `/tmp/inline-landing-ar.png`.
- Auth dialog, loading screen, 404, legal pages all render through the same
  `BrandMark` component → all inline now.

### User note
After this deploy, do ONE normal reload of the preview tab: old cached JS
chunks (the only remaining place that could still request `/logo.svg`) are
replaced by fresh bundles that never touch that path.
