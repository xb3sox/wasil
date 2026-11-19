---
name: "Global positioning pass 2 — full-site excellence: fusha, demo coherence, CRO honesty, i18n infra"
id: "ISSUE-118"
labels: ["epic:marketing", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-117"]
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-118 — Global positioning pass 2: expert-team audit → fixes across all 7 priorities

> **Status: CLOSED** — continuation of the user's global-positioning directive
> (ISSUE-117 covered identity de-bounding; this pass is the full-site
> excellence sweep). Method: 3 parallel read-only audit agents (copy AR/EN ·
> pricing/trust/CRO · global-readiness/i18n) → synthesized fix plan mapped to
> the user's 7 priorities → implementation (copy in-house, self-contained
> infra via implementation agent) → full QA. Constraints honored: no
> fabricated testimonials/numbers/features, no unnecessary complexity,
> approved identity preserved.

## Changes

### Priority 1 — Hero + real product demo
- **Hero mock ↔ live-agent coherence**: hero chatA1 said "25 ر.س … فوق 200"
  while the REAL public-demo agent's knowledge says 20 in-city / free over
  300 — the mock lied about the thing the adjacent CTA opens. Aligned chatA1
  (AR+EN) to the agent's actual answers (20 ر.س / 24h / 300).
- **Demo agent de-region-locked (demo.ts + DB re-seed)**: SHIPPING_FAQ said
  "لا نقدم شحنًا دوليًا حاليًا" — the live "try the agent" experience
  answered international-shipping questions with a Saudi-only refusal. Now:
  Gulf shipping 30 SAR (2-3 days), international from 60 SAR (5-10 days),
  free-over-300 covers Kingdom+Gulf; FAQS pairs + the seeded Bahrain
  conversation updated (was a refusal, now a positive grounded answer).
  Demo org row deleted (cascade) → widget self-heal re-seeded everything
  with the new content (verified: 7 sources, international chunks present,
  Bahrain conversation reseeded).
- **bento specimens aligned**: Dammam shipping 25 → 30 SAR (non-Riyadh rate)
  + أكيد → بالتأكيد.

### Priority 2 — Content shortening, repetition cuts
- "5 minutes" rendered on 5 surfaces (facts band, FAQ help card, comparison
  cell, final CTA, login) → cut from comparison (cmpS6W → "إعداد ذاتي بلا
  اجتماعات"/"Self-serve, no setup calls") and final CTA (finalChatA →
  "الآن — على موقعك اليوم"/"Now — live on your site today"). Facts band +
  FAQ card + login keep it (scoped, quiet, one line each).
- cmpS2W/faqA4 verbatim AR duplicate ("اشتراك شهري بحدود واضحة") → cmpS2W
  now "اشتراك شهري بلا رصيد" (keeps the anti-credits contrast).
- solEcomA dropped the SAR price (the same mock-answer facts appeared 3×;
  now delivery-time only) — one less SAR instance on the marketing surface.
- faqA6 cut its last redundant sentence (also an honesty fix, below).

### Priority 3 — Fusha + terminology unification
- Dialectal fixes: أكيد ×2 → بالتأكيد; "حلو، أبغى أطلب" → "حسنًا، أريد طلب";
  "تمام!" agent reply → "رائع!"; faqTitle "قبل ما تبدأ" → "قبل أن تبدأ";
  faqQ3 "هل يقدر موظف بشري يتولى" → "هل يستطيع موظف بشري أن يتولى";
  finalTitle "جاهز تخدم" → "جاهز لخدمة".
- Terminology: نشاطك unified (featuresTitle, testiTitle — was أعمالك/نشاطك
  split); floatWhatsapp "وضع التجربة" → "قيد الاعتماد" (the word تجربة
  triple-meant free-trial/sandbox/playground; new label states the actual
  Meta-approval status; showRow2Desc matched).

### Priority 4 — Trust / CTA / pricing honesty
- popularBadge "الأكثر اختيارًا"/"Most popular" → "الموصى به"/"Recommended"
  — the page itself discloses it has no customers (trustNote), so a
  popularity claim was self-contradicting; an editorial pick is honest.
- Comparison row 4 "مقفول بالخطط الوسطى"/"Locked behind mid tiers" →
  "إعداد أعقد وتكلفة أعلى"/"Complex setup, higher cost" — the tier-lock
  claim is false for Intercom/Zendesk-class players (shared inbox is their
  core); complexity/cost is the fair, defensible contrast.
- feature6Title "شفافية كاملة"/"Full transparency" → "شفافية
  الاستخدام"/"Usage transparency" (what it actually is). capSecurityTitle
  value softened too (orphaned dict key — never rendered; zero page impact).
