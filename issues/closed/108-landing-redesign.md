---
name: "Landing page visual redesign — competitor-informed, strong visuals, clean structure (user-directed)"
id: "ISSUE-108"
labels: ["epic:marketing", "epic:ux", "production-grade", "priority:high"]
depends_on: ["ISSUE-107"]
assignees: ["agent", "human"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-108 — Landing page redesign: research → plan → build → verify

> **Status: CLOSED — implemented and verified per the user directive
> (2026-11-17): "research competitors landing page visually and plan to
> redesign our landing page… strong visuals and better clear and clean
> simple strong structure. follow best practices. plan and work with
> experts agents from all aspects."** The directive itself was the approval
> for the landing workstream; the redesign shipped in one cycle with full
> evidence below.

## 1. Research inputs (Phase R — done, read-only)

- **R1 — competitor visual research** (16 web searches, general-purpose
  agent): SaaS teardowns (Linear/Stripe/Vercel/Attio/Ramp), AI-CS SaaS
  (Fin/Sierra/Decagon/Chatbase), WhatsApp platforms (Wati/respond.io/
  Unifonic — the Gulf benchmark), structure consensus, RTL/Arabic
  conventions, 2025-26 trends. Key adopted patterns: proof placed early +
  re-seeded mid-page; product-UI as the strongest proof; one message per
  section; bento with real UI crops; real `<table>` semantics; calmer
  motion budget; honest local trust stack.
- **R2 — current landing code audit** (Explore agent, all 15 marketing
  components + dicts + seo.ts + pinning tests): weakest = HowItWorks (zero
  product UI), Comparison (div-grid, no table semantics), Faq (flat),
  Solutions (monotonous + duplicated sample convos), ProofBand (wordy
  fabricated-but-disclosed quotes in the #1 proof slot); cross-cutting =
  7xl/6xl edge mismatch, 3-paper-section stretch, 10 dead dict keys,
  ~9 CTA surfaces, FAQ Q6 missing from JSON-LD, sample convos rendered
  twice per page.
- Baseline screenshots: `audit/issue-108-before-hero-ar-1440.png` + /tmp.

## 2. Design decisions (D36, registered here)

- **D36a** — hero: light paper + teal kept; backdrop v2 (third mesh blob);
  echo layers rebuilt as REAL content (WhatsApp thread + operator console
  with the real `lead.created` webhook shape) in showcase layering
  geometry — overlap only ever covers reserved padding bands, never
  content; chat demo SSRs the opener exchange (visible=2) so the card is
  never near-empty at first paint; float badges reduced 3→1 (echoes carry
  the channel semantics); hero joins the 6xl spine; folds alone at
  1440×900 (header+hero 866px).
- **D36b** — one content spine: `SECTION_WRAP` (max-w-6xl) exported from
  shared.tsx; header, hero, all sections, footer aligned page-wide;
  strict paper/muted band alternation with zero repeats (hero P → proof M
  → features P → how M → solutions P → showcase M → testimonials P →
  comparison M → pricing P → faq M → final P → footer M/30).
- **D36c** — proof split: ProofBand = 4 icon+stat tiles (verified facts),
  tight under the hero; new mid-page Testimonials section (3×2 static
  grid, disclosure kept, star ratings on invented personas removed);
  marquee + pause machinery retired (nothing moves → no WCAG 2.2.2 burden).
- **D36d** — CTA budget ~9 → 6 surfaces (showcase soft CTA, comparison
  secondary, footer echo removed; footer gets its own closing line).
- **D36e** — comparison rebuilt as a real `<table>` (scope'd th, tinted
  Wasil column, one-line cells from tightened dict copy, mobile =
  overflow-x scroll at min-w 620).
- Section work: HowItWorks split (steps timeline + static builder mock:
  filled wizard fields, playground Q/A, publish state — all dict-driven);
  Solutions 2×2 (Q/A room to breathe); Features bento v3 message-driven
  (outcomes + chart lead, Arabic demo second); Showcase gets its own
  unique sample pairs (mada payment + order status) — every sample
  conversation now appears exactly once per page; FAQ single centered
  column; pricing CTAs bottom-aligned via mt-auto.

## 3. Dict changes (AR+EN lockstep, parity 1619=1619)

- **+21 keys**: heroEcho×3, howMock×10, showWa/showWidget×4, testi×3,
  footerCtaLine.
- **−15 keys** (verified unused repo-wide first): chatTyping, trustTitle,
  trustAria, trustPause, trustPlay, capChannelsTitle/Sub, capWhatsapp,
  capActions, capSecuritySub, capsEyebrow/Title/Sub, floatAppt.
- **Edited**: feature2Desc (metric-leak fix), cmpSub + all 12 comparison
  cells (one-liners), footer mini-CTA line (was finalTitle echo).

## 4. Verification evidence

- `bun run verify` — **371 passed / 2 todo** (baseline parity), lint
  **0 errors** / 20 pre-existing warnings, `tsc --noEmit` clean.
- `bun run i18n:check` — **1619 = 1619**, parity clean.
- seo-jsonld pin extended: FAQPage now mirrors all **6** rendered Q/As
  (Q6 free-trial was missing from schema — honesty fix), offers still
  mirror PLANS.
- Browser E2E (production artifact, agent-browser): 11 sections render;
  9 h2s; real table with scoped headers; 6 testimonial figures; FAQ
  accordion 1/6-per-click; pricing annual toggle re-prices (449→4,490 SAR);
  dark mode toggles; language switch AR↔EN; footer new line; **zero page
  errors**; **no horizontal overflow at 1440/768/390 × AR/EN**; comparison
  table scrolls horizontally inside its frame on mobile (620 vs 356).
- **VLM visual review loop (4 rounds, honest iteration)**: round 1 caught
  the empty-echo-card and empty-first-paint defects (fixed: flow-stack
  geometry + visible=2 SSR); round 3 caught the floating chip on AI-bubble
  text and uncommitted rotations (fixed: upper-end anchor, ±2°); round 4
  focused hero check: **4/4 PASS** (chip off text, deliberate layering,
  legible WhatsApp thread, no clipping). Full-page scan flagged pricing
  CTA misalignment (fixed: mt-auto + note-above-button — measured CTA tops
  −1230/−1230/−1229/−1228). Two VLM claims disproven as OCR noise
  (bubble "clipping" — px-3.5 padding exists; RTL step numerals are
  correct RTL ordering). Noted, out of scope: fixed demo-widget button
  overlaps footer at page bottom (pre-existing widget behavior).
- Screenshots: `audit/issue-108-{hero-ar-1440,fullpage-ar,mobile-390,
  pricing-ar-1440,before-hero-ar-1440}.png`.

## 5. Frozen invariants (all held)

Hero H1 copy (≤64 chars EN), plan prices/names (seo-jsonld pins),
`showRow2Desc` WhatsApp-sandbox disclosure verbatim, honesty law (all
sample data disclosed; no invented ratings on personas), no
blue/indigo/violet, framer-motion marketing-only, AR/EN parity, RTL
logical properties, 44px touch targets, sticky footer, reduced-motion
respected (static script + no loop machinery in new sections).

## 6. Follow-ups (out of scope, honestly listed)

- Demo-widget floating button overlaps footer content at page bottom
  (pre-existing; needs a bottom-offset rule in the widget loader).
- ISSUE-107 Phases 2–3 remain queued for user approval (separate plan).
