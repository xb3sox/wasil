# Wasil — Brand guide

**Status:** v2 (replaces the provisional guide from the earlier working name)

Wasil (واصل) builds AI agents that answer customers on a business's website
and WhatsApp, Arabic first. This guide covers identity, voice and the visual
basics. Exact tokens, contrast numbers and component rules live in
[DESIGN.md](./DESIGN.md).

## 1. Identity

- **Name:** Wasil. Arabic: واصل.
- **Mark:** `packages/ui/shared/src/assets/svg/logo.svg` and `logo-text.svg`.
  Do not alter, recolour or mirror the mark.
- **Category:** customer AI agents for websites and WhatsApp.
- **Audience:** businesses in Arabic-speaking markets, with English as the
  second language.

## 2. Principles

1. **Clarity:** plain language, visible sources, predictable controls.
2. **Control:** the business decides what the agent knows, how it acts and
   when a human takes over.
3. **Resolution:** every feature helps answer the customer correctly.
4. **Trust:** say "I could not verify that" before inventing an answer.
5. **Learning:** unanswered questions feed back into the knowledge.

## 3. Voice

- Direct, calm, reassuring. Quiet competence.
- Confident but never absolute.
- Clear over clever. Arabic copy is written in Arabic, not translated word by
  word from English.

| Say                                                   | Do not say                              |
| ----------------------------------------------------- | --------------------------------------- |
| "Connect a knowledge source"                          | "Magic auto-learning"                   |
| "Test your agent before you publish"                  | "Revolutionary autonomous intelligence" |
| "I could not verify that from the available sources." | "Guaranteed 100% accurate AI"           |
| "A team member will continue this conversation."      | "Seamless full autonomy"                |

## 4. Look and feel

Calm, precise, warm, and sure of itself. Warm paper and charcoal-navy ink
with one indigo-ink accent; saffron only as the highlight inside the night
band. Product evidence over decoration. (Brand B, owner decision
2026-12-01, #60.)

| Role                            | Light                                                | Dark                     |
| ------------------------------- | ---------------------------------------------------- | ------------------------ |
| Paper (background)              | `oklch(0.984 0.004 95)`                              | `oklch(0.185 0.016 250)` |
| Ink (foreground)                | `oklch(0.235 0.022 252)`                             | `oklch(0.94 0.006 100)`  |
| Indigo ink (primary)            | `oklch(0.45 0.12 268)`                               | `oklch(0.74 0.11 268)`   |
| Saffron (night highlight)       | `oklch(0.82 0.13 80)` on the night band, both themes |                          |
| Success / warning / destructive | green / amber / red at AA                            | lifted for dark          |
| Info (citations)                | sky `oklch(0.52 0.12 240)`                           | `oklch(0.74 0.11 235)`   |
| AI surface                      | indigo tint `oklch(0.96 0.018 268)`                  | `oklch(0.26 0.04 268)`   |

Every listed text pair meets WCAG AA (4.5:1). The indigo button is 7.26:1
in light and 8.07:1 in dark. DESIGN.md has the full table.

- **Type:** Readex Pro for display headings (Arabic and Latin), IBM Plex
  Sans Arabic (Arabic and UI), Inter (Latin), IBM Plex Mono (IDs, code).
  Arabic line-height 1.75 for text, 1.3 for display. Never letter-space
  Arabic.
- **Headlines:** two-tone. The lead clause in ink, the continuation in the
  highlight colour. No eyebrow labels above headings.
- **Shape:** 8 px base radius. Pills only for chips and badges.
- **Elevation:** flat and border-led: a hairline under cards, one soft drop
  for popovers and the widget.
- **Colour stages (marketing):** saturated indigo or saffron panels with a
  fine eight-point lattice and grain, only behind product scenes. Page
  chrome stays neutral; the accent never leaks into body text.
- **Motion:** short (120 / 200 / 280 ms), one ease-out curve, one rise
  distance. Streaming chat text is the signature motion. Marketing scenes
  play once in view; no count-up numbers, nothing loops past 5 s.
- **Imagery:** real product UI with Arabic sample data, labelled as an
  example. No stock photos, 3D blobs or gradients as content. Small line
  glyphs in ink for empty states.
- **Icons:** lucide, 1.5 px stroke, 16 or 20 px. Directional icons mirror in
  RTL.
- **Mark:** the logo files are still drawn in v1 teal. Recolouring them to
  indigo is an open owner decision (#271); until then use them unchanged.

## 5. States

Every interactive component and page handles: default, hover, focus (solid
2 px indigo outline, 2 px offset), active, disabled, loading or skeleton, empty
(with a next step), success, error, validation error (inline), permission
denied, session expired, offline, retry, partial failure.