- **Unenforced plan claim removed**: FAQ A6 + GROWTH features claimed "lead
  capture + appointments start on Growth" but NO server-side gate exists
  (any plan can enable capture) — the one genuine honesty gap from the
  audit. Dropped from faqA6 (AR+EN) and GROWTH featuresAr/featuresEn.
- **Currency clarity for international visitors**: pricingCurrencyNote
  "الأسعار بالريال السعودي"/"Prices in Saudi Riyal (SAR)" added to the
  pricing footnotes (AR without Latin parenthetical — bidi-safe). Chosen
  over a multi-currency system the billing backend can't honor (ISSUE-117
  note stands).
- Solutions mock cards (listing price / lead phone / booking) now carry the
  shared sampleCaption disclosure ("بيانات تجريبية") — same pattern as
  features/showcase; conversational mocks stay uncaptioned (self-evident,
  aria-labeled).
- login-view langBtn "EN"/"عربي" → "English"/"العربية" (endonym clarity for
  non-Arabic visitors; app shell already used this pattern).
- resetNote "(بتوقيت الرياض)"/"(Riyadh time)" → "(UTC+3)" — equally
  accurate, globally legible.
- trustPricing orphaned key removed from both trees (dead copy since the
  hero chip swap).

### Priority 6 — Global-readiness infra (implementation agent, 10 files)
- `numberLocale()`/`dateLocale()` helpers in lib/format.ts; ~9 duplicated
  inline Intl ternaries centralized (mission-panel ×5, mission-widget,
  ui-bits, billing-view, format internals). Behavior-identical EXCEPT:
  billing EN renewal date now day-first (matches every other EN date); 4
  `ca-gregory` sites left as-is (ar-SA-u-nu-latn resolves to Hijri
  calendar — switching would break every Arabic date; documented in
  format.ts).
- Share-page timestamps: bare "ar" Intl → dateLocale (was rendering
  Arabic-Indic digits ٢:٣٥ — violated the app's Latin-digits standard).
- Phone-PII redaction broadened from Saudi-only regex to layered E.164 +
  national patterns (logger.ts; +1 test).
- **First-visit Accept-Language negotiation** (middleware): no wasil_lang
  cookie + primary tag "en" → same-render EN (request cookie forwarded +
  response cookie set, attributes copied from setLang). Verified live:
  agent-browser (en-US header) got lang="en" dir="ltr" with no AR flash;
  ar/missing/* → Arabic default; existing cookie always wins; /api and
  static paths skipped.
- Chart tooltip default toLocaleString() → "en-US" (Arabic-locale OS
  browsers could render ٠١٢٣ digits; output byte-identical to fmtNumber).
- Known structural items NOT done (deliberate, documented): URL-based
  locale routing (/en + hreflang) for indexable EN SEO — needs a route-
  strategy decision; multi-currency — needs real pricing data; per-org
  timezone threading — DB column exists, chat-engine already honors it.
  All recorded here as the honest global-expansion backlog.

## Verification

- `bun run verify` → **393 passed / 2 todo** (baseline 392 + 1 new logger
  test); `i18n:check` → **1662 = 1662** (−1 trustPricing, +1
  pricingCurrencyNote); lint 0 errors; tsc clean; pre-commit gate green.
- Demo re-seed verified in DB (agent ACTIVE, 7 sources, international
  chunks, Bahrain conversation) AND live: widget Q&A "هل عندكم توصيل
  للبحرين؟" → grounded cited answer "نعم، نوصل للبحرين… 30 ريالًا… 2-3
  أيام" (sources chip: سياسة الشحن والتوصيل); "كم سعر الشحن داخل الرياض؟"
  → "20 ريالًا" — matches the hero mock exactly.
- Browser QA (agent-browser): AR+EN full-copy assertion suites all green
  (فصحى fixes, dedupes, badge, currency note, comparison cells, FAQ A6,
  langBtn, captions); zero أكيد/حلو-أبغى remnants; language toggle both
  directions; EN negotiation via header; overflow CLEAN at 375/768/1440
  (AR) + 1440 (EN); footer natural-push OK; zero page errors, zero console
  errors. Evidence: `audit/issue-118-{landing-ar-1440,landing-ar-768,
  landing-ar-375,landing-en-1440,pricing-ar-1440,demo-widget-ar-375}.png`.

## Notes

- ISSUE-117's kept-items stand: Made-in-Saudi footer (origin fact), SAR
  billing display, Saudi demo-store identity (concrete beats abstract) —
  this pass added international REACH to that story instead of erasing
  local color.
- Hijri-vs-Gregorian quirk discovered (pre-existing): billing AR renewal
  date renders Hijri (missing ca-gregory in its locale tag) — flagged for
  a follow-up; not fixed here (behavior-preserving mandate on the infra
  refactor).
