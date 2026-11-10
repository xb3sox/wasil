---
id: ISSUE-051
name: "Fix BrandMark hydration mismatch — static gradient id (useId skew) + kill poisoned /logo.svg path"
labels: [bug, branding, epic-EP9]
depends_on: [ISSUE-049]
milestone: EP9
status: closed
---

# ISSUE-051 — BrandMark hydration mismatch: static gradient id + delete the poisoned `/logo.svg` path

## Summary

User reported a React console error on the landing page:

> A tree hydrated but some attributes of the server rendered HTML didn't match
> the client properties … `<linearGradient id="wasil-g-R6indlb">` vs
> `id="wasil-g-Rqatmlb"` … at BrandMark (src/components/shared/brand-mark.tsx).

The full-screen loader's `BrandMark` rendered **different gradient ids on the
server and the client**. Root cause: `useId()` allocates ids by render-order
position, so when the delivery layer serves HTML from one build and the browser
hydrates with a newer bundle (version skew — the same cache layer that poisoned
`/logo.svg` in ISSUE-049), the two sides allocate different ids and React throws
a hydration mismatch for **every BrandMark on the page**.

While sweeping, one brand-drift surface was also found: route-level
`src/app/loading.tsx` still showed a hand-rolled `Sparkles` chip instead of the
Wasil mark (the last surface not consuming the shared component).

## Root cause

1. `brand-mark.tsx` used `useId()` → `wasil-g-<hash>` per instance. Stable only
   when server and client run **identical render code**; any HTML/JS version
   skew breaks it.
2. `public/logo.svg` (the scaffold's original **Z** bytes — the poisoned path
   from ISSUE-049) still existed on disk. No code referenced it anymore, but its
   mere presence kept the stale-cache failure class alive: any future consumer
   (or the preview layer re-serving cached bytes for that path) could resurrect
   the Z.

## Fix

| File | Change |
|---|---|
| `src/components/shared/brand-mark.tsx` | Replaced `useId()` with a module-level constant `GRADIENT_ID = "wasil-brand-gradient"`. Every instance renders byte-identical `<defs>`, so sharing one id is safe — SVG resolves `url(#…)` to the first definition in document order and all paint identically. Immune to any HTML/JS skew. Bonus: the component is now hook-free and renders inside Server Components. Dropped contradictory `role="img"` (kept `aria-hidden` — decorative). Guard comment documents both lessons (cache + hydration) and forbids reverting either. |
| `src/app/loading.tsx` | Replaced the `Sparkles` chip with `<BrandMark size={48} rounded="rounded-2xl" />` inside the same pulse wrapper — the route-level fallback now shows the real Wasil mark, truly mirroring the AppGate loader. (Possible only because BrandMark no longer calls hooks.) |
| `public/logo.svg` | **Deleted** (`git rm`). The path now 404s — the Z bytes can never be served again, and nothing in `src/` or `public/widget.js` references it (verified by repo-wide grep). |

Non-changes: `src/components/ui/chart.tsx` also calls `useId()` but renders
only client-side inside the gated app (never SSR'd) — no hydration path, left
untouched (minimal diff).

## DoD evidence

- `bun run lint` → **0 errors** (5 pre-existing warnings, untouched files).
- `bunx tsc --noEmit` → **exit 0**.
- `bun run test` → **12 files passed, 139 tests passed + 2 todo (141)** = baseline.
- `curl /api/health` → `{"ok":true,"service":"wasil-ai","checks":{"db":"up"}}`.
- `curl /logo.svg` → **404** (poisoned path dead).
- agent-browser clean session `/` (AR-RTL): renders, `errors` **empty**, console
  shows only HMR logs — **no hydration mismatch**; DOM check
  `linearGradient#wasil-brand-gradient` ×2, `dir=rtl`; screenshot confirms Wasil
  mark in header (crop verified, no Z).
- EN toggle: LTR landing renders, no errors.
- `/login`: Wasil mark in top bar + card header, quick-login role cards render,
  `errors` empty, grep of console for `hydrat|error` → no matches.
- Golden path: quick-login (مالك المساحة) → owner dashboard renders AR-RTL with
  the Wasil mark in the sidebar, **no hydration errors**, 2 BrandMark instances.
- Mobile viewport 390×844: dashboard layout holds RTL.
- Repo-wide sweep: zero `logo.svg` references in `src/` and `public/widget.js`;
  remaining mentions are historical issue/changelog records only.

## Surfaces now consuming the shared BrandMark (13)

`site-header` ×2 · `sections.tsx` · `legal-page` · `login-view` ×2 ·
`auth-panel` ×2 · `app-shell` ×2 · `app-root` (FullScreenLoader) ·
`not-found` · **`loading.tsx` (new in this issue)** — all inline JSX, zero HTTP.
