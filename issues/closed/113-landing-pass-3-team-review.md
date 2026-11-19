---
name: "Landing review pass 3 — agent-team copy compression + visual-first section redesigns"
id: "ISSUE-113"
labels: ["epic:ux", "epic:marketing", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-112"]
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-113 — Landing page: pass 3 (agents review → ultra-short copy, visual-first sections)

> **Status: CLOSED** — user directive: "review with agents and continue," then
> "ultra short and clear in English in better visual way… continue working
> with the team." Two parallel read-only reviewers (copy, visual/layout)
> audited the ISSUE-112 result; findings were synthesized into a 3-wave
> implementation (dict single-writer, then two disjoint component waves),
> then browser-verified (AR/EN × 375/768/1440 × light/dark) with VLM review
> passes and a post-VLM fix round.

## 1. Review (2 parallel agents, read-only)

- **REV-A Copy** (243 keys, 1,298 EN words, 6,156 AR chars measured): 59 keys
  touched, net ≈ **−175 EN words (−14% page-wide, −31% on changed keys)**;
  4 deletes + 2 adds proposed; tone verdict — stiff AR outliers (لبقة،
  وانتهى، يستطيع), one mailbox with three CTA verbs, EN filler cadence
  ("themselves/required/just", "X that Y your Z" ×3). Test-pinned keys
  mapped (faqQ/A JSON-LD, {n}/{plan} placeholders, legal/meta direct-access)
  so no test edits were needed.
- **REV-B Visual/layout** (code + VLM screenshot cross-check): 5 REDESIGNs —
  comparison hides its dimension axis (sr-only labels, 24 mobile rows);
  features = 6 icon→title→paragraph tiles (the "less writing" battle);
  proof-band = first card-wall; how-it-works = 4 parallel cards, no rail,
  RTL "1/4" ambiguity; showcase = last prose block, rows untied to the mock.
  Quick wins: hero chip wrap-rag, solutions vertical stage, pricing footnote
  sprawl, dark tint invisibility, FAQ all-closed. Verdict: AI imagery NOT
  needed — structural/typographic fixes only.

## 2. Implementation (3 waves)

- **Wave 3-a — dict single-writer**: 53 values rewritten AR+EN lockstep;
  **11 keys deleted** (chartSampleNote, showWaConnect, trustHandoff,
  pricingNote, feature1–6Desc, bentoArQ) with component refs swapped
  (sampleCaption reuse, login-view → capHandoff); **5 keys added**
  (pricingVatNote, pricingPayNote, locale-invariant bentoArReply/bentoEnReply
  + specTagAr/specTagEn for the bilingual specimen). Parity 1662=1662.
- **Wave 3-b — layout (6 files)**: **ProofBand** card-wall → unboxed divider
  stat rail (StatTile `variant="rail"`, divide-y mobile, border-s columns at
  lg); **Features** — 6 desc paragraphs deleted, tiles = title + visual
  bottom-anchored `mt-auto`, Arabic tile Q/A bubbles → **bilingual specimen**
  (LangPill + AR/EN reply cards with dir guards + tag chips); **HowItWorks**
  — timeline hairline rail behind GlyphStep chips (mobile `border-s ps-6`
  vertical rail), "/ 4" fraction dropped, step-2 SourceChips boxed to match
  the mock rhythm; **Showcase** — prose rows → Item kit (ItemGroup/Item/
  ItemMedia) with **status LEDs** (live=success, WhatsApp=muted — sandbox
  honesty, API=Braces chip), icon tints mapped to the right-side mock layers,
  API fragment pulled into the stack as the flat bottom layer; **Comparison**
  — two-panel split → **visible-dimension scorecard** (3-col grid, dimension
  labels now visible, mobile mini-cards per dimension halving the stretch).
- **Wave 3-c — quick wins (7 files)**: hero → 3 trust chips (no-card fact
  de-stacked from FinalCta), 1-over-2 pyramid at 375, `text-pretty` h1;
  solutions stage → 2-col grid (copy | mock `min-h-[220px]`); pricing →
  ≤5 feature rows per card, security chips + footnotes merged into one
  `border-t` row (VAT · pay chips), trial-banner dark tint; FAQ first item
  default-open; footer `pb-16` (demo-FAB clearance); header `lg:gap-3` +
  3px active underline; testimonials `md:text-2xl` + role Badge.

## 3. Post-VLM fix round

VLM passes surfaced 4 real defects (Arabic-OCR "typo" was a misread — dict
verified correct; "dark mode" first pass was invalid until the theme toggle
was used — next-themes class strategy): timeline hairline dangled past the
last chip → **span recomputed chip-center-to-chip-center**
(`start-5 end-[calc(25%-2.1875rem)]`); proof cells content-width → `lg:flex-1`
even distribution; status LEDs read as stray dots → size-2 + ring glow;
specimen tag low contrast in dark → `text-foreground/60`. Both fixes
re-verified PASS by VLM.

## 4. Verification

- `bun run verify` exit 0 (**392 passed / 2 todo**); `bun run i18n:check`
  **1662 = 1662**; `bun run lint` **0 errors** (20 pre-existing warnings);
  `tsc --noEmit` clean; dev.log clean.
- Browser (agent-browser): AR/EN × **375 / 768 / 1440** × light/dark —
  **zero horizontal overflow at every breakpoint end-to-end**, zero page
  errors, EN/AR lang toggle + theme toggle live-verified, new meta title
  renders.
- VLM natural-scale reviews: dark mode hero/features/comparison/pricing =
  **9/8/9/9** ("no critical problems"); light-mode sections 6–7/10 with
  crop-artifacts discounted; the 4 real findings fixed and re-verified.

## 5. Follow-ups (non-blocking)

- plans.ts feature lists stay full in-app (landing slices to 5 at render) —
  revisit if billing view needs the same trim.
- "128 conversations" progress-bar tint consistency inside the features
  analytics tile (dark-mode nit, pre-existing).
- Mobile comparison check-to-text gap acceptable; revisit only if user
  feedback flags it.
