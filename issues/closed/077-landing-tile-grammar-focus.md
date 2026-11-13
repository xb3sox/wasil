---
name: "Landing engineering pass: tile-grammar dedupe + kit badge + focus management"
id: "ISSUE-077"
labels: ["epic:design-system", "agent-ready", "priority:high"]
depends_on: ["ISSUE-072"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-077 — Landing engineering pass: tile-grammar dedupe + kit badge + focus management

## Overview

Landing-first batch of the shadcn UI engineering transformation mission
(user directive: "start from landing page"), executed audit-then-edit per the
mission's discovery rules. **Reconstructed record**: the work landed and was
recorded in `docs/CHANGELOG.md` under ISSUE-077, but the issue file was never
created in that round — this file restores the CHANGELOG↔issue↔index
consistency (no code changes were re-applied; the code described below is the
code already on main).

## Changes

- **Tile surface dedupe**: `card-hover h-full rounded-2xl border bg-card` was
  duplicated verbatim across 9 call sites (trust figures, bento features,
  how-it-works, solutions, capabilities ×2, pricing) → single `TILE_SURFACE`
  const; callers keep their own flex-col / padding / gradient. Honors
  ISSUE-075's documented decision to keep `article`/`figure` semantics (not
  the `Card` primitive, whose `rounded-xl py-6 shadow-sm gap-6` defaults would
  need more override classes than the raw element saves).
- **Pricing "popular" badge**: hand-rolled `span` with primary tokens → kit
  `Badge` (default variant + `rounded-full`) — pixel-identical.
- **Focus management (a11y)**: anchor navigation (header buttons, mobile Sheet
  links, footer links) called only `scrollIntoView` — keyboard/SR focus stayed
  on the trigger after the prevented-default scroll. `scrollToSection` now
  moves focus to the target (`focus({preventScroll:true})`) and the six
  section targets gained `tabIndex={-1}` + `focus-visible:outline-none`
  (same pattern as the `#main` skip-link target).

## Verification (as recorded in the round)

- lint 0 errors (5 pre-existing) · typecheck 0 · vitest 275/275 ·
  coordinated `bun run build` exit 0 (2 pre-existing cosmetic Turbopack
  Edge-Runtime warnings from `src/instrumentation.ts` process handlers —
  runtime guard already correct, documented not-fixed) → watchdog artifact
  swap → production artifact browser E2E: AR-RTL render, nav-to-pricing focus
  lands on `#pricing` (`activeElement.id` verified), badge visual parity,
  zero console errors.

## Not done / next (dispositioned in the round)

- Comparison grid keeps its stacked-card mobile pattern (real `Table` would
  regress the responsive design).
- instrumentation Edge warnings left as warnings (silencing risks the Node
  side).
