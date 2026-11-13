---
name: "shadcn registry landing upgrade — vetted @magicui blocks (grid, beam, marquee)"
id: "ISSUE-078"
labels: ["epic:design-system", "agent-ready", "priority:medium"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-078 — shadcn registry landing upgrade — vetted @magicui blocks

## Overview

Part of the shadcn UI engineering transformation (landing page first, per user
directive "Focus on the landing page now and search for the best registries to
use with best blocks"). Searched the shadcn registry ecosystem via the real CLI
(`bunx shadcn search/view` v4.22 — verified working, no MCP configured in this
sandbox), inspected candidate sources **before** installing, and vendored 3
@magicui primitives adapted to WASIL constraints. **No new dependencies** — all
components import from the already-installed `framer-motion` instead of the
registry's `motion/react` (same API, same library underneath).

## Registry evaluation (evidence-based)

| Candidate | Registry | Verdict | Evidence |
|---|---|---|---|
| animated-grid-pattern | @magicui | ADOPTED | SVG + motion squares; RTL-neutral; brand-colorable via `text-*`; reduced-motion → static grid |
| border-beam | @magicui | ADOPTED | CSS motion-path light on card borders; decorative → null under reduced-motion |
| marquee | @magicui | ADOPTED | Pure CSS ticker; `reverse` prop for RTL reading direction; `pauseOnHover`; repeat copies aria-hidden |
| number-ticker | @magicui | REJECTED | FactsBand values are textual ("5 دقائق", "24/7") — numeric count-up would require fabricated data (violates honesty rule); registry source contains a syntax error (`otionValue` — missing `m`) that a blind `add` would have shipped |
| blur-fade | @magicui | SKIPPED | Existing `Reveal` (framer-motion whileInView) already covers section reveals — churn without value |
| aceternity landing pages / hero blocks | @aceternity | REJECTED | Full-page demos with hardcoded EN copy, own design language, extra deps — breaks RTL/bilingual/brand and the "not a rebuild" constraint |

Registry-source quality note: `shadcn view` output for border-beam and
number-ticker contained corrupted/malformed code — both files were transcribed
from inspected upstream sources with fixes applied. "Inspect before installing"
caught both.

## Changes

- `src/components/ui/animated-grid-pattern.tsx` (NEW) — vendored + adapted
  (framer-motion import; reduced-motion drops the pulsing squares layer, grid
  lines stay).
- `src/components/ui/border-beam.tsx` (NEW) — vendored + adapted (correct mask
  composite classes; brand defaults `--primary` → `--accent`; null when
  reduced-motion).
- `src/components/ui/marquee.tsx` (NEW) — vendored as-is (pure CSS); repeat
  wrappers `aria-hidden` for screen readers.
- `src/app/globals.css` — `.animate-marquee` + keyframes; added to the existing
  reduced-motion kill-switch selector list.
- `src/components/marketing/hero.tsx` — static `.grid-pattern` replaced by
  AnimatedGridPattern (same 44px cell, same radial mask, teal squares at
  0.35 max opacity).
- `src/components/marketing/hero-chat.tsx` — BorderBeam on the chat mock card
  (card gains `relative`; beam clipped by the card's rounded border via
  mask-clip).
- `src/components/marketing/sections.tsx` — TrustStrip quotes became an
  infinite ticker (pauseOnHover, RTL-reversed, edge-fade mask, reduced-motion →
  static grid); Pricing popular card gets a BorderBeam.
- `issues/README.md` + `docs/CHANGELOG.md` — this entry.

## Constraints honored

- No fabricated content: quotes are the existing honesty-labeled personas;
  no client logos were invented for the ticker.
- RTL: marquee reverses scroll direction in RTL (`reverse={dir === "rtl"}`);
  grid pattern and beam are physically symmetric decorations.
- Reduced motion: CSS media query kills the marquee animation globally AND the
  React components gate their animated layers independently.
- A11y: marquee repeat copies aria-hidden; all decorations aria-hidden; beams
  render null for reduced-motion users.

## Verification

- `bun run typecheck` — exit 0.
- `bun run lint` — 0 errors (5 pre-existing warnings, unchanged baseline).
- Browser (agent-browser): AR-RTL hero (animated grid + beam visible), trust
  ticker scrolling in RTL with edge fade (4 repeat wrappers, 12 quote copies in
  DOM), pricing popular beam, EN version, 390px mobile — all render clean.
- Unverified in-browser: `prefers-reduced-motion` emulation is not available in
  the sandbox browser; the reduced-motion paths are code-verified (React gate +
  CSS media query, independent layers) but not screenshot-verified.
