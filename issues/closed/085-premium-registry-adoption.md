---
name: "Adopt a component from the popular free premium registries (user directive)"
id: "ISSUE-085"
labels: ["epic:design-system", "agent-ready", "production-grade", "priority:medium"]
depends_on: ["ISSUE-083"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-085 — Adopt a component from the popular free premium registries

## Overview

User directive: "use popular free premium registires" — i.e. exercise the
D24 priority ladder's registry tier for real: source UI from the popular
free registries (Magic UI, Aceternity UI, Origin UI, Kibo UI, Cult UI,
Motion Primitives …) instead of hand-rolling, with the AGENTS.md
inspect-before-installing protocol as the gate.

## Search (audit + web research)

- Explore-agent inventory of the landing (hero, FactsBand, TrustStrip,
  Features, HowItWorks, Solutions, Comparison, Capabilities, Pricing, FAQ,
  FinalCta) surfaced three actionable candidates:
  1. **FinalCta CTA geometric inconsistency** — plain `rounded-md` Button vs
     the hero's pill; the audit's top registry-adoption candidate.
  2. Features section has no authored motion moment (deliberate — see motion
     law; left as-is, zero is legal).
  3. TrustStrip avatar-stack (Magic UI `AvatarStack`).
- Web search confirmed the current popular free premium set (Magic UI,
  Aceternity, Origin UI, Kibo UI, Cult UI, Motion Primitives, SmoothUI) and
  that Magic UI installs through the stock shadcn registry
  (`@magicui/shimmer-button`).

## Adoption decision

**Adopted: Magic UI `ShimmerButton` (MIT) → FinalCta primary CTA.** Fixes
the geometry inconsistency AND gives the conversion-critical CTA the
premium treatment, exactly the audit's recommendation.

Inspection of the registry JSON (inspect-before-installing gate) found the
upstream source ships hardcoded colors (`#ffffff`, `rgba(0,0,0,1)`,
white-alpha hex inset shadows), non-stock keyframes (Magic UI's own
Tailwind plugin — `animate-shimmer-slide` / `animate-spin-around` don't
exist in stock Tailwind), a corrupted class fragment (`ask:none]`), and no
reduced-motion handling. Vendored + adapted, not installed verbatim:

- **Tokens**: background `var(--primary)`; shimmer color
  `color-mix(in oklab, var(--primary-foreground) 20%, white)` (light glint
  in both themes — same derivation pattern as the existing gradient-pan
  sheen; pure `primary-foreground` was near-black in light mode and
  invisible); text/border `primary-foreground`-based; inset glows via
  `color-mix` CSS vars replacing the white-alpha hex.
- **Motion law compliance (ISSUE-082)**: upstream loops the sweep
  continuously; here it is **hover-gated** (`group-hover:animate-*`) so it
  reads as interaction feedback — `aurora-drift` stays the FinalCta's
  single authored moment. Unhovered / reduced-motion = static primary pill.
- **Tailwind 4 mechanics**: the keyframes are registered via the
  `--animate-*` @theme namespace (with top-level `@keyframes`), because
  variant forms (`group-hover:animate-*`) compile only from theme tokens —
  plain `@utility`/`@layer utilities` classes don't take variants in TW4.
  Two reduced-motion belts: attribute-substring guard block + the global
  blanket.
- **Repairs/parity**: removed upstream corruption; `[container-type:size]`
  replaces `@container-[size]` (cqw/cqh units need it); kit grammar (data
  -slot, function component, focus-visible ring, disabled states, svg
  auto-sizing, aria-hidden decorative layers, font-medium).
- Call site passes `shimmerSize="0.25em"` (~4px ring — the upstream default
  proved invisible on the teal fill; verified per theme).

**Rejected, with reasons (reported, not bypassed — per AGENTS.md):**

- `NumberTicker` / `AnimatedNumber` (Magic UI / Motion-Primitives family):
  values stay textual per the ISSUE-078/081 honesty policy; FactsBand
  values are non-numeric strings anyway.
- `AvatarStack` (Magic UI): no fabricated people/photos under WASIL 2.0;
  hover-expand motion would stack onto a surface that already owns the
  marquee moment.
- Logo cloud / client marquee: no real client logos exist — fabrication risk.
- `BorderBeam` family (Cult/Magic UI variants): banned by ISSUE-082.
- Tremor charts: recharts dependency for one effect (one-effect-fits-nothing
  rejection rule); the Features chart keeps its sample-data honesty note.
- Aceternity `Spotlight`: hero spotlight already tokenized/RTL-safe — low ROI.
- Origin UI / Kibo UI / diceUI: form, board, and command-menu components —
  no landing surface fits.

## Change

- `src/components/ui/shimmer-button.tsx` — new vendored component
  (provenance header, adaptations documented inline).
- `src/app/globals.css` — `--animate-shimmer-slide` / `--animate-spin-around`
  @theme tokens + top-level keyframes + reduced-motion guard (documented
  block, marquee/aurora precedent).
- `src/components/marketing/sections.tsx` — FinalCta `Button` →
  `ShimmerButton` (pill geometry now matches the hero CTA).
- `registry/build.ts` — catalog entry + `bun run registry:build` →
  `registry/dist/wasil-shimmer-button.json` (D25 internal registry, 3 items).

## Constraints

- Zero new dependencies (upstream is pure CSS/JSX; keyframes re-declared).
- i18n/RTL: no copy in the component; arrow keeps the `flip-rtl` contract;
  effect is direction-neutral.
- Honesty constraints untouched (no numbers, no people, no clients added).

## Verification (all executed)

- `bun run typecheck` — exit 0 · `bun run lint` — 0 errors (7 pre-existing
  warnings, unchanged set; none in touched files) · `bun run test` —
  275/275 (29 files).
- agent-browser per theme/locale: FinalCta captured in AR light, AR dark,
  EN light, EN dark — pill renders with correct RTL arrow flip (AR) and
  LTR arrow (EN); inset sheen visible; no artifact, no escaping square
  (unlike the ISSUE-082 BorderBeam failure mode — clipping is
  overflow-hidden + z-layering, not mask-composite).
- Sweep machinery proven end-to-end: zoomed clone shows the white glint
  traveling the perimeter in both themes (sandbox browser emulates
  `hover: none`, so the hover gate was verified structurally — variant rule
  `@media (hover: hover) { .group-hover\:animate-shimmer-slide:is(:where
  (.group):hover *) … }` present in compiled CSS + `:hover` matching
  verified via `el.matches(':hover')`).
- Reduced motion: guard rule + global blanket both present in served CSS.
- Mobile 390px: no horizontal overflow (scrollWidth = clientWidth); CTA
  194×48, radius 100px.
- Interaction: click → auth flow (navigates to `/login`, same contract as
  the previous Button); focus ring renders.
- Impeccable detector on touched files: zero findings on new code (2
  pre-existing advisories in globals.css are previously-reviewed
  decisions: hero gradient-pan sheen, grid-pattern).
