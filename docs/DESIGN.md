# Wasil — Design system (v2)

The design tokens and component defaults every Wasil screen builds on.
Direction: calm, precise, warm. Warm paper and charcoal-navy ink with one deep
teal accent, designed Arabic-first and right-to-left first. Brand voice and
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

| Token                                    | Light                           | Dark                          | Use                                         |
| ---------------------------------------- | ------------------------------- | ----------------------------- | ------------------------------------------- |
| `background` (paper)                     | 0.984 0.004 95                  | 0.185 0.016 250               | Page canvas                                 |
| `foreground` (ink)                       | 0.235 0.022 252                 | 0.94 0.006 100                | Body text                                   |
| `card` / `popover`                       | 1 0 0                           | 0.225 0.018 250               | Raised surfaces                             |
| `card-foreground` / `popover-foreground` | 0.235 0.022 252                 | 0.94 0.006 100                |                                             |
| `primary` (teal)                         | 0.49 0.082 195                  | 0.72 0.1 185                  | Primary actions, links, active nav          |
| `primary-foreground`                     | 0.985 0.005 95                  | 0.18 0.03 220                 | Text on primary                             |
| `secondary`                              | 0.955 0.008 100                 | 0.27 0.02 250                 | Secondary buttons                           |
| `secondary-foreground`                   | 0.3 0.02 252                    | 0.94 0.006 100                |                                             |
| `muted`                                  | 0.962 0.006 100                 | 0.26 0.018 250                | Quiet fills                                 |
| `muted-foreground`                       | 0.51 0.02 250                   | 0.68 0.015 250                | Secondary text, captions                    |
| `accent`                                 | 0.945 0.024 178                 | 0.3 0.035 195                 | Hover and selected rows                     |
| `accent-foreground`                      | 0.35 0.06 195                   | 0.88 0.05 185                 |                                             |
| `success` / `-foreground`                | 0.52 0.12 155 / 0.99 0 0        | 0.7 0.13 158 / 0.18 0.03 220  | Resolved, connected                         |
| `warning` / `-foreground`                | 0.52 0.12 65 / 0.99 0 0         | 0.75 0.13 75 / 0.2 0.04 70    | Handoff, window closing                     |
| `destructive` / `-foreground`            | 0.55 0.19 27 / 0.99 0 0         | 0.68 0.16 25 / 0.18 0.03 220  | Errors, delete                              |
| `info` / `-foreground`                   | 0.52 0.12 240 / 0.99 0 0        | 0.74 0.11 235 / 0.18 0.03 220 | Citations, notices (sky)                    |
| `ai` / `-foreground`                     | 0.965 0.018 185 / 0.35 0.06 195 | 0.25 0.03 195 / 0.88 0.05 185 | Subtle teal surface for AI-authored bubbles |
| `border` / `input`                       | 0.9 0.008 100                   | 0.31 0.018 250                | Hairlines, field borders                    |
| `ring`                                   | 0.49 0.082 195 (solid)          | 0.72 0.1 185 (solid)          | Focus outline                               |
| `chart-1`                                | 0.515 0.079 195                 | 0.72 0.1 185                  | Default single-hue series                   |
| `chart-2`                                | 0.62 0.12 165                   | 0.7 0.12 165                  |                                             |
| `chart-3`                                | 0.66 0.13 85                    | 0.78 0.13 85                  |                                             |
| `chart-4`                                | 0.6 0.15 30                     | 0.68 0.15 30                  |                                             |
| `chart-5`                                | 0.45 0.06 250                   | 0.65 0.07 250                 |                                             |
| `sidebar`                                | 0.975 0.006 100                 | 0.16 0.014 250                |                                             |
| `sidebar-foreground`                     | 0.28 0.02 252                   | 0.9 0.006 100                 |                                             |
| `sidebar-primary` / `-foreground`        | 0.49 0.082 195 / 0.985 0.005 95 | 0.72 0.1 185 / 0.16 0.03 220  |                                             |
| `sidebar-accent` / `-foreground`         | 0.94 0.02 178 / 0.35 0.06 195   | 0.27 0.025 195 / 0.9 0.04 185 |                                             |
| `sidebar-border`                         | 0.905 0.008 100                 | 0.28 0.016 250                |                                             |
| `sidebar-ring`                           | 0.49 0.082 195                  | 0.72 0.1 185                  |                                             |

