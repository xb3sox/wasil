---
name: "next/font, next/image, tailwind config fix"
id: "ISSUE-035"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:medium"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-035 — next/font, next/image, tailwind config fix

## Overview
Three verified asset-hygiene debts: (1) Google Fonts loaded via `<link>` in
`src/app/layout.tsx:61-66` — the repo's single lint warning
(`@next/next/no-page-custom-font`) and a render-blocking request; (2) 4 raw
`<img>` tags (all `/logo.svg`) instead of `next/image`; (3) `tailwind.config.ts`
content globs point at non-existent root dirs (`./pages|./components|./app`) —
inert dead config under the Tailwind v4 CSS-first pipeline. All are safe,
sandbox-verifiable fixes with visual checks.

## Current State & Identified Gap
- Fonts: `IBM Plex Sans Arabic` (300-700) + `Inter` (400-700) via
  fonts.googleapis.com `<link>` in `layout.tsx` `<head>`; `lang`/`dir` are
  server-rendered from the `wasil_lang` cookie (`layout.tsx:59`) — Arabic glyph
  rendering and RTL are do-not-regress.
- Images (verified grep, all `/logo.svg`): `src/app/not-found.tsx:27`,
  `src/components/app/auth-panel.tsx:285`,
  `src/components/marketing/sections.tsx:642`,
  `src/components/marketing/legal-page.tsx:27`.
- Tailwind: `postcss.config.mjs` uses `@tailwindcss/postcss`; `globals.css` uses
  `@import "tailwindcss"` + `@theme inline` and contains **no** `@config`
  directive — so `tailwind.config.ts` (darkMode, content, theme extend) is not
  wired in at all.

## Target Files & Path Scope
**Create:** none (decision record goes into existing `DECISIONS.md`).
**Modify:**
- `src/app/layout.tsx` — replace `<link>` fonts with `next/font/google`
  (`IBM_Plex_Sans_Arabic` + `Inter`, weights/subsets incl. `arabic`, `latin`);
  wire CSS variables; drop the two preconnect links.
- The 4 `<img>` files listed above → `next/image` (static import of
  `/logo.svg`), preserving alt/aria attributes and dimensions.
- `tailwind.config.ts` — see Requirement 3 (fix or delete + record).
- `package.json` + delete `src/components/ui/form.tsx` — remove the dead form stack:
  `react-hook-form`, `@hookform/resolvers` (verified: zero usages outside the stock
  wrapper; no `useForm`/`zodResolver` anywhere in app code).
**Do Not Modify:**
- `src/app/globals.css` `@theme` tokens (beyond adding font variables), i18n
  dicts, `postcss.config.mjs`, cookie/lang logic in `layout.tsx`.

## Detailed Technical Requirements
1. `next/font` migration must keep identical families/weights and self-host the
   fonts; Arabic subset is mandatory — verify Arabic glyphs render before/after
   (e.g. "واصل" in landing copy) and visually compare letterforms.
2. `next/image`: static-import the logo once (e.g. a shared component if that
   keeps the diff smallest — otherwise 4 local imports); keep `alt=""` /
   `aria-hidden` semantics exactly as today; `width`/`height` from the import.
3. Tailwind decision: verify `tailwind.config.ts` is truly unwired (no
   `@config` in CSS — verified; confirm no build-time tooling reads it), then
   EITHER fix `content` to `./src/**/*.{js,ts,jsx,tsx,mdx}` IF any config key is
   still consumed, OR delete the file and record the decision + evidence in
   `DECISIONS.md` (preferred if fully inert; `tailwindcss-animate` utilities
   currently used must keep working — verify one, e.g. accordion animation).
4. RTL integrity: run the browser checks with `wasil_lang=ar` (default) and
   `en`; logical props must be unaffected.
5. Dead form stack: delete `ui/form.tsx`, drop the two deps; typecheck plus a
   broad UI click-pass must stay green (they were never imported).

## Implementation Constraints
- Out of scope: performance budgets (ISSUE-024), a11y audit (ISSUE-023),
  memoization, font-family changes, marketing copy edits.
- Sandbox rules: no `next build` beside the dev server (D18b); no restarts —
  verify via the running dev server; font download by `next/font` at dev-boot
  may require network: if the sandbox blocks it, document that and verify in CI
  (cross-ref ISSUE-004) rather than reverting to `<link>`.

## Agent Self-Verification Commands
```bash
bun run lint                    # 0 errors AND 0 warnings (font warning gone)
bun run typecheck               # exit 0
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/            # 200
curl -s http://localhost:3000/ | grep -c 'fonts.googleapis.com'          # 0
curl -s http://localhost:3000/ | grep -c '_next/static/media'            # ≥1 (self-hosted fonts)
# browser check (agent-browser): landing + auth dialog + /legal + 404 page, ar & en, logo renders, RTL intact
grep -rn "@config" src/app/globals.css || echo "tailwind config truly unwired"
```

## Acceptance Criteria
- [ ] No `fonts.googleapis.com` requests; fonts self-hosted via `next/font`
      with Arabic subset; `lint` reports 0 warnings repo-wide.
- [ ] All 4 raw `<img>` replaced by `next/image`, alt/aria preserved.
- [ ] `tailwind.config.ts` fixed or deleted with a `DECISIONS.md` entry
      including the verification evidence; animations still work.
- [ ] Visual browser check: landing/auth/legal/404 in ar+en — glyphs correct,
      RTL intact, no layout shift regressions.
