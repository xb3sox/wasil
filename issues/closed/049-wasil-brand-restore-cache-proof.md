---
id: ISSUE-049
name: "Restore Wasil brand everywhere — cache-proof inline mark + favicon (re-applied after sandbox rollback)"
labels: [bug, branding, epic-EP9]
depends_on: [ISSUE-048]
milestone: EP9
status: closed
---

# ISSUE-049 — Restore Wasil brand everywhere (cache-proof)

## Summary

The user reported the old **Z logo reappearing** across the product. Investigation showed the
sandbox environment had **rolled back** to the pre-fix snapshot (HEAD `85c2468` = ISSUE-048):
the fixes originally shipped as ISSUE-050/051 in the lost snapshot were gone from history and
reflog, and `BrandMark` was back to `<img src="/logo.svg">` — a path served by the preview
delivery layer with **stale, cache-poisoned bytes of the old Z mark** (the layer caches by path
and ignores `?v=` query params).

This issue re-applies the two lost fixes with the same proven, cache-proof technique and adds
an in-code guard comment so the regression cannot ship again unnoticed.

## Root cause

1. `public/logo.svg` was the scaffold's dark **Z** originally; the preview delivery layer cached
   those bytes for the path `/logo.svg` and never invalidated them (query strings ignored).
2. `BrandMark` fetched the logo over HTTP (`<img src="/logo.svg">`), so every one of its ~10
   render surfaces displayed the stale Z to end users — even though the file on disk was the
   Wasil mark (which is why localhost checks passed while the user saw the Z).
3. The favicon had the same exposure via `metadata.icons = { icon: "/logo.svg", … }`.

## Fix (cache-proof by construction)

| File | Change |
| --- | --- |
| `src/components/shared/brand-mark.tsx` | Rewritten: Wasil mark **inlined as JSX SVG** (gradient tile + chat bubble + smile). Zero HTTP fetch → impossible to cache-poison. `useId()` keeps gradient ids unique per instance. Guard comment forbids ever converting back to `<img src="/logo.svg">`. |
| `src/app/icon.svg` | New file-convention icon (Wasil mark, standalone SVG). |
| `src/app/favicon.ico` | New 32×32 BMP-in-ICO (4286 B, valid `00 00 01 00` magic, generated via sharp). |
| `src/app/apple-icon.png` | New 180×180 PNG (sharp). |
| `src/app/layout.tsx` | Removed `metadata.icons` — file-convention icons serve under **hashed, immutable URLs** (`/favicon.ico?favicon.<hash>.ico` …), immune to the path-only cache. |

## DoD evidence (re-run in this environment)

- `bun run lint` → **0 errors** (5 pre-existing warnings).
- `bunx tsc --noEmit` → **exit 0**.
- `bun run test` → **139 passed + 2 todo (141)** — matches the corrected baseline.
- `GET /api/health` → `{"ok":true,"service":"wasil-ai","checks":{"db":"up"}}`.
- agent-browser (clean logged-out session):
  - DOM: `logoImgs: 0` · inline Wasil SVGs: **2** (landing header + footer chip).
  - Favicon links resolved to hashed file-convention URLs:
    `/favicon.ico?favicon.780df5ba.ico`, `/icon.svg?icon.ac905024.svg`,
    `/apple-icon.png?apple-icon.64473b3f.png`.
- Screenshots (all show the Wasil mark, no Z):
  - `/tmp/reapply-landing-ar.png` — landing header (AR/RTL).
  - `/tmp/reapply-auth-ar.png` — auth dialog logo (AR/RTL).
  - `/tmp/reapply-landing-en.png` — landing header (EN/LTR).
  - `/tmp/reapply-app-shell2.png` — logged-in app sidebar (demo owner sign-in golden path).
- Resource-level: `img[src*="logo"]` count is **0** on landing and app shell — the poisoned
  path is never requested.

## Lesson (binding)

The preview delivery layer caches by path and ignores cache-busting queries. **Any brand asset
must ship inside the bundle (inline JSX SVG) or under a hashed file-convention URL. Never
reference `/logo.svg` from app code.**
