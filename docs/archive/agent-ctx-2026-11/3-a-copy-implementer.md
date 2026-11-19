# 3-a — Copy Implementer (Wasil AI landing overhaul)

Task ID: 3-a · Agent: copy-implementer · Date: 2026-11-19
Scope: EXACT application of reviewed copy rewrites to `src/lib/i18n/dicts/marketing.ts` (sole owner this wave) + 4 component ref fixes. No layouts, no redesigns. Next agents (3-b/3-c styling) own component layout.

## What changed

### marketing.ts (both ar.landing and en.landing, mirrored)
- 53 value rewrites applied exactly as specified (hero badge/title2/sub, chat Q/A/aria, navFaq AR, section titles EN, cmpSub, feature2Title, bentoPermAppts, howStep2-4Desc, solEcomA/solApptDesc, showRow2Desc AR / showRow3Desc, capIsolation/cap2fa EN, pricingTrialHead/pricingEnterprise/pricingSelfServe/pricingEnterpriseCta, faqQ2-Q3/faqA2-A6, footerTagline, testiTitle, trustNote, metaDescription, metaHelpDesc, metaTitle EN).
- 11 keys DELETED in both locales: chartSampleNote, showWaConnect, trustHandoff, pricingNote, feature1Desc..feature6Desc, bentoArQ.
- 5 keys ADDED in both locales: bentoEnReply, specTagAr, specTagEn (all LOCALE-INVARIANT — identical value in ar and en trees, commented as such in the dict), pricingVatNote, pricingPayNote (placed where pricingNote was).
- bentoArReply made LOCALE-INVARIANT (Arabic sentence in both trees).
- Untouched per hard rules: faqQ1/faqA1, trust chips, facts band, cmp cells (except cmpSub), TRUST_QUOTES, FAQ_KEYS, legal*/metaPrivacy* bodies, {n}/{plan} placeholders, AR Western digits + ASCII hyphens.
- Dict counts: AR landing 237 = EN landing 237 keys (was 243 each; net -6 per locale).

### Component ref fixes (Step 2)
- `sections/features.tsx`: 2x chartSampleNote -> sampleCaption (SR text + visible caption); removed the 6 feature{n}Desc <p> tiles-paragraphs (tiles now title + visual); removed the bentoArQ customer bubble (agent reply + composing dots kept). NOTE: bentoEnReply/specTagAr/specTagEn are dict-prep ONLY — they are NOT wired into any component yet; the Arabic tile still renders bentoArReply alone. Wiring is 3-c's call.
- `sections/showcase.tsx`: removed the showWaConnect <p> (WhatsApp card keeps status row + skeleton bars + sampleCaption chip); removed now-unused Link2 import.
- `login-view.tsx`: trustKeys trustHandoff -> landing.capHandoff.
- `sections/pricing.tsx`: pricingNote <p> replaced by one muted <p> rendering pricingVatNote · pricingPayNote (middot separator, aria-hidden span). Styling pass 3-c will polish.

## Verification (all green)
- `bun run i18n:check` -> "i18n-check: OK — 1662 AR keys, 1662 EN keys, parity clean."
- `bunx vitest run tests/unit/i18n-parity.test.ts tests/unit/seo-jsonld.test.ts tests/unit/i18n-numerals.test.ts` -> 3 files, 76 tests, all passed. No test pins any changed literal.
- ESLint on the 5 changed files: exit 0. `tsc --noEmit`: exit 0.
- `curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/` -> 200. Rendered page shows new copy (سعودية أولًا, نتائج، لا مجرد محادثات, تواصل مع المبيعات, الضريبة تظهر عند الدفع, invariant بento specimen) and zero deleted-key strings. dev.log clean.

## Deviations (2, both deliberate)
1. AR faqA6 retains the pre-existing invisible U+200F (RLM) before the leading "14" — bidi safety for a value that starts with a digit; copy otherwise exactly as specified (invisible char, no textual difference).
2. Two comments that named deleted keys were updated in place so they don't mislead: AR/EN showBilling comment now references pricingPayNote (was pricingNote); showcase/features comment lines enumerating removed elements were trimmed. No code/format changes beyond that.

## Notes for next agents
- New unwired dict keys ready for 3-c: landing.bentoEnReply, landing.specTagAr, landing.specTagEn (locale-invariant specimens — do NOT "localize" the ar/en values; they are intentionally identical).
- pricingVatNote/pricingPayNote render as plain muted text in pricing.tsx footnote row — styling pass may restyle as chips.
- login-view trust bullet now uses landing.capHandoff (capability string), not a hero chip.