- [ ] Dead form stack gone: `react-hook-form`/`@hookform/resolvers` removed,
      `ui/form.tsx` deleted, typecheck + UI unaffected.
- [ ] `bun run lint` 0 errors/warnings · `typecheck` exit 0 · health 200.

## Context & Hints for AI Agents
- The font warning is currently the repo's ONLY lint warning — killing it is the
  clean way to let ISSUE-032 claim "0 warnings" meaningfully.
- `next/image` with static SVG import requires no config; do NOT enable
  `dangerouslyAllowSVG`.
- If `next/font` fails at dev boot due to sandbox network, that is a legitimate
  documented block — CI (ISSUE-004) verifies the build path.
- Related: ISSUE-024 (budgets will reward self-hosted fonts), ISSUE-032
  (lint strictness), ISSUE-036 (gate).

## Status correction (ISSUE-100, 2026-11-15) — re-opened per tracker protocol

The `closed/035` twin created by the `6b8dd37` bookkeeping commit claimed full closure,
but two acceptance criteria are FALSE against today's tree:

1. **Fonts self-hosting never landed.** `rg -n "next/font" src/` → zero matches; `src/app/layout.tsx`
   still loads `https://fonts.googleapis.com/css2?...` as a live stylesheet (preconnect +
   stylesheet link). The record's "6 woff2 preloads, 0 googleapis refs" describes work that
   does not exist in any commit.
2. **tailwind.config.ts resurrection.** The config WAS deleted by `6ea141b` (2026-11-07
   hygiene audit) and the record said so — but the `6b8dd37` snapshot commit (2026-11-14)
   restored it. It is dead weight today: no `@config` in `globals.css` (TW4 CSS-first
   `@theme`), no references anywhere; it even imports `tailwindcss-animate` (the package
   Wave-0 hygiene wants gone).

Verified still-true claims (kept):
- Raw `<img>` sites: 0 in src/ today — the logo surfaces are the inline-SVG `BrandMark`
  (ISSUE-049). The record's "logo-img.tsx" component name was wrong; the substance held.
- Dead form stack: react-hook-form/@hookform absent from package.json.
- Lint: clean at the 2026-11-07 point in time (repo now carries 11 justified warnings
  from later waves — point-in-time criterion, not a regression of this issue).

Remaining work: (a) fonts self-hosting via `next/font` (IBM Plex Sans Arabic + Inter,
AR glyphs + RTL verified), (b) delete `tailwind.config.ts` with a DECISIONS note
(D20 already records the TW4 CSS-first stance — extend it). Then re-close with fresh
HTML-grep evidence (0 googleapis refs + woff2 preloads).

---

## Closure — 2026-11-16 (orchestrator, Wave F)

Remaining items (a) and (b) from the status correction are now landed and verified:

1. **Fonts self-hosted via `next/font`** (`src/app/layout.tsx`): `IBM_Plex_Sans_Arabic`
   (300–700, subsets arabic+latin) + `Inter` (400–700, latin), `display: swap`,
   variables `--font-plex-sans-arabic` / `--font-inter` mounted on `<html>`;
   both preconnects + the stylesheet `<link>` deleted; `--font-wasil` stack in
   `globals.css` now consumes the variables (family order preserved — Plex
   primary/Arabic, Inter Latin fallback). Recorded as **D29**.
2. **`tailwind.config.ts` deleted + `tailwindcss-animate` removed from
   package.json** (bun remove; 0 refs left in package.json/bun.lock). Inertness
   evidence: no `@config` in globals.css (TW4 `@theme inline`), zero references
   repo-wide. Recorded in **D29**.
3. **Discovery fixed en route:** `animate-accordion-up/down` had no TW4 theme
   entries — the accordion animation silently no-oped since the TW4 move (the
   unread config never provided it). Keyframes + `--animate-accordion-*`
   restored in `@theme inline` (Radix height vars); verified live in the app
   help search results: `getAnimations()` captured `accordion-down` running on
   open.

**DoD evidence (exact commands)**
- `curl -s http://127.0.0.1:3000/ | rg -c 'fonts.googleapis'` → **0**;
  `rg -o '_next/static/media.*?\.woff2' | wc -l` → **11** self-hosted font
  files; `<html class="ibm_plex_sans_arabic_…__variable inter_…__variable">`;
  computed h1 fontFamily = `"IBM Plex Sans Arabic", "IBM Plex Sans Arabic
  Fallback", Inter, "Inter Fallback"` (next/font metric fallbacks — zero-CLS).
- `bun run lint` → **0 errors / 20 warnings** — the repo's
  `no-page-custom-font` warning is gone (21 → 20, no new warnings).
- `bun run typecheck` → exit 0 · `bun run test` → **36 files / 349 passed /
  2 todo** / 0 failures (same counts as pre-wave — no test surface touched).
- Browser (agent-browser): AR landing glyphs + console overview (Inter Latin +
  Plex Arabic) render identical letterforms; `dir=rtl/ltr` switching intact;
  accordion animation verified running (help search hit "How do I create my
  first agent?" → content opens with `accordion-down` animation). Screenshots:
  `audit/wave-f-landing-ar-fonts.png`, `audit/wave-f-app-accordion-anim.png`.
- Raw `<img>` sites: still 0 (unchanged from ISSUE-100 correction — inline-SVG
  BrandMark). Dead form stack: still absent. Health: 200.
