---
name: "User-reported: remove BorderBeam moving-line artifact from all surfaces"
id: "ISSUE-082"
labels: ["epic:design-system", "agent-ready", "priority:high"]
depends_on: ["ISSUE-078"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-082 — User-reported: remove BorderBeam moving-line artifact from all surfaces

## Overview

User report (with a mobile dark-mode screenshot): "fix remaining bugs and
issues and the moving weird line around the box from everywhere". The
screenshot shows a ~60px teal gradient square clipped at the bottom-left of
the hero chat card, right above the composer. "From everywhere" = the beam
runs on two surfaces (hero chat mock, ISSUE-078/079; pricing popular card,
ISSUE-078).

## Root cause

The vendored @magicui `border-beam` relies on fragile CSS to clip its 60px
traveling gradient square down to a 1px border ring:

```
[mask:linear-gradient(transparent,transparent),linear-gradient(#000,#000)]
[mask-composite:intersect] [mask-clip:padding-box,border-box]
```

Three arbitrary-property utilities must all apply, and the `mask` shorthand
resets `mask-composite`/`mask-clip` — the layers' validity depends on
generated-CSS source order, not just presence. When the composite loses,
the mask degrades to "no clip" and the raw 60px beam square travels visibly
around the card border (exactly what the screenshot and our dark-mode
re-capture show). Browser-dependent fragility of decorative animation is
itself grounds for removal — the mask trick is the kind of effect that can
silently break per engine.

## Decision (remove, don't repair)

User explicitly asked for the moving line to be gone "from everywhere".
Design call per the committed craft floor ("one authored moment, not
scattered effects"): the hero already owns its moment (spotlight + chat
script); the popular plan already carries `ring-2 ring-primary shadow-xl` +
"الأكثر اختيارًا" badge — the beam was redundant emphasis with a broken
render path. Repairing the mask would keep a third moving effect for
motion's sake; removing it costs nothing measurable and deletes the only
component with a known cross-engine fragility.

## Change

- `src/components/marketing/hero-chat.tsx`: remove `BorderBeam` import +
  usage (chat card).
- `src/components/marketing/sections.tsx`: remove `BorderBeam` import +
  usage (pricing popular card).
- Delete `src/components/ui/border-beam.tsx` (vendored component — sole
  consumers were the two surfaces above; no test/doc references).
- Emphasis preserved: popular plan keeps ring/badge/shadow; chat card keeps
  its shadow-2xl + float badges. No copy, behavior, or dependency changes.

## Constraints

- Zero new dependencies; net −1 vendored file, −2 imports.
- Reduced-motion story improves: one less animation to gate.
- RTL/dark: beam was direction-free, so no RTL regression surface; dark
  mode is where the artifact was most visible — re-verified there.

## Verification (all executed)

- `bunx tsc --noEmit` — exit 0 · `bun run lint` — 0 errors (5 pre-existing,
  unchanged set) · `bun run test` — 275/275 (29 files).
- `rg "border-beam|BorderBeam" src/` — no matches (imports clean).
- agent-browser, artifact surfaces re-captured in AR **dark** (worst case):
  hero chat card clean (blob gone), pricing النمو card clean (no square
  over the feature list). EN light desktop + 390px mobile: no overflow
  (scrollWidth 390 = viewport), FAQ single-open interaction verified,
  full-page AR/EN × light/dark sweep clean.
- Impeccable mechanical detector (`detect --json`) on all touched files:
  `[]` (zero findings).
