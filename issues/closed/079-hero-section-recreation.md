---
name: "Hero section recreation — gradient accent, CTA hierarchy, chat-mock depth stack"
id: "ISSUE-079"
labels: ["epic:design-system", "agent-ready", "priority:medium"]
depends_on: ["ISSUE-078"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-079 — Hero section recreation — gradient accent, CTA hierarchy, chat-mock depth stack

## Overview

First turn of the user's section-by-section landing recreation
("focus on each section each turn take ur time to recreat it in the best way
start with hero"). Audit-then-edit: the hero's copy, script, routing, loop
timings, RTL logic, and a11y contract were all already sound — the recreation
targets visual hierarchy and depth only. **No copy changed, no behavior
changed.**

## Changes

- **Headline accent** (`hero.tsx` + `globals.css`): flat `text-primary` on the
  key phrase → `.gradient-pan` — theme-adaptive teal gradient (color-mix with
  white: light 0.49L → ≈0.72L sheen peak, dark 0.72L → 0.85L) panning slowly
  via background-position. Paint-only, so Arabic glyph shaping is untouched;
  symmetric alternate pan makes direction identical in RTL/LTR; added to the
  named reduced-motion kill-switch list (global blanket already covers it).
- **Badge**: gains a Sparkles icon + `ring-1 ring-border/60`.
- **CTA hierarchy**: primary gains `shadow-lg shadow-primary/25` +
  `hover:-translate-y-0.5 hover:shadow-xl` lift (Button has `transition-all`);
  outline secondary becomes a translucent glass chip (`bg-card/60
  backdrop-blur-sm hover:bg-card`) with a leading MessageCircle icon
  (mirrors the demo-widget target it opens).
- **Chat mock depth** (`hero-chat.tsx`): ambient `bg-primary/10 blur-2xl`
  glow behind the wrapper + two offset card echoes (`translate-y-2/3.5`,
  `rotate-±1`, mirrored via `rtl:` variant, `bg-card/60` and `/85`) — painted
  before the card in DOM order so no z-index management is needed.
- **Micro**: status dot `animate-pulse` (existing kill-switch list);
  BorderBeam size 70 → 60 for finesse.

## Constraints honored

- No fabricated copy or stats; all dict keys unchanged.
- RTL: rotations mirror via `rtl:` variant; gradient pan direction-free;
  existing flip-rtl/logical classes untouched.
- Reduced motion: `.gradient-pan` in the named list + global blanket;
  FloatBadge/typing/loop reductions untouched.
- Decorative layers all `aria-hidden`; the mock keeps `role="img"` +
  localized label.

## Verification (all executed)

- typecheck exit 0 · lint 0 errors (5 pre-existing) · vitest 275/275 (29
  files; webhook-signature stderr lines are expected negative-path fixtures).
- Browser E2E screenshots: AR-RTL desktop (gradient + stack + iconed badge),
  EN light, EN **dark** (sheen readable on 0.185L background), 390px mobile
  dark (full conversation loop, stack edges peeking, beam on composer border).
- Unverified in-browser: `prefers-reduced-motion` emulation remains
  unavailable in the sandbox browser (code-verified only, as in ISSUE-078).
