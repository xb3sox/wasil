---
name: "Premium landing registry pick + hero v2 rebuild"
id: "ISSUE-080"
labels: ["epic:design-system", "agent-ready", "priority:medium"]
depends_on: ["ISSUE-078"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-080 — Premium landing registry pick + hero v2 rebuild

## Overview

User directive: "search and pick best registry from shadcn to use for landing
page with its blocks and components for premium upgrade" + "the hero section
not as expected — include it in this turn also to work on it". Searched the
registry ecosystem with the real CLI (`bunx shadcn search <ns> -q <query>`,
new v5 syntax after the CLI update), inspected sources before adopting.

## Registry search results (evidence)

| Registry | Access | Verdict |
|---|---|---|
| @reui (hero-1..16, cta, faq, review, stats) | **PAYWALLED** — license key required (`reui.io/r/new-york-v4/hero-6.json` → 401 Bearer) | Best-documented blocks; cannot inspect or adopt without purchase. If a license is bought later, hero/faq/review blocks are the first candidates. |
| @shadcnblocks (hero1..7+, 3821 blocks) | **PAYWALLED** — API key required | Same as above. |
| @bundui hero-sections-01..05 | hero-01 free; 02/03/05 PRO | hero-01 clean but *below* our current hero (plain grid + Unsplash image). Rich ones locked. |
| @smoothui header-4/5/6 | free | header-5 spotlight hero is the right *idea* but: hard `bg-zinc-950` (dark-locked), violet rgba (not brand), new dep `motion` + smooth-button registry item. Adopt the **concept**, not the code. |
| @cult-ui hero-heatmap/dithering/color-panel | free | Split-hero API is good; visuals need `@paper-design/shaders-react` (heavy new WebGL dep; SSR/perf/reduced-motion risk). Skip. |
| @aceternity hero blocks | free | REJECTED again (hardcoded EN, own design language — breaks RTL/bilingual/brand). |
| @magicui | free | Already integrated in ISSUE-078 (grid pattern, border beam, marquee). |

**Decision (per hierarchy: existing → official → trusted registry → custom):**
premium blocks are paywalled, free ones break a WASIL constraint (theme,
brand, deps, RTL). Pick = keep the vendored @magicui base and **re-derive the
premium patterns** (spotlight beam, live-status badge, glass trust pills,
pill CTAs — structures evidenced in smoothui header-5 + reui hero descriptions)
as custom WASIL code: zero new dependencies, semantic tokens only, RTL-safe,
reduced-motion gated.

## Changes (hero v2 — copy/behavior untouched)

- `src/components/marketing/hero.tsx`:
  - Spotlight beam: top-center conic gradient (color-mix on `--primary`),
    masked fade, framer-motion entrance; reduced-motion → static 55% opacity.
    Centered = direction-free.
  - Badge → live pill: pulsing success dot (`animate-ping`, covered by the
    global reduced-motion blanket) replaces the static Sparkles icon.
  - Trust list → glass pills (`rounded-full border bg-card/60 backdrop-blur`).
  - CTAs → pill-shaped (`rounded-full`); primary keeps lift + brand shadow.
  - EN headline gets `tracking-tight` (Arabic untouched — shaping density).
  - Bottom hairline divider (gradient border fade) before TrustStrip.
- No dict changes, no behavior changes, no new files.

## Constraints honored

- No fabricated content; all copy from existing dict keys.
- RTL: spotlight/blobs/divider physically symmetric; `flip-rtl` arrow kept.
- Reduced motion: beam gated in React; ping/pulse already blanket-kill-switched.
- Zero new dependencies (rejected `motion`, `@paper-design/shaders-react`).

## Verification (all executed)

- `bun run typecheck` — exit 0.
- `bun run lint` — 0 errors (5 pre-existing warnings, unchanged baseline).
- `bun run test` — 275/275 (29 files).
- agent-browser: AR-RTL dark (badge dot inline-start, arrow flipped, pills wrap
  right, gradient shaping intact), AR-RTL light, EN dark, EN light (beam glint,
  pills, citation chip mid-loop), 390px mobile AR light — `scrollWidth <=
  innerWidth` (no horizontal overflow), console clean (dev-only Fast Refresh
  logs only).
- Known non-regression: the 🇸🇦 emoji in `landing.heroBadge` renders as a dark
  blob in the sandbox browser (no flag-glyph font); real browsers render the
  flag. Pre-existing dict content, untouched.
