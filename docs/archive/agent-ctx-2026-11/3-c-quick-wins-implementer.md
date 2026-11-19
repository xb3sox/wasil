# 3-c — Quick-Wins Implementer (Wasil AI landing overhaul)

Task ID: 3-c · Agent: quick-wins-implementer · Date: 2026-11-19
Scope: EXACTLY 7 owned files (hero, site-header, solutions, pricing, faq, site-footer, testimonials). No dict edits, no shared/proof-band/features/how-it-works/showcase/comparison/final-cta touches. Built on 3-a's copy pass (see 3-a-copy-implementer.md).

## What changed

### hero.tsx
- TRUST_KEYS → exactly 3: trustReady, trustBilingual, trustNoCode (dropped trustTrial/trustNoCard/trustPricing chips; keys untouched). Comment rewritten.
- Chips layout: mobile `grid grid-cols-2 justify-items-center gap-2` with the WIDEST chip (first, trustReady — "On your site in 5 minutes" ≈ 200px, cannot fit a ~159px cell at 375) given `col-span-2` → centered 1-over-2 pyramid, no text wrap, no rag; `sm:flex sm:flex-nowrap sm:justify-center` (single row ≥sm, no 3+1 at 1440); kept `w-fit mx-auto max-w-full lg:mx-0 lg:justify-start` so the glass band still hugs the chips. 3-col rejected: 103px cells < every EN chip width.
- h1: `text-balance` → `text-pretty` (mutually exclusive text-wrap values; both-on is nondeterministic cascade). Chat mock untouched.

### site-header.tsx
- Actions cluster: `gap-1.5` → `gap-1.5 lg:gap-3`.
- Active-nav underline: `h-0.5` → `h-[3px]` (nav span only; reading-progress hairline untouched). Nothing else.

### solutions.tsx
- Stage → `md:grid md:grid-cols-2 md:items-center md:gap-8`. Column A (inline start in BOTH dirs — grid auto-placement, no order utilities): band → h3 → desc → OutcomeChip → CTA (stacked; chip/button w-fit). Column B: mock, `md:flex md:items-center md:justify-center`, `min-h-[220px]` at ALL breakpoints (tab-switch height stability on mobile too); wrapper stays block <md so mobile mocks keep natural flow; mocks get `w-full md:w-auto`.
- Mobile order now band → title → desc → chip → CTA → mock (spec). Tab rail untouched.

### pricing.tsx
- Feature rows: `features.slice(0, 5)` at render (plans.ts untouched; BUSINESS's 6th row "25 team members" confirmed absent from render).
- Merged security-chips block + footnote blocks → ONE `mt-8 border-t border-border/70 pt-6` row: outer `flex flex-col gap-4 sm:flex sm:flex-wrap sm:items-center sm:justify-between`; chips (4 security + Stripe billing Badge) `flex flex-wrap gap-2` inline-start; footnote cluster (annualLine semibold · pricingVatNote · pricingPayNote middot-separated muted · pricingEnterprise + enterprise mailto link) inline-end on sm+. `sm:flex-wrap` added beyond spec — chips (~610px) + footnotes (~380px) cannot share one line below ~1100px; without wrap the row would overflow/squeeze badges.
- capSecurityTitle no longer rendered (spec's single-row merge has no title slot; key stays in dict, both locales — parity intact, no other consumer existed).
- Trial banner: + `dark:bg-primary/10`. Banner, quota strip, GROWTH ring hover, CTAs untouched.

### faq.tsx
- `defaultValue={[FAQ_KEYS[0].q]}` on the Accordion (type="multiple") — faqQ1 ("هل يفهم اللهجة السعودية؟") renders open in SSR. Rest unchanged.

### site-footer.tsx
- Bottom row: + `pb-16` (FAB clearance). Rest untouched.

### testimonials.tsx
- Featured quote: `md:text-xl` → `md:text-2xl`.
- Featured attribution: role/industry promoted from the uppercase sub-line into a Badge next to the name (`variant="outline" h-5 rounded-full bg-card/60 px-2 text-2xs"`, text = `featured.role[lang]` — "صاحب متجر إلكتروني"/"E-commerce store owner", already in TRUST_QUOTES; NO dict keys added). Old sub-line REMOVED to avoid rendering the same string twice in one row.
- Featured card: + `dark:bg-primary/10` on the `bg-primary/[0.04]` tint.

## Verification (all green)
- `curl /` → 200. SSR HTML inspected: exactly 3 hero chips (first with col-span-2), text-pretty on h1, solutions 2-col classes + min-h-[220px], merged pricing row renders annual+VAT·Pay+enterprise+link (all ×1, "تواصل مع المبيعات" ×2 = BUSINESS CTA + enterprise link, correct), 5-feature cap confirmed, capSecurityTitle gone, faqQ1 open (only open item), footer pb-16, featured role Badge + md:text-2xl, dark:bg-primary/10 ×2 (pricing banner + testimonials card).
- `bun run lint` → 0 errors; 20 pre-existing warnings, NONE in owned files.
- `bunx tsc --noEmit` → clean.
- `bun run i18n:check` → OK, 1662 AR = 1662 EN, parity clean.
- `tail -40 dev.log` → only 200s / api-ok lines, no runtime errors.
- RTL audit → no left-*/right-* classes introduced (only pre-existing symmetric `left-1/2 -translate-x-1/2` spotlight + "left-click" prose comments, both untouched).

## Deviations / judgment calls (all reported to orchestrator)
1. hero h1: text-pretty REPLACES text-balance (conflicting text-wrap utilities; "add" read as "use").
2. hero mobile: first chip col-span-2 inside the spec'd grid-cols-2 (widest chip overflows a 159px cell at 375; 3-col rejected — no EN chip fits 103px).
3. pricing merged row: + `sm:flex-wrap` (overflow safety 640–1100px); + `border-border/70` on the border-t (matches the file's hairline grammar); annualLine KEPT in the footnote cluster (unspecified in spec — dropping it would hide the annual-offer info; no other surface renders it).
4. pricing: capSecurityTitle label dropped from render (no slot in the single-row spec); key retained in dict.
5. testimonials: old uppercase role sub-line removed (its string moved into the new Badge — same dict string, no duplication).
6. solutions: min-h-[220px] applies at all breakpoints (spec didn't scope it to md+; mobile tab switches benefit equally); mock centering is md+ only so mobile mock flow is unchanged.

## Notes for next agents
- pricingPayNote AR value is "مزود مدفوعات سعودي — قريبًا" (Saudi payments provider — coming soon); it renders in the merged footnote row.
- No missing dict keys were encountered; nothing needed adding.