All values are ported from the wasil v1 app (`src/app/globals.css`), with
these changes:

- **New:** `info`, `ai` and their foregrounds.
- **`ring` and `sidebar-ring` are solid.** v1 used 70 % (light) and 60 %
  (dark) alpha. v2 uses a solid 2 px outline (UX-16).
- **Dark `destructive-foreground` is ink, not white.** White on the dark
  destructive (0.68 0.16 25) measures 3.01:1, below AA. It is now
  0.18 0.03 220 (6.00:1).
- The v1 constant "night" surface (`--night-*`) is not ported.

### Contrast (WCAG 2.x, computed)

Computed with the WCAG relative-luminance formula after converting each OKLCH
token to 8-bit sRGB (gamut-clipped, as the browser renders it). The same
script reproduces the old TurboStarter orange button at 3.51:1, the number
the audit found (UX-03). Text needs 4.5:1. Non-text (focus ring, chart marks)
needs 3:1.

Light:

| Pair                                                 | Hex               | Ratio                              |
| ---------------------------------------------------- | ----------------- | ---------------------------------- |
| **primary-foreground on primary**                    | #fbfaf6 / #076f6f | **5.72:1**                         |
| **muted-foreground on background**                   | #5e6771 / #fafaf7 | **5.50:1**                         |
| muted-foreground on card                             | #5e6771 / #ffffff | 5.75:1                             |
| muted-foreground on muted                            | #5e6771 / #f3f3ee | 5.16:1                             |
| foreground on background                             | #171f28 / #fafaf7 | 15.90:1                            |
| card-foreground on card                              | #171f28 / #ffffff | 16.63:1                            |
| secondary-foreground on secondary                    | #272f38 / #f1f0ea | 11.87:1                            |
| accent-foreground on accent                          | #004444 / #ddf2ed | 9.42:1                             |
| ai-foreground on ai                                  | #004444 / #e7f8f5 | 10.02:1                            |
| success-foreground on success                        | #fcfcfc / #187c49 | 5.09:1                             |
| warning-foreground on warning                        | #fcfcfc / #975800 | 5.51:1                             |
| destructive-foreground on destructive                | #fcfcfc / #c9302d | 5.19:1                             |
| info-foreground on info                              | #fcfcfc / #0070a6 | 5.29:1                             |
| primary on background (links)                        | #076f6f / #fafaf7 | 5.72:1                             |
| success / warning / destructive / info on background |                   | 5.00 / 5.41 / 5.09 / 5.19:1        |
| sidebar-foreground on sidebar                        | #222a33 / #f8f7f2 | 13.53:1                            |
| sidebar-primary-foreground on sidebar-primary        | #fbfaf6 / #076f6f | 5.72:1                             |
| sidebar-accent-foreground on sidebar-accent          | #004444 / #def0eb | 9.30:1                             |
| ring on background / card (non-text)                 | #076f6f           | 5.72 / 5.98:1                      |
| chart-1..5 on card (non-text)                        |                   | 5.45 / 3.45 / 3.14 / 4.23 / 7.39:1 |

Dark:

| Pair                                                 | Hex               | Ratio                              |
| ---------------------------------------------------- | ----------------- | ---------------------------------- |
| **primary-foreground on primary**                    | #01151b / #4eb9ad | **7.89:1**                         |
| **muted-foreground on background**                   | #9299a1 / #0d131a | **6.48:1**                         |
| muted-foreground on card                             | #9299a1 / #151c24 | 5.96:1                             |
| muted-foreground on muted                            | #9299a1 / #1d252d | 5.38:1                             |
| foreground on background                             | #ecebe7 / #0d131a | 15.65:1                            |
| card-foreground on card                              | #ecebe7 / #151c24 | 14.39:1                            |
| secondary-foreground on secondary                    | #ecebe7 / #1f2730 | 12.65:1                            |
| accent-foreground on accent                          | #b3e3dc / #163333 | 9.60:1                             |
| ai-foreground on ai                                  | #b3e3dc / #0e2626 | 11.28:1                            |
| success-foreground on success                        | #01151b / #4ab67f | 7.37:1                             |
| warning-foreground on warning                        | #211201 / #dea143 | 8.06:1                             |
| destructive-foreground on destructive                | #01151b / #ea6a64 | 6.00:1                             |
| info-foreground on info                              | #01151b / #5eb6e6 | 8.28:1                             |
| primary on background (links)                        | #4eb9ad / #0d131a | 7.88:1                             |
| success / warning / destructive / info on background |                   | 7.37 / 8.25 / 5.99 / 8.27:1        |
| sidebar-foreground on sidebar                        | #dfdeda / #090e13 | 14.39:1                            |
| sidebar-primary-foreground on sidebar-primary        | #001016 / #4eb9ad | 8.17:1                             |
| sidebar-accent-foreground on sidebar-accent          | #c2e7e1 / #172a2a | 11.29:1                            |
| ring on background / card (non-text)                 | #4eb9ad           | 7.88 / 7.25:1                      |
| chart-1..5 on card (non-text)                        |                   | 7.25 / 6.81 / 8.48 / 5.60 / 5.34:1 |

Every listed pair passes. Translucent tints (`bg-primary/10` and the like)
are not in this table; check them with axe when a screen uses them.

Solid buttons keep these ratios on hover. The primary and destructive
buttons use their `-foreground` token and darken (light) or lighten (dark)
on hover by mixing 15 % of `foreground` into the fill, which only raises the
contrast with the label. A translucent hover (`bg-primary/80`) would drop the
light primary button to about 3.9:1, so do not use one on filled buttons.

## Typography

| Role                           | Family               | Weights                                         | Loaded as                     |
| ------------------------------ | -------------------- | ----------------------------------------------- | ----------------------------- |
| Arabic and UI                  | IBM Plex Sans Arabic | 400, 500, 600, 700 (`arabic` + `latin` subsets) | `--font-arabic`               |
| Latin                          | Inter (variable)     | variable                                        | `--font-inter`                |
| Mono (IDs, code, token counts) | IBM Plex Mono        | 400, 500                                        | `--font-mono` (not preloaded) |

All three load through `next/font/google` with `display: swap`. Geist, Geist
Mono and Source Serif 4 are removed, and so is the serif option in the theme
customizer.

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
- Micro type: `text-2xs` (0.6875 rem) and `text-3xs` (0.625 rem) for
  metadata and eyebrows. Never `text-[10px]` or `text-[11px]`.
- Tabular numbers (`tabular-nums`) for metrics.

## Shape, elevation, motion

- **Radius:** base `--radius: 0.75rem`. `rounded-sm` 8 px, `md` 10 px, `lg`
  12 px, `xl` 16 px, `2xl` 20 px. Pills only for chips and badges.
- **Shadows:** two levels, ink-tinted, never coloured glows. `shadow-sm` for
  raised cards, `shadow-lg` for popovers and the widget. Borders do most of
  the separation.
- **Motion:** `--duration-micro` 120 ms (hover, press), `--duration-enter`
  200 ms (popover, dialog), `--duration-sheet` 280 ms (sheets, drawers). One
  easing, `ease-wasil` = `cubic-bezier(0.2, 0.8, 0.2, 1)`. Use them as
  `duration-(--duration-enter) ease-wasil`. Animate opacity and transform
  only, never delay LCP content, at most one ambient loop per screen.
  `prefers-reduced-motion` is honoured globally.

## Focus

Button, input, select, tabs and switch show a solid 2 px outline in `--ring`
with a 2 px offset on `:focus-visible`
(`focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`).
No translucent focus rings. The ring measures at least 5.7:1 against the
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
