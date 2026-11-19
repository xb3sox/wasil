# DESIGN-DECISIONS — Wasil AI Public Website Redesign

> Input: UX-RESEARCH.md (evidence-based). Quality references — **Stripe,
> Linear, Vercel, Supabase** — used as direction, never as templates. Every
> decision below respects the project's existing laws: RTL law (logical
> utilities, dir="auto" user content), motion law (ISSUE-082 — BorderBeam
> banned; reduced-motion everywhere), honesty law (§2 of UX-RESEARCH), i18n
> parity (AR/EN key parity is test-pinned).

## 1. Design Direction — "Grounded Premium"

**One-line direction:** a Saudi-tech brand page that feels *engineered*, not
decorated — warm paper, deep teal, disciplined type, real product fragments
doing the persuading.

Why (from research): the current page's weakness is monotony and conversion
cadence, not identity. The teal/paper brand is distinctive against the indigo
SaaS sea, contrast-engineered, and loved by no competitor in the scan. So the
redesign **amplifies** the existing brand rather than replacing it: richer
atmosphere (layered gradients, light, hairlines), bigger typographic scale,
asymmetric bento with product mockups, and a tightened conversion spine.

### 1.1 Visual identity tokens (additive — brand palette unchanged)

- **Atmosphere system:** each zone gets one layered background treatment, used
  consistently:
  - `hero`: grid-pattern + entrance spotlight (kept) + a single soft radial
    glow behind the chat mock (kept) — refined, not new.
  - `paper` zones (default): warm paper background, generous whitespace,
    hairline top borders between sections (`border-t border-border/60`).
  - `contrast` zones (proof band, showcase, final CTA): `bg-muted/40` bands or
    the deep-teal `finalCta` panel — at most one per two sections so rhythm
    alternates paper → band → paper.
  - Gradients stay **color-mix based on brand tokens** (no new hues); the
    `gradient-text` headline accent stays static (paint-only, RTL-safe).
- **Type scale (refinement):** section titles move from text-3xl/4xl to a
  deliberate scale — eyebrow `text-2xs` uppercase tracking-widest; title
  `text-3xl md:text-4xl` with `lg:text-[2.75rem]` on hero-adjacent sections;
  EN `tracking-tight` always paired with `rtl:tracking-normal`. Body stays
  text-sm/base; captions get promoted to `text-xs` with `text-muted-foreground`
  (fixes R6 — no more 3xs compliance text).
- **Spacing rhythm:** sections standardize on `py-20 md:py-28` (up from
  py-16/24 mix) with `scroll-mt-24` retained for anchor offsets; container
  `max-w-6xl` (was 5xl in most sections) for a wider, calmer premium grid;
  gap scale `gap-4 md:gap-6`.
- **Elevation grammar:** `TILE_SURFACE` stays the base tile; interactive tiles
  get `card-hover`; the popular pricing card keeps ring-2; NEW: one
  `feature-ring` utility (1px gradient border via border-image color-mix) for
  hero-adjacent showcase tiles only — decoration stays rare.

### 1.2 Motion system (page-level budget — codifies O8)

Per-viewport invariants, extending the per-surface ISSUE-082 law:
1. **One ambient system page-wide:** the hero scripted chat demo. Nothing else
   loops. (`aurora-drift` in FinalCta is re-classified as *entrance-paused*
   decoration: it runs only while the section is in view and is disabled under
   reduced motion — same practical budget, documented honestly.)
2. **The marquee is a ticker, not ambience:** pauses on hover/focus + explicit
   pause button (kept, WCAG 2.2.2), 60s → 48s cadence, aria-hidden duplicate
   tracks (kept).
3. **Entrances only, once:** `Reveal` (y:20→0, once, 20% viewport) is the only
   scroll-triggered pattern; stagger ≤ 90ms between siblings; no scroll-scrub,
   no parallax, no count-up numerals (honesty law: values stay textual).
4. **Micro-interactions:** hover lift on interactive tiles only (card-hover),
   focus-visible rings everywhere, CTA hover = translateY(-1px) + shadow.
   All gated by the global reduced-motion blanket.

