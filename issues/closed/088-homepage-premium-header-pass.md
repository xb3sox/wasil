---
name: "Homepage premium pass — scroll-reactive header + section polish"
id: "ISSUE-088"
labels: ["epic:design-system", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-087"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-088 — Homepage premium pass: scroll-reactive header + section polish

## Overview

User directive: "focus on the homepage upgrading with shadcn ecosystem to
make it premium." The landing already carries four premium passes (078, 080,
081, 085); a live browser audit (AR/EN × light/dark × 1440/390px) found the
remaining gaps are in *behavioral* polish, not decoration:

1. The header looked identical at rest and mid-page — no depth, no reading
   orientation, no way to tell which section you're in.
2. Testimonial attribution was a plain `name · role` text line — weakest
   card on the page.
3. Comparison rows and the popular plan were static on hover.

## Changes (enabled by the ISSUE-087 split)

### Scroll-reactive header (`site-header.tsx`)

- **One** passive, rAF-throttled scroll listener drives three signals:
  `scrolled` (intensifies the glass with `shadow-lg shadow-foreground/5`),
  `progress` (0..1), and `activeId` (scroll-spy).
- **Scroll-spy**: the last section whose top crossed a reading line at 35%
  viewport height wins; above the first section nothing is active. The
  desktop nav item gets `text-foreground` + a 2px primary underline +
  `aria-current="location"`; the mobile Sheet link gets a tinted background —
  same signal, two grammars.
- **Reading-progress hairline**: 2px gradient bar riding the header's bottom
  border, `scaleX(progress)` with `origin-left rtl:origin-right` so it grows
  from the reading start in both directions. `aria-hidden` — decorative.
- SSR-safe: initial state all-neutral, state set only in the effect.

### Sections

- `trust-strip.tsx`: persona row rebuilt — initials `Avatar` fallback
  (first letters of first two words; Arabic and Latin both work) + stacked
  name/role hierarchy. No fabricated photos; the honesty note still governs.
- `comparison.tsx`: row hover tint (`hover:bg-accent/20`).
- `pricing.tsx`: popular card gains a `from-primary/[0.07]` vertical wash.

## Deliberately NOT done

- No new registry dependencies: BorderBeam family stays banned (ISSUE-082),
  NumberTicker/AvatarStack/logo cloud re-rejected (ISSUE-078/081/085 —
  fabricated numerics + honesty rules). The hero keeps its single spotlight
  moment; one motion moment per screen stands.

## Verification

- `bunx tsc --noEmit` clean; `bun run lint` 0 errors; 289 tests pass.
- Browser (agent-browser): EN light top/scroll (scroll-spy underline +
  hairline grow-from-left), AR RTL scrolled (hairline grows from right,
  المميزات underlined), trust strip avatar initials visible, dark pricing +
  390px mobile all clean; no console errors; no horizontal overflow.
