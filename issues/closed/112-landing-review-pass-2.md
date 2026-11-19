---
name: "Landing review pass 2 — 3-agent audit synthesis: copy polish, layout fixes, section upgrades"
id: "ISSUE-112"
labels: ["epic:ux", "epic:marketing", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-111"]
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-112 — Landing page: post-overhaul review pass (agents review + continue)

> **Status: CLOSED** — user directive: "review with agents and continue." Three
> parallel read-only reviewers (copy, visual/layout, IA/conversion) audited the
> ISSUE-111 result; their findings were synthesized into one fix plan and
> implemented by two parallel fix agents + the lead, then browser-verified
> (AR/EN × 375/768/1440 × light/dark).

## 1. Review (3 parallel agents, read-only)

- **REV-A Copy** (20 findings): verdict "ship ~80–85% as-is"; four systemic
  problems — EN-overclaim locale drift (hero dialect claim, "run your
  business", dropped "your"), positioning repetition (bilingual claim ×6,
  5-minutes ×3 with two stacked inside the final CTA), a translationese pocket
  (تأهيل العملاء / علّمه أعمالك / اجتماعات تهيئة / "+" as AR conjunction),
  and two internal contradictions (no-code chip vs "one line of code";
  hero lead-capture promise vs the GROWTH-tier gate).
- **REV-B Visual/layout** (10 findings + kill list): one real responsive bug
  (features bento empty cell at md 768–1023); paper/muted banding computed but
  imperceptible in light mode; chat-bubble grammar spent across 8 exchanges /
  7 surfaces; proof-band tiles underpowered (24px values, identical chips);
  comparison renders the same 6 icons twice; testimonials 12px Arabic quotes;
  FAQ the only zero-visual section; hero console echo clutters the 375px fold;
  one-note entrance vocabulary.
- **REV-C IA/conversion**: spine best-in-class, no reordering; the
  Solutions→Testimonials stretch carries zero asks (mid-funnel dead zone);
  the TRIAL pricing card contradicts FAQ A6 (free-vs-14-days) and anchors
  "free" against 149 SAR; security chips sit mid-page instead of at the price
  tag; "جرّب واصل مجانًا" promised a try but routed to signup.

## 2. Copy wave (marketing.ts, AR+EN lockstep — 20 rewrite pairs)

- Hero: dialect claim made honest in both locales ("بالعربية الفصحى وبلمسة
  سعودية لبقة" / "in fluent Arabic with a Saudi touch"); H1 tightened
  ("لعملائك" / "for your customers — 24/7").
- Contradictions killed: trustNoCode → "بدون برمجة/No coding" (no longer
  contradicts the honest "one line of code" step); **faqA6 now states the
  GROWTH gating explicitly** (lead capture + appointments start on Growth) —
  the trial promise and the paywall say the same thing.
- Translationese fixed: "درّبه على نشاطك", "فرز العملاء الجادين وجدولة
  المعاينات", "بلا اجتماعات إعداد", "، والتقاط" (no more "+" conjunction),
  "مفاتيح API وWebhooks" (one term per row).
- Repetition killed: finalCTA micro-line re-homes to trustNoCard (5-minute
  claim now lives once per page-region); footerTagline re-angled to outcomes
  ("يحوّل محادثات عملائك إلى نتائج"); navCompare → "المقارنة/Compare"
  (was colliding with the features eyebrow); "أسرع/faster" → "فورًا/instantly"
  (backed by the fact tile); "في دقائق" → "في 5 دقائق" (specificity).
- **TRUST_QUOTES 6 → 4**: one persona per Solutions vertical (e-com, real
  estate, clinic, consulting) — the café after-hours and logistics quotes
  repeated the featured quote's story (REV-C R1 dedupe).
- feature4Title benefit-led ("صلاحيات أنت تحددها/Permissions you control");
  faqTitle register fixed ("تحتاج" not "تود"); EN noun-stacks de-awkwarded.
- Keys: −8 deleted (howCtaLine, howMockPlayQ/A, showWaQ/A, priceFree,
  planCtaTrial, cmpSummary), +3 added (howMockVerify, showWaConnect,
  pricingTrialHead). Parity **1668 = 1668**.

## 3. Layout + section wave (12 components, two parallel fix agents)

- **Features bento**: Transparency tile `md:col-span-2` → `lg:col-span-2` —
  the md empty cell is gone (measured at 768px: row 4 now a complete
  Teamwork+Transparency pair).
- **Band visibility**: how-it-works / showcase / comparison / FAQ bumped
  `bg-muted/40` → `bg-muted border-y border-border/60`; pricing's border-t
  retired (the comparison band owns that seam now); proof strip keeps /40.
- **Bubble de-dup** (8 exchanges → 6): HowItWorks playground mock now shows a
  grounded-answer verification row (Check + howMockVerify + a chatCite
  citation chip) instead of another Q/A pair; the showcase WhatsApp back card
  became a channel-status card (muted sandbox dot + floatWhatsapp +
  showWaConnect + skeleton preview bars).
- **Solutions → Tabs explorer**: shadcn Tabs — horizontal scrollable trigger
  row < lg, 240px sidebar at lg; one large stage per vertical (watermark at
  8%, industry band, existing product mocks, outcome chip) + **demo CTA**
  (openDemoWidget) — the mid-page ask that replaces the deleted how-it-works
  strip; **tabs-row bug found in verification and fixed** (kit justify-center
  + overflow-x-auto pushed the first tabs past the unreachable start edge;
  justify-start restores them — measured x=-213 → x=19).
- **Pricing → paid ladder**: TRIAL card leaves the grid (its "مجانًا" anchor
  contradicted faqA6); one honest trial banner above (pricingTrialHead +
  Start free); 3 cards (STARTER/GROWTH★/BUSINESS, md-safe spanning); security
  chips + Stripe-status badge moved from showcase to a trust flank under the
  grid (answers the objection where it peaks); GROWTH gains motion-safe hover
  lift.
- **FAQ → split layout**: accordion + lg:sticky top-24 help card (LifeBuoy
  tile, faqSub, /help button, trustReady fact — the 5-minute claim re-homed
  from the final CTA).
- **Showcase → channels-only** (security moved to pricing; WA back card is a
  status card; front widget card + API fragment unchanged).
- **Comparison de-noise**: Others-panel icon squares removed (6 duplicate
  icons), ChevronsDown fold marker + cmpSummary sentence deleted, panels
  enter from opposing edges (new Reveal `variant` prop, direction-aware),
  CTA re-routed to openDemoWidget (the "جرّب" promise now delivers a try).
- **Proof band**: values text-2xl→md:text-4xl; per-tile chart-token tints
  (StatTile `tintVar`) — same color-mix grammar as the Solutions bands.
- **Hero mobile**: operator-console echo hidden below sm (375px keeps the
  chat card + WA echo only).
- **Testimonials**: quotes text-xs→text-sm + line-clamp-2; featured role
  text-2xs→text-xs.
- **HowItWorks rail**: mock labels text-2xs→text-xs (Arabic legibility
  floor); URL pill 3xs→2xs.
- **Reveal API**: new `variant?: up|start|end|scale` (default up =
  byte-identical; direction-mirrored x-offsets; reduced-motion safe).

## 4. Honesty compliance

faqA6/trial banner now state the GROWTH gating (no bait-and-switch); the
trial banner's "بدون بطاقة" matches the signup form (no card fields);
WhatsApp stays sandbox-labeled (muted dots — including the new channel-status
card); sample-data chips unchanged; quota strips still render from PLANS at
runtime; personas keep the disclosure; no new dependencies; all visuals
code-drawn over tokens, theme-adaptive, logical properties throughout.

## 5. Verification evidence

- `bun run verify` — eslint 0 errors / 20 pre-existing warnings; tsc clean;
  vitest **392 passed / 2 todo** (seo-jsonld follows the dict — faqA6 change
  propagates to JSON-LD by construction).
- `bun run i18n:check` — **1668 = 1668**, parity clean.
- Browser E2E (agent-browser against `next dev` on :3000 — artifact moved
  aside per the serve-production.sh fallback, restored after): AR+EN ×
  1440/768/375 × light/dark — scrollWidth = 375/1440 exactly (zero overflow);
  hero grid 528+528 at 1440; bento rows complete at 768 (tile tops measured);
  tabs switch stages (AR real-estate stage shows new copy + listing mock +
  demo CTA); demo widget opens from the Solutions stage CTA AND the
  comparison CTA; sign-in → /login → demo login → dashboard renders; zero
  page errors (dev.log ECONNRESET entries are headless-client abort noise).
- VLM design review (3 passes): full-page blank-band claims were the Reveal
  entrance animation (opacity:0 pre-scroll), disproven by DOM content checks;
  natural-scale section reviews: pricing "ship-ready", FAQ/Solutions
  stylistic-only notes; dark mode full pass: **CLEAN**. The one real defect
  VLM surfaced (tabs row edge-clipping) was measured, fixed, and re-measured.
- Production serving restored (watchdog-managed standalone artifact); the
  next platform publish picks the changes up (same as ISSUE-111 D18b/D23).