### 1.3 RTL & i18n (unchanged laws, restated for the new code)

All new classes use logical utilities (ps/pe/ms/me/start/end/s/e); directional
icons get `rtl:-scale-x-100` or the `flip-rtl` utility; numerals stay Latin
inside AR text where the dicts already handle bidi (U+200E pattern,
`marketing.ts:52-60`); user-content surfaces keep `dir="auto"`. Every new dict
key lands in **both** `ar` and `en` marketing dicts — parity is test-pinned
(`tests/unit/i18n-parity.test.ts`).

### 1.4 Honesty law (restated)

No fabricated metrics, logos, customers, or "trusted by N businesses" lines.
Sample-data fragments inside product mockups keep visible sample captions
(promoted to text-xs). WhatsApp = "WhatsApp-ready (sandbox)"; payments =
"Stripe-ready billing"; testimonial disclosure note stays adjacent to the
marquee. JSON-LD stays in sync with visible plans/FAQ (test-pinned).

## 2. Information Architecture — New Section Spine

Convention-backed journey (UX-RESEARCH §5) mapped to Wasil's story — sections
in `/` render order, with what changes vs today:

| # | Section | Was | Change summary |
|---|---|---|---|
| 1 | **Hero** | Hero | Polish: bigger display scale, sharpened sub, CTA hierarchy, atmosphere refined; chat demo stays THE moment; trust chips condensed to 4 (drop redundancy with facts band) |
| 2 | **Proof band** (merged) | FactsBand + TrustStrip | One contrast band: 4 big-type capability stats (grid) + persona marquee below with disclosure; kills the duplicate adjacency (O2) |
| 3 | **Features bento v2** | Features | Asymmetric bento: 2 wide "show" tiles with miniature product-UI mockups (SVG/CSS: citations chat fragment, analytics fragment) + 4 standard tiles; EN/AR demo tile kept (O3) |
| 4 | **How it works** | HowItWorks | Keep 4-step rail; steps get small inline glyph illustrations; **+ inline conversion strip** at the end (O4) |
| 5 | **Solutions** | Solutions | Keep 4 vertical cards; upgrade mini Q&A bubbles into a tighter "conversation card" grammar; add per-card template tag (from real agent-templates) |
| 6 | **Showcase / Integrations** (absorbs Capabilities) | Capabilities | New editorial break: left = copy + channel bullets; right = layered product mock (widget mock + WhatsApp thread mock + API fragment); integration chip row (Widget/WhatsApp/REST API/Webhooks/Stripe-ready); one soft CTA (O1, O3) |
| 7 | **Comparison** | Comparison | Keep table + tinted column + CTA pair; row hover tint kept; disclosure kept |
| 8 | **Pricing** | Pricing | Keep 4 plans + toggle + honest annual note; caption legibility fix; popular card polish |
| 9 | **FAQ** | FAQ | Keep accordions; move /help escape link prominence up |
| 10 | **Final CTA** | FinalCta | Keep aurora panel + ShimmerButton; headline scale up |
| 11 | **Footer** | Footer | Real anchor links (O5); keep mini-CTA row; contact row unchanged (real mailto only) |

Rationale: proof earlier (convention + leak), showcase fills the
Capabilities dead spot with imagery + CTA, everything else is polish within a
proven structure. **Do-NOT-change list:** routes, /login flow + deep-link shim,
widget.js, PublicDemoWidget, plan data/prices, JSON-LD keys, NAV_ITEMS ids
(anchor targets keep their ids), dict keys that tests pin.

## 3. Component Decisions

- **Reuse-first:** all sections remain compositions over shadcn/ui (Badge,
  Card, Accordion, Button, Sheet, Separator…) + the section primitives in
  `sections/shared.tsx`. New primitives added there (single source, no
  duplicates): `StatTile` (big-type fact tile), `SectionHead` gains optional
  `align="start"` for editorial layouts, `GlyphStep` (numbered rail step).
