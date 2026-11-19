---
name: "Global positioning + landing polish — world-ready, not single-market"
id: "ISSUE-117"
labels: ["epic:marketing", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-113"]
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-117 — Global positioning: de-bound from a single market + CRO polish

> **Status: CLOSED** — user directive (AR): act as a world-class UX/UI,
> Frontend, QA, content, marketing, CRO, motion, and localization team;
> audit the whole site against global + Arab competitors; fix findings.
> Direction: a GLOBAL product that starts in Saudi, expands to the Arab
> world, then internationally — identity/content must not be bounded to one
> market. Constraints: keep approved identity, no fabricated
> testimonials/numbers/features, no unnecessary complexity.

## Changes (all bilingual lockstep, i18n parity 1662=1662 preserved)

- **De-market-bound the identity** (7 key pairs): heroBadge
  "سعودية أولًا 🇸🇦"/"Saudi-first 🇸🇦" → "من السعودية إلى العالم 🌍"/"From
  Saudi Arabia to the world 🌍" (trajectory, not bound); heroTitle2 "لمسة
  سعودية"/"Saudi touch" → "بالعربية الفصحى والإنجليزية"/"in Arabic &
  English"; metaDescription "منصة سعودية أولًا"/"Saudi-first platform" →
  market-neutral agent description; trustPricing dropped "بالريال"/"SAR";
  cmpS2W "اشتراك شهري بالريال"/"Flat monthly SAR" → "بحدود واضحة"/"Flat
  monthly plans"; faqQ1 narrowed "اللهجة السعودية"/"Saudi dialect" →
  "اللهجات العربية"/"Arabic dialects" (answer already said
  الفصحى والعربية الشائعة); showWidgetQ/A mada question → universal
  payment-methods Q&A. heroUrlPill "yourstore.sa" → "yourstore.com".
  KEPT (deliberate): footerRights "صُنع في السعودية"/"Made in Saudi
  Arabia" (origin fact, not a market bound), hero chat Riyadh/SAR sample
  (demonstrates Arabic capability — concrete beats abstract),
  billing-currency SAR on pricing (factual; ops-dict mada note stays in
  the app where it belongs).
- **Hero demo emphasized (priority 1)**: ctaDemo "جرّب الوكيل"/"Try the
  agent" → "جرّب الوكيل مباشرة"/"Try the live agent" — signals a REAL
  interactive agent (public-demo sandbox), not a video/gated tour. CTA
  still opens the live widget (verified in browser).
- **Adjacent-duplicate kill (priority 2)**: hero trust chips swapped
  [trustReady, trustBilingual, trustNoCode] → [trustNoCard, trustNoCode,
  trustTrial] — the old trio repeated the facts band DIRECTLY below
  (fact1 "5 دقائق" = trustReady, fact3 "عربي+إنجليزي" = trustBilingual),
  a direct no-duplicate-adjacency violation. New trio = canonical SaaS
  objection set (price-to-try / skill / cost); FinalCta's no-card repeat
  is a far-bottom funnel bookend, not adjacency.
- **Professional fusha smoothing (priority 3)**: 3 illustrative persona
  quotes de-colloquialized (صار/يشتغل → أصبح/يتفرغ؛ يجاوب بالعربي → يجيب
  بالعربية؛ سلس → يتم بسلاسة). Hero chat colloquial input KEPT — it
  demonstrates dialect understanding (product feature demo, not copy).
- **Payments copy single-sourced globally (priority 7)**:
  pricingPayNote "مزود مدفوعات سعودي — قريبًا"/"Saudi payment provider —
  coming soon" → "الدفع الإلكتروني قريبًا"/"Online payments coming soon"
  — now agrees with showBilling (Stripe) and stays honest on timing; the
  Saudi PSP (mada) plan remains documented in the app's billing notes
  (ops dict), off the marketing surface.

## Verification

- `bun run verify` → 392 passed / 2 todo = baseline; `i18n:check` →
  1662 = 1662; lint 0 errors, tsc clean (pre-commit gate).
- Browser (agent-browser, live :3000): AR + EN — new badge/H1/chips/CTA
  render; FAQ, pricing note, showcase payment Q&A, url pill, comparison
  cell all show new copy; zero horizontal overflow at 375/768/1440 both
  locales; badge single-line (20px) at 375 + 1440 EN (longest string);
  demo golden path — "Try the live agent" opens the widget, Wasil Agent
  panel visible (y=272); zero page errors, zero console errors. Evidence:
  `audit/issue-117-{ar-1440,ar-375,en-1440}.png`.

## Notes

- Competitor benchmarking was NOT redone this pass — ISSUE-108's 16-search
  research (SaaS/AI-CS/Gulf platforms) still stands; this pass applies a
  global-positioning lens on top of that structure.
- Currency display stays SAR (the honest billing currency today); no
  multi-currency UI added — that's a real product decision needing real
  pricing data, not marketing copy (avoided per "no unnecessary
  complexity").
