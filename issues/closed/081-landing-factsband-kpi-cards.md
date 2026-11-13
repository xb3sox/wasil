---
name: "Landing recreation turn 2 — FactsBand as premium KPI-card band"
id: "ISSUE-081"
labels: ["epic:design-system", "agent-ready", "priority:medium"]
depends_on: ["ISSUE-080"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-081 — Landing recreation turn 2 — FactsBand as premium KPI-card band

## Overview

Section-by-section landing recreation (user: "focus on each section each turn
… start with hero"). Hero done in 079/080; this turn recreates the **FactsBand**
— the first section after the hero, currently the plainest surface on the page
(flat icon+text pairs separated by hairlines).

## Current state & gap

- `FactsBand` (sections.tsx): 2×2 / 4-col grid of `IconTile + value + label`
  rows on a `bg-card/50` band; `lg:border-s` hairline dividers between cells.
- Weaknesses:
  1. `truncate` on both value and label — Arabic labels can clip at narrow
     columns (content loss, not just styling).
  2. Flat pairs read as footer boilerplate, not proof — the page's strongest
     honest facts get the weakest presentation.
  3. Dividers + band surface don't match the page's established tile grammar.

## Target files

- Modify: `src/components/marketing/sections.tsx` (FactsBand only).
- Do not modify: dict (no copy change), other sections, `Reveal`/`IconTile`/
  `TILE_SURFACE` helpers (reused as-is).

## Change (honest KPI-card pattern, re-derived on our grammar)

- Each fact becomes a compact KPI card: `TILE_SURFACE` (card-hover, rounded-2xl,
  border, bg-card) + `flex items-center gap-3.5` + IconTile + value/label —
  same pattern the registry stats bands use (reui stats-1 "four-column KPI
  cards"), re-derived custom since premium registries are paywalled (ISSUE-080).
- Band surface `bg-card/50` → `bg-muted/40` so the cards float; hairline
  cell dividers removed (cards carry their own borders).
- `truncate` removed from value and label (wrap instead — fixes the Arabic
  clipping); value `text-xl sm:text-2xl font-bold text-primary`, label
  `text-xs sm:text-sm leading-snug text-muted-foreground`.
- Reveal stagger kept (0.06s); `h-full` so all four cards equalize.

## Constraints

- Zero copy changes (values stay textual — no count-up, no fabricated
  numerics; ISSUE-078 rejection stands).
- Zero new dependencies; reuse TILE_SURFACE / IconTile / Reveal.
- RTL: flex row is logical (icon at inline-start); no physical classes.
- card-hover on non-interactive tiles matches Solutions/Features grammar.

## Verification (all executed)

- `bun run typecheck` — exit 0 · `bun run lint` — 0 errors (5 pre-existing) ·
  `bun run test` — 275/275 (29 files), re-run after the mobile fix.
- agent-browser: EN light desktop (4 equal KPI cards), AR light + AR dark
  (RTL icon inline-start, labels fully visible), 390px mobile.
- **Caught + fixed during verification**: first version overflowed at 390px
  (scrollWidth 403 — "عربي/إنجليزي" cannot fit a horizontal icon+text row in
  a ~170px card). Fix: cards go vertical on phones (`flex-col items-start`,
  `sm:flex-row`) → re-checked NO-OVERFLOW + desktop restored.
