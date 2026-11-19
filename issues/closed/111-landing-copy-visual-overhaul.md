---
name: "Landing copy + visual + layout overhaul — less writing, more visuals"
id: "ISSUE-111"
labels: ["epic:ux", "epic:marketing", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-111 — Landing page: copy trim + visual-first section redesigns

> **Status: CLOSED** — planned by a 3-agent team (copy lead, layout auditor
> with live browser access, creative visual director), implemented and
> browser-verified in one cycle. User directive: "focus on copy and wording…
> use less writing and more visuals. improve visuals… creative with all
> design visuals… focus on layout and poor section designs."

## 1. Planning (3 parallel agents, read-only)

- **T1-a Copy lead** — full AR+EN dict audit with claim budgets (5-min 4→2,
  no-code 4→2, WhatsApp-sandbox 5→3, hidden-fees 4→1), a per-key rewrite
  table, 7 section-sub deletions, one-sentence testimonial quotes.
  Estimated −20% visible words.
- **T1-b Layout auditor** — live 1440/375 AR/EN measurement pass: verdict
  table (Testimonials 4/10, Solutions 5/10, Comparison 5/10 the worst),
  chat-bubble motif in 5 sections, TILE_SURFACE ×23, metronomic py-20/28,
  mobile comparison table 620px inside a 343px swipe frame.
- **T1-c Visual director** — per-section creative specs (all code-drawn,
  token-colored, RTL/theme-safe): working-surfaces bento, two-doors
  scorecard, build rail, four storefronts, metered ladder, closing exchange.

## 2. Copy wave (marketing.ts, AR+EN in lockstep)

- heroSub 24→13 AR words (channel tail dropped); featuresTitle/howTitle
  shortened; **7 section subs deleted** (features/how/solutions/pricing/
  show/testi/finalSub) — titles self-sufficient.
- Feature/how/solutions/comparison/showcase/pricing/FAQ strings →
  4–9-word fragments; comparison cells replaced by short-phrase keys
  (cmpS1–6 W/O) with sr-only capability labels keeping the matrix for SRs.
- finalCta re-verbbed ("أنشئ وكيلك الآن"), footerTagline + metaDescription
  trimmed, testiEyebrow → honest "أمثلة/Examples", faqA1–6 tightened.
- **TRUST_QUOTES → one sentence each** (kills unverifiable traction phrasing
  like "evening requests went up"); disclosure (trustNote) untouched.
- Deleted keys: 7 subs + footerCtaLine + solRealtor/Pro/Appt Q/A (6) +
  cmpRow*Wasil/Others (12) + cmpCapabilityHeader. New keys: 46 (bento*,
  cmpS*, sol* mocks/outcomes, planQ*, finalChat*, finalYours, heroTime*,
  heroUrlPill). Parity 1673 = 1673.

## 3. Layout + visual wave (12 components)

- **Features — "working surfaces" bento**: every tile demonstrates —
  outcomes funnel (3 tinted tiers + count chips, sample-labeled), Arabic
  tile gains the segmented عربي/EN pill, no-code tile shows source-chips
  (links/Q&A/text — NO upload icon, honesty law), guardrails tile a
  permission switchboard with the honest OFF row (marketing messages),
  teamwork tile an AI→human handoff strip with "AI paused" pill,
  transparency tile a usage-gauge arc + clear-invoice chip.
- **Comparison — split scorecard**: the 6-row table (only section needing
  horizontal dragging on mobile — 620px in a 343px frame) replaced by two
  panels in one card: Wasil half elevated/brand-tinted with check rows,
  others half flat/muted with minus rows; mobile stacks (scroll gone);
  panels are divs (no nested landmarks).
- **How-it-works — build rail**: steps de-carded into unboxed rail items
  (numeral chip + title + one-liner); each step carries a micro-mock of its
  real surface (builder form with focused-field caret, source chips,
  playground exchange + lang pill, site+widget browser mock with locked URL
  pill); BuilderMock retired with zero orphaned keys (howMock* redistributed).
- **Solutions — four storefronts**: per-vertical chart-token industry bands
  + watermark glyphs; distinct mocks — ecom keeps the one surviving chat
  scenario, realtor a listing card, pro a captured-lead card, appointments a
  booking confirmation; each card closes with a success-tinted outcome chip
  (bubble motif on the page drops 5 sections → 3, per the motion/monotony law).
- **Pricing — metered ladder**: quota icon strips (agents/messages/sources/
  members) rendered from PLANS at runtime (can't drift from plans.ts);
  GROWTH takes the feature-ring; three stacked footnote blocks consolidated
  into one quiet row.
- **Testimonials — quote spread**: featured large-quote card (quote
  watermark, accent attribution bar) + five compact hairline rows in one
  container (audit's worst section, 4/10 → asymmetric with a landing point).
- **Final CTA — closing exchange**: two-bubble exchange (Q: when can I
  launch? A: now — 5 minutes on your site), "الرسالة التالية لك" caption +
  resting typing dots, primary CTA becomes a Send button — the visitor's
  reply IS the conversion.
- **Hero chat craft**: browser-chrome bar (window dots + locked yourstore.sa
  URL pill), real bubble tails (rotated-square, logical corners), mock
  timestamps, avatar ring + online dot with card cutout, WhatsApp-echo
  read-receipt double-check (muted gray — never on the website card).
- **ProofBand**: StatTile icons into tinted chips; **rhythm map** — py beats
  varied (16/24 mid, 20/28 majors, 14/20 testimonials, 16/20 close) instead
  of metronomic 20/28; **footer CTA strip retired** (FinalCta owns the last
  ask); editorial section heads (typographic eyebrow, start-aligned) on
  How/Solutions break the 7× pill-head monotony.

## 4. Honesty compliance (constitution law)

- WhatsApp stays sandbox-labeled everywhere it appears (muted dots, never
  success green); no "connected" claims. 5-minute claim scoped to the
  website agent (2 mentions: fact tile + final CTA exchange). Sample data
  labeled (funnel + gauge captions). Personas keep the disclosure. Quota
  numbers import from PLANS. No new dependencies, no external images — all
  visuals are code-drawn SVG/CSS over tokens, theme-adaptive (light+dark
  verified), logical properties throughout, decorative visuals aria-hidden,
  static under prefers-reduced-motion (Reveal entrances only; hero chat
  remains the single motion moment).

## 5. Verification evidence

- `bun run verify` — exit 0: eslint 0 errors / 20 pre-existing warnings,
  `tsc --noEmit` clean, vitest **392 passed / 2 todo**.
- `bun run i18n:check` — OK, **1673 = 1673** (was 1649; +46 new, −25 deleted).
- `bun run tracker:verify` — PASS.
- Impeccable detector on all 12 changed marketing files: **zero findings**.
- Browser E2E (agent-browser, temp dev server :3100 — :3000 serves the
  production artifact per D18b/D23; the next platform publish picks the
  changes up): AR/EN × 1440/375 × light/dark — **zero horizontal overflow
  at 375 in both languages, zero page errors**; hero CTA → /login?mode=signup
  (signup form active); demo widget opens from hero + final CTAs; FAQ
  accordion opens; section heights: How 996→805, Solutions 1080→977,
  Testimonials 838→714, Pricing 1124→1018, FAQ 727→695 (−700px total on
  the mid-page while gaining six new visual systems). VLM design review
  (3 passes, 19 viewport screenshots): sections score 6–9/10; all P0/P1
  claims investigated — clipping claims disproven by scrollWidth=375 and
  single-line DOM measurements; FAB overlaps are the live demo widget's
  intended float behavior. Evidence: audit/landing-v2-*.png, audit/v2-*.png
  (before: audit/landing-current-ar-full.png).
