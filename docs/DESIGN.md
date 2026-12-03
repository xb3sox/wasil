# Wasil — Design system (v2)

The design tokens and component defaults every Wasil screen builds on.
Direction: calm, precise, warm. Warm paper and charcoal-navy ink with one indigo
ink accent (brand B, owner decision 2026-12-01, #60), designed Arabic-first and right-to-left first. Brand voice and
naming live in [BRAND.md](./BRAND.md). The reasoning behind the direction is in
[audit/03-ux-design.md](./audit/03-ux-design.md) section 4.

## Where the tokens live

| What                                                        | File                                                                                    |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Colour tokens (light and dark), the source of truth         | `packages/ui/shared/src/styles/themes/colors/wasil.ts`                                  |
| Generated CSS variables (do not edit by hand)               | `packages/ui/shared/src/styles/themes/variables.css`                                    |
| Tailwind mapping, radius, shadow, motion, micro type        | `packages/ui/shared/src/styles/globals.css`                                             |
| Base layer: focus outline colour, line-height, Arabic rules | `packages/ui/web/src/styles/globals.css`                                                |
| Fonts (next/font) and the per-locale font stack             | `apps/web/src/modules/common/layout/base.tsx`, `apps/web/src/assets/styles/globals.css` |

After editing `wasil.ts`, regenerate the CSS:

```sh
cd packages/ui/shared && pnpm exec tsx ./src/styles/themes/build.ts
```

There is one theme, `wasil` (`ThemeColor.WASIL`, also the default of
`NEXT_PUBLIC_THEME_COLOR` and `EMAIL_THEME`). The TurboStarter colour presets
are gone. Users still choose light, dark or system.

## Colour tokens (OKLCH `L C H`)

| Token                                    | Light                          | Dark                          | Use                                 |
| ---------------------------------------- | ------------------------------ | ----------------------------- | ----------------------------------- |
| `background` (paper)                     | 0.984 0.004 95                 | 0.185 0.016 250               | Page canvas                         |
| `foreground` (ink)                       | 0.235 0.022 252                | 0.94 0.006 100                | Body text                           |
| `card` / `popover`                       | 1 0 0                          | 0.225 0.018 250               | Raised surfaces                     |
| `card-foreground` / `popover-foreground` | 0.235 0.022 252                | 0.94 0.006 100                |                                     |
| `primary` (indigo ink)                   | 0.45 0.12 268                  | 0.74 0.11 268                 | Primary actions, links, active nav  |
| `primary-foreground`                     | 0.985 0.005 95                 | 0.18 0.03 268                 | Text on primary                     |
| `secondary`                              | 0.955 0.008 100                | 0.27 0.02 250                 | Secondary buttons                   |
| `secondary-foreground`                   | 0.3 0.02 252                   | 0.94 0.006 100                |                                     |
| `muted`                                  | 0.962 0.006 100                | 0.26 0.018 250                | Quiet fills                         |
| `muted-foreground`                       | 0.51 0.02 250                  | 0.68 0.015 250                | Secondary text, captions            |
| `accent`                                 | 0.95 0.02 268                  | 0.3 0.05 268                  | Hover and selected rows             |
| `accent-foreground`                      | 0.38 0.1 268                   | 0.88 0.05 268                 |                                     |
| `success` / `-foreground`                | 0.52 0.12 155 / 0.99 0 0       | 0.7 0.13 158 / 0.18 0.03 220  | Resolved, connected                 |
| `warning` / `-foreground`                | 0.52 0.12 65 / 0.99 0 0        | 0.75 0.13 75 / 0.2 0.04 70    | Handoff, window closing             |
| `destructive` / `-foreground`            | 0.55 0.19 27 / 0.99 0 0        | 0.68 0.16 25 / 0.18 0.03 220  | Errors, delete                      |
| `info` / `-foreground`                   | 0.52 0.12 240 / 0.99 0 0       | 0.74 0.11 235 / 0.18 0.03 220 | Citations, notices (sky)            |
| `ai` / `-foreground`                     | 0.96 0.018 268 / 0.36 0.1 268  | 0.26 0.04 268 / 0.88 0.05 268 | Indigo tint for AI-authored bubbles |
| `border` / `input`                       | 0.9 0.008 100                  | 0.31 0.018 250                | Hairlines, field borders            |
| `ring`                                   | 0.45 0.12 268 (solid)          | 0.74 0.11 268 (solid)         | Focus outline                       |
| `chart-1`                                | 0.5 0.12 268                   | 0.74 0.11 268                 | Default single-hue series           |
| `chart-2`                                | 0.62 0.12 165                  | 0.7 0.12 165                  |                                     |
| `chart-3`                                | 0.66 0.13 85                   | 0.78 0.13 85                  |                                     |
| `chart-4`                                | 0.6 0.15 30                    | 0.68 0.15 30                  |                                     |
| `chart-5`                                | 0.45 0.06 250                  | 0.65 0.07 250                 |                                     |
| `sidebar`                                | 0.975 0.006 100                | 0.16 0.014 250                |                                     |
| `sidebar-foreground`                     | 0.28 0.02 252                  | 0.9 0.006 100                 |                                     |
| `sidebar-primary` / `-foreground`        | 0.45 0.12 268 / 0.985 0.005 95 | 0.74 0.11 268 / 0.16 0.03 268 |                                     |
| `sidebar-accent` / `-foreground`         | 0.94 0.022 268 / 0.38 0.1 268  | 0.28 0.04 268 / 0.9 0.04 268  |                                     |
| `sidebar-border`                         | 0.905 0.008 100                | 0.28 0.016 250                |                                     |
| `sidebar-ring`                           | 0.45 0.12 268                  | 0.74 0.11 268                 |                                     |

Neutrals and status colours are ported from the wasil v1 app
(`src/app/globals.css`). The accent family (`primary`, `accent`, `ai`,
`ring`, `chart-1`, the sidebar accents) is brand B's indigo ink, hue 268,
which replaced v1's teal. Other changes from v1:

- **New:** `info`, `ai` and their foregrounds.
- **`ring` and `sidebar-ring` are solid.** v1 used 70 % (light) and 60 %
  (dark) alpha. v2 uses a solid 2 px outline (UX-16).
- **Dark `destructive-foreground` is ink, not white.** White on the dark
  destructive (0.68 0.16 25) measures 3.01:1, below AA. It is now
  0.18 0.03 220 (6.00:1).
- The night band and the landing stages are not generated colours; they live
  in `themes/brand.css` (see [Brand surfaces](#brand-surfaces)).

### Contrast (WCAG 2.x, computed)

Computed with the WCAG relative-luminance formula after converting each OKLCH
token to 8-bit sRGB (gamut-clipped, as the browser renders it). The same
script reproduces the old TurboStarter orange button at 3.51:1, the number
the audit found (UX-03). Text needs 4.5:1. Non-text (focus ring, chart marks)
needs 3:1.

Light:

| Pair                                                 | Hex               | Ratio                              |
| ---------------------------------------------------- | ----------------- | ---------------------------------- |
| **primary-foreground on primary**                    | #fbfaf6 / #395097 | **7.26:1**                         |
| **muted-foreground on background**                   | #5e6771 / #fafaf7 | **5.50:1**                         |
| muted-foreground on card                             | #5e6771 / #ffffff | 5.75:1                             |
| muted-foreground on muted                            | #5e6771 / #f3f3ee | 5.16:1                             |
| foreground on background                             | #171f28 / #fafaf7 | 15.90:1                            |
| card-foreground on card                              | #171f28 / #ffffff | 16.63:1                            |
| secondary-foreground on secondary                    | #272f38 / #f1f0ea | 11.87:1                            |
| accent-foreground on accent                          | #2c3e77 / #e9eefc | 8.78:1                             |
| muted-foreground on accent (selected rows)           | #5e6771 / #e9eefc | 4.95:1                             |
| ai-foreground on ai                                  | #273871 / #ecf2fe | 9.89:1                             |
| success-foreground on success                        | #fcfcfc / #187c49 | 5.09:1                             |
| warning-foreground on warning                        | #fcfcfc / #975800 | 5.51:1                             |
| destructive-foreground on destructive                | #fcfcfc / #c9302d | 5.19:1                             |
| info-foreground on info                              | #fcfcfc / #0070a6 | 5.29:1                             |
| primary on background (links)                        | #395097 / #fafaf7 | 7.25:1                             |
| success / warning / destructive / info on background |                   | 5.00 / 5.41 / 5.09 / 5.19:1        |
| sidebar-foreground on sidebar                        | #222a33 / #f8f7f2 | 13.53:1                            |
| sidebar-primary-foreground on sidebar-primary        | #fbfaf6 / #395097 | 7.26:1                             |
| sidebar-accent-foreground on sidebar-accent          | #2c3e77 / #e5ebfb | 8.54:1                             |
| ring on background / card (non-text)                 | #395097           | 7.25 / 7.59:1                      |
| chart-1..5 on card (non-text)                        |                   | 6.14 / 3.45 / 3.14 / 4.23 / 7.39:1 |

Dark:

| Pair                                                 | Hex               | Ratio                              |
| ---------------------------------------------------- | ----------------- | ---------------------------------- |
| **primary-foreground on primary**                    | #0c111f / #8da8f1 | **8.07:1**                         |
| **muted-foreground on background**                   | #9299a1 / #0d131a | **6.48:1**                         |
| muted-foreground on card                             | #9299a1 / #151c24 | 5.96:1                             |
| muted-foreground on muted                            | #9299a1 / #1d252d | 5.38:1                             |
| foreground on background                             | #ecebe7 / #0d131a | 15.65:1                            |
| card-foreground on card                              | #ecebe7 / #151c24 | 14.39:1                            |
| secondary-foreground on secondary                    | #ecebe7 / #1f2730 | 12.65:1                            |
| accent-foreground on accent                          | #c9d7fa / #232d47 | 9.48:1                             |
| muted-foreground on accent (selected rows)           | #9299a1 / #232d47 | 4.74:1                             |
| ai-foreground on ai                                  | #c9d7fa / #1c2338 | 10.83:1                            |
| success-foreground on success                        | #01151b / #4ab67f | 7.37:1                             |
| warning-foreground on warning                        | #211201 / #dea143 | 8.06:1                             |
| destructive-foreground on destructive                | #01151b / #ea6a64 | 6.00:1                             |
| info-foreground on info                              | #01151b / #5eb6e6 | 8.28:1                             |
| primary on background (links)                        | #8da8f1 / #0d131a | 8.00:1                             |
| success / warning / destructive / info on background |                   | 7.37 / 8.25 / 5.99 / 8.27:1        |
| sidebar-foreground on sidebar                        | #dfdeda / #090e13 | 14.39:1                            |
| sidebar-primary-foreground on sidebar-primary        | #080d1a / #8da8f1 | 8.32:1                             |
| sidebar-accent-foreground on sidebar-accent          | #d3defa / #20283d | 10.89:1                            |
| ring on background / card (non-text)                 | #8da8f1           | 8.00 / 7.36:1                      |
| chart-1..5 on card (non-text)                        |                   | 7.36 / 6.81 / 8.48 / 5.60 / 5.34:1 |

Every listed pair passes. Translucent tints (`bg-primary/10` and the like)
are not in this table; check them with axe when a screen uses them.

Solid buttons keep these ratios on hover. The primary and destructive
buttons use their `-foreground` token and darken (light) or lighten (dark)
on hover by mixing 15 % of `foreground` into the fill, which only raises the
contrast with the label. A translucent hover (`bg-primary/80`) would drop the
light primary button to about 3.9:1, so do not use one on filled buttons.

## Typography

| Role                           | Family               | Weights                                         | Loaded as                         |
| ------------------------------ | -------------------- | ----------------------------------------------- | --------------------------------- |
| Arabic and UI                  | IBM Plex Sans Arabic | 400, 500, 600, 700 (`arabic` + `latin` subsets) | `--font-arabic`                   |
| Latin                          | Inter (variable)     | variable                                        | `--font-inter`                    |
| Mono (IDs, code, token counts) | IBM Plex Mono        | 400, 500                                        | `--font-mono` (not preloaded)     |
| Display (h1, h2, landing)      | Readex Pro           | variable (`arabic` + `latin` subsets)           | `--font-display` → `font-heading` |

Plex, Inter and Plex Mono load through `next/font/google` with `display: swap`.
Readex Pro (SIL OFL 1.1) loads with `display: optional` and no preload
(a hero-only preload would download a second font file; not taken until
measured). A late swap re-wraps the large hero heading (CLS 0.18 on a throttled phone), so on a slow first visit
headings stay in Plex/Inter for that view.
`--heading-face` names the real face first so the next/font Arial fallback
doesn't draw Arabic headings while the font loads.
Geist, Geist Mono and Source Serif 4 are removed, and so is the serif option
in the theme customizer.

`--font-sans` is a stack, not one face. Arabic pages lead with Plex Sans
Arabic, then Inter. Other locales lead with Inter and keep Plex next in the
stack for any Arabic text.

Rules:

- Body line-height 1.6 (Latin), 1.75 for Arabic (`body:lang(ar)`).
- Never letter-space Arabic. Right-to-left content (`[dir="rtl"]`) resets `letter-spacing` to 0, and it
  overrides `tracking-*` utilities on right-to-left content. LTR islands
  (`dir="ltr"`, such as phone and OTP fields) keep their tracking.
- Scale (rem, 1.2 ratio): 0.75 / 0.875 / 1 (body) / 1.125 / 1.25 / 1.5 /
  1.875 / 2.25 / 3. Marketing H1 clamps between 3.5 and 4.5.
- Display headings: weight 600, tracking -0.03em at most on Latin, none on
  Arabic; Arabic display line-height 1.3 to 1.35.
- Two-tone headline: the lead clause in ink and the continuation in
  `--brand-highlight` (indigo; saffron inside the night band). The split is
  at the first comma or full stop of the real sentence.
- No eyebrow or kicker label above a heading; the heading carries itself.
- Micro type: `text-2xs` (0.6875 rem) and `text-3xs` (0.625 rem) for
  metadata and badges. Never `text-[10px]` or `text-[11px]`.
- Tabular numbers (`tabular-nums`) for metrics.

## Shape, elevation, motion

- **Radius:** base `--radius: 0.5rem` (8 px). `rounded-sm` 4 px, `md` 6 px,
  `lg` 8 px, `xl` 12 px, `2xl` 16 px. Pills only for chips and badges.
- **Elevation:** flat and border-led. `shadow-sm` is a 1 px ink hairline
  under raised cards; `shadow-lg` is one soft drop plus a hairline ring for
  popovers, the widget and stage cards. Never coloured glows. Tokens:
  `--elevation-sm`, `--elevation-lg` in `themes/brand.css`.
- **Motion:** `--duration-micro` 120 ms (hover, press), `--duration-enter`
  200 ms (popover, dialog), `--duration-sheet` 280 ms (sheets, drawers). One
  easing, `ease-wasil` = `cubic-bezier(0.2, 0.8, 0.2, 1)`. Use them as
  `duration-(--duration-enter) ease-wasil`. Animate opacity and transform
  only, never delay LCP content, at most one ambient loop per screen.
  `prefers-reduced-motion` is honoured globally.
- **Landing motion:** the same curve and one rise distance, `--rise`
  (0.75 rem), for every entrance: headline words, chat pop-ins, section
  reveals and bento mini UIs. Reveals come from the inline start (`--dir`
  flips them in RTL: from the right). Arabic animates per word, never per
  letter. Everything is server-rendered in its final state and plays once;
  under reduced motion, or without `animation-timeline` support, the final
  state shows with no motion. Nothing loops longer than 5 s.

## Brand surfaces

Defined in `packages/ui/shared/src/styles/themes/brand.css`.

- **Night band** (`.night dark`): a constant ink-navy band in both themes,
  for the handoff and security beats. Text 16.57:1, muted 7.75:1, saffron
  highlight 10.80:1, primary on its cards 7.52:1.
- **Stages** (`.stage`, `.stage stage-saffron`): saturated panels behind
  product scenes only; page chrome stays neutral. A fine 8-fold lattice (a
  hairline grid plus a 45° grid, meeting as eight-point stars) and a dot
  grain, all CSS gradients, faded towards the centre with a mask; hidden in
  forced-colours mode. Product cards on a stage keep `bg-card`.

| Stage           | Light         | Dark          | Caption ink on stage      |
| --------------- | ------------- | ------------- | ------------------------- |
| `stage-indigo`  | 0.42 0.14 268 | 0.36 0.12 268 | paper, 8.41 / 10.67:1     |
| `stage-saffron` | 0.84 0.13 80  | 0.74 0.12 78  | brown ink, 10.09 / 7.80:1 |

axe reports text over the lattice as "incomplete", not as a pass, so these
pairs are computed by hand. Worst case, with text directly on a lattice line
(13 % white on indigo, 12 % ink on saffron), light / dark: indigo 5.97 /
7.48:1, saffron 7.90 / 6.13:1.

## Focus

Button, input, select, tabs and switch show a solid 2 px outline in `--ring`
with a 2 px offset on `:focus-visible`
(`focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`).
No translucent focus rings. The ring measures at least 7.2:1 against the
page in both themes. Inputs and selects also turn their border to `--ring`.

## Direction

`<html>` gets `lang` and `dir` from the locale (`rtl` for Arabic), and
Base UI's `DirectionProvider` wraps the app providers. Use logical utilities
only (`ms-*`, `pe-*`, `text-start`, `border-s`); `pnpm lint:rtl` guards this.
Mirror directional icons (arrows, chevrons, send, reply) in RTL; never mirror
check, play, clock or brand marks.

## Component states

Every interactive component handles: default, hover, focus, active,
disabled, loading or skeleton, empty (with a next step), success, error,
validation error (inline), permission denied, session expired, offline,
retry, partial failure.

## App system (#287)

The rules every dashboard page builds on. Proof page: the Agents list.

### Shell

- The sidebar always keeps the main nav — it never swaps to a sub-menu.
  Entries with children (Customers → Leads, Appointments) collapse in place
  (shadcn `sidebar-07`); the row navigates and opens the group, the chevron
  only toggles. Settings keeps its sub-nav inside the page, under the title.
- `collapsible="icon"` collapses the sidebar to icons; `variant="inset"`
  keeps the page surface. The sticky header (shadcn `sidebar-16`) carries
  the trigger, workspace switcher, breadcrumb, search, notifications and the
  user menu.
- Mobile: the header shows the **full** workspace name (no truncation); the
  breadcrumb hides (each page has its own `h1`).

### PageHeader

Every dashboard page leads with `PageHeader`
(`apps/web/src/modules/common/layout/dashboard/page-header.tsx`): `h1` title,
optional description, optional status badge, the primary action on the
inline-end, and tabs **below** the title — never above it.

### Surfaces

Two card weights, no more:

| Weight | Use                               | Recipe                                                     |
| ------ | --------------------------------- | ---------------------------------------------------------- |
| Raised | Cards on the page canvas          | `bg-card` + hairline border (+ `shadow-sm` when it floats) |
| Flat   | Zones inside a card, quiet blocks | `bg-muted/50`, no border, `rounded-md`                     |

Density: one primary column of cards, grid caps at 2 columns; never a
full-width card with an empty half.

### Actions

One rule: **primary = filled, secondary = outline, tertiary = ghost.** A
page has at most one filled action (its primary), inline-end in the
PageHeader. A text link is never a primary action.

### Patterns

- **Empty** (`AgentEmptyState` shape, per #128): one sentence + one action,
  centered, dashed border card. Includes the filtered-empty case (a clear
  action, not a dead end).
- **Status badge**: one tinted style per state (`success` live, `secondary`
  otherwise); a dot plus the label.
- **Filter bar**: a scrollable chip row (`FilterChip`, pill, one selected
  tint) plus a localized date picker (`FilterDate`: Popover + Calendar,
  `Intl` label). Native `mm/dd/yyyy` date inputs are banned.

### Proof page: Agents list

PageHeader + filter bar (status chips + last-activity date) + raised agent
cards with a flat per-agent stats strip (conversations, answer rate, last
activity — tabular numbers, live channels only) and the action rule applied
(New agent filled, Knowledge outline, Playground ghost).