- **New lightweight illustration components** (inline SVG/CSS, no images, no
  deps, RTL-aware via logical classes): `MockChatCitations` (mini chat window
  with citation chip), `MockAnalytics` (sparkline + KPI chips), `MockWidgetStack`
  (widget card + WhatsApp thread + API snippet). Each ~60-120 lines,
  `aria-hidden` decorative with an adjacent textual description, or labeled
  `role="img"` + aria-label when meaning-bearing.
- **Icons:** lucide only (per stack law).
- **No new runtime dependencies.** Motion = framer-motion (already used in
  exactly the same 4-file pattern; any new file follows it + reduced-motion
  gate). ShimmerButton stays vendored.

## 4. SEO / A11y / Performance Decisions

- Header + footer nav become real `<a href="#section">` anchors (deep-linkable,
  middle-click, no-JS fallback); scroll-spy + focus handoff preserved
  (InterceptionObserver stays; click handler keeps preventDefault only for the
  smooth-scroll+focus behavior — documented).
- App-router `robots.ts` + `sitemap.ts` added, honoring `NEXT_PUBLIC_SITE_URL`
  with the wasil.ai fallback; static public/ files removed; `/chat/` disallow
  and the 4 canonical URLs preserved (robots.txt parity).
- Honest captions/disclosures: `text-xs` + `text-muted-foreground` minimum.
- Contrast: all new text-on-band combinations verified against the existing
  documented palette (teal 0.49L light / 0.72L dark rules unchanged).
- Performance budget: no new fonts, no images (SVG/CSS only), framer stays
  tree-shaken (same import pattern), marquee duration shortened but transform
  -only; landing remains SSR-first (no client-only sections added).
- Keyboard: every interactive element reachable; the showcase mock fragments
  are decorative (aria-hidden) — their meaning is in adjacent copy.

## 5. Implementation Plan (waves, disjoint file ownership)

Shared pre-wave (orchestrator): add ALL new dict keys to both AR/EN marketing
dicts in one pass (avoids concurrent-edit conflicts on `marketing.ts`);
extend `sections/shared.tsx` primitives; `robots.ts`/`sitemap.ts`; `globals.css`
atmosphere additions (feature-ring, band tokens); landing.tsx re-order.

| Wave | Agent | Files (exclusive ownership) | Scope |
|---|---|---|---|
| W1 | stylist | hero.tsx, hero-chat.tsx, sections/proof-band.tsx (new; delete facts-band.tsx + trust-strip.tsx after migration) | Hero polish + merged proof band |
| W2 | stylist | sections/features.tsx, sections/how-it-works.tsx, sections/solutions.tsx, sections/mock-*.tsx (new illustrations) | Bento v2 + mockups, mechanism + mid-CTA, verticals |
| W3 | stylist | sections/showcase.tsx (new; absorbs capabilities.tsx), sections/comparison.tsx | Showcase/integrations + comparison polish |
| W4 | stylist | sections/pricing.tsx, sections/faq.tsx, sections/final-cta.tsx, sections/site-footer.tsx, site-header.tsx (anchors only) | Conversion surfaces + anchor nav |
| V | orchestrator | tests pass, browser E2E matrix (AR/EN × light/dark × 1440/768/390), lint/typecheck/test, i18n parity, JSON-LD test, tracker + docs | Validation + bookkeeping |

Acceptance per wave: `bunx tsc --noEmit` clean for owned files; logical
utilities only; no hardcoded English in components (dict keys); reduced-motion
handled; existing tests untouched and green.

## 6. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Concurrent edits to marketing.ts dict | Orchestrator pre-writes all keys; agents never edit dicts |
| Anchor-nav refactor breaks scroll-spy tests | site-header.tsx single-owner (W4); spy logic untouched; ids unchanged |
| Section reorder breaks JSON-LD/FAQ tests | JSON-LD built from dicts, not section order — test-pinned values untouched |
| Ambient-motion drift | §1.2 budget is the review checklist for every wave |
| Mobile regressions | Per-wave 390px screenshot before merge; V-wave full matrix |
| Marquee removal/re-add churn | Proof band reuses the existing Marquee component (vendored) — no new animation system |
