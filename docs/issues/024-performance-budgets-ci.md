# 024 — Performance budgets (LCP/INP/bundle) in CI

| | |
|---|---|
| **Epic** | EP6 — Product quality |
| **Labels** | `ci` `quality` |
| **Priority** | P2 |
| **Estimate** | M |
| **Depends on** | — |

## Problem
No performance budgets exist. The Google Fonts `<link>` in `src/app/layout.tsx`
(IBM Plex Sans Arabic + Inter) is render-blocking and is the repo's one lint warning
(`@next/next/no-page-custom-font`). First-load JS is unmeasured, so regressions on the
landing and dashboard ship silently.

## Context
- Money surfaces: landing (`src/components/marketing/*`) and dashboard (`app-shell.tsx` + views)
- `bun run build` produces the standalone artifact and prints per-route first-load JS —
  the natural budget source; CI (`verify` job) already builds on every PR
- 004's bundle-size check is the seed; this issue adds per-route budgets + lab thresholds
- `next/font/google` self-hosts the fonts, killing the lint warning and simplifying
  `style-src` in the CSP (`next.config.ts`)

## Acceptance criteria
- [ ] Fonts moved to `next/font` (self-hosted, no `<head>` stylesheet link); `bun run lint` fully clean — zero warnings
- [ ] Baseline recorded (in-repo doc): LCP, INP, CLS + first-load JS transfer for landing and dashboard, measured on a production build
- [ ] Budgets set with headroom (e.g. landing LCP ≤ 2.5s on a throttled profile; JS-transfer ceiling per route for both surfaces)
- [ ] CI job fails on budget regression: per-route first-load JS from the build output + lab metrics where CI-runnable; baseline doc updated by the PR that moves a budget
- [ ] Image/font audit done: no oversized unoptimized images (`next/image` + sharp are available), font weights subset to what's used

## Out of scope
- Server latency budgets (Sentry traces, 019), widget.js size (025), real-user monitoring

## Verification
- `bun run lint` → 0 warnings (Google Fonts warning gone)
- `bun run build` → per-route first-load JS within budget in the build summary
- Scratch CI run with a deliberately lowered budget → job red; restore → green
- `rg -n "fonts.googleapis.com" src/` → no runtime stylesheet link remains (preconnect/CSP only)

## References
- `src/app/layout.tsx`, `next.config.ts`, `eslint.config.mjs`, `.github/workflows/ci.yml`
- Issue 004 (bundle-size seed), DECISIONS D2 (single-route SPA weight risk)
