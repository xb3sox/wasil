---
name: "Full website audit, gap analysis & fix — world-class quality pass (user-directed)"
id: "ISSUE-109"
labels: ["epic:marketing", "epic:ux", "production-grade", "priority:high"]
depends_on: ["ISSUE-108"]
assignees: ["agent", "human"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-109 — Full audit → gap analysis → fix: world-class quality pass

> **Directive (2026-11-18, verbatim intent):** "Full Website Audit, Gap
> Analysis & Fix — World-Class Quality. Act as a world-class SaaS design
> director, UX expert, conversion strategist and senior frontend engineer.
> Thoroughly review the existing marketing website, identify every
> meaningful weakness, and FIX the issues directly in the codebase. Do not
> just provide a report. Take ownership of the improvements." Priorities
> P0–P3; benchmark against Linear / Stripe / Apple / Vercel / Intercom
> principles (not copied designs); visual QA with screenshots; final
> verification; work with subagents; do not stop until finished; no
> assumptions — evidence only.

## Scope

The public marketing surface rendered at `/` (header, hero, all sections,
footer) plus its supporting surfaces: `/login` auth view, legal pages,
SEO/JSON-LD, i18n AR/EN dictionaries, marketing metadata. Console/app
views are OUT OF SCOPE (ISSUE-107 Phases 2–3 remain behind the approval
gate).

## Ground rules (inherited, non-negotiable)

- **Honesty law:** no invented features, statistics, testimonials or
  integrations. All trust claims keep their existing disclosures.
- **Pinned:** hero H1 copy, plan prices/names, WhatsApp sandbox
  disclosure, teal brand (no blue/indigo/purple), 44px touch targets.
- AR/EN lockstep (i18n parity test), RTL logical properties only.
- `bun run verify` must stay ≥ 371 passed / 2 todo; pre-commit hook must
  pass (no --no-verify).
- Production build on :3000 — every source change requires
  `bash .zscripts/build.sh` rebuild before browser verification.

## Phase R — audit (parallel subagents)

- **R1 Code/copy/UX audit** — every marketing component + dicts read
  end-to-end; weaknesses graded P0–P3 with file:line evidence.
- **R2 Visual browser audit** — screenshots AR/EN × light/dark ×
  1440/768/390; console/page errors; CTA + nav interaction checks;
  VLM review of captures.
- **R3 SEO/a11y/performance audit** — metadata, JSON-LD vs rendered FAQ,
  heading hierarchy, focus order, contrast, alt text, reduced motion,
  overflow, Core Web Vitals proxies.

## Phase G — gap analysis

Consolidate R1+R2+R3 into the prioritized gap table below (this file is
the single source of truth). Anything already working well is left alone
("do not redesign things that are already working well without a reason").

## Phase F — fix

Implement P0→P2 (+ cheap P3) directly in the codebase, in small
verifiable increments. Re-run visual QA loop after each wave until clean.

## Done when

- [ ] Gap table complete with evidence for every finding
- [ ] All P0/P1/P2 fixes implemented and visually verified
- [ ] AR/EN × light/dark × 1440/768/390 all clean, zero console/page errors
- [ ] Every CTA, nav link, locale/theme toggle, FAQ interaction tested
- [ ] `bun run verify` ≥ 371/2, `bun run i18n:check` parity, lint/tsc clean
- [ ] JSON-LD mirrors rendered FAQ; heading hierarchy sound
- [ ] Committed through the pre-commit hook; mission stamp advanced
- [ ] Final report delivered (fixed / improved / unresolved / approval asks)

## Verification

`bun run verify` · `bun run i18n:check` · `bash .zscripts/build.sh` +
browser E2E with screenshot evidence in `audit/issue-109-*.png`

---

## Gap table (filled during Phase G)

Consolidated from R1 (code/copy audit), R2 (live browser + VLM), R3 (SEO/a11y/perf).
All P0 + P1 + P2 and the cheap P3s are in scope for this cycle; deferred items
are marked with the reason. Evidence lives in the audit agents' reports; key
claims re-verified by the orchestrator (nav clipping measured live in both
locales; locale persistence read in i18n/index.tsx; bundle graph read in
app-root.tsx; marquee/close-label/dict-server-safety verified by rg).

| ID | Pri | Finding | Fix decision | Status |
|----|-----|---------|--------------|--------|
| A1-01 | P0 | Header CTA clipped 44px (AR) / 66px (EN) at 768px; 0 margin at 834 — nav renders from `md` but needs ~860px | Nav + hamburger flip `md`→`lg`; `whitespace-nowrap` on nav links | DONE |
| A1-02 | P1 | cmpRow3Wasil "WhatsApp from day one" contradicts sandbox disclosure | Honest rewrite (website day-one + guided WhatsApp sandbox) | DONE |
| A1-03 | P1 | showBilling "Stripe-ready" contradicts pricingNote "payments coming soon" | One canonical payments sentence on both surfaces | DONE |
| A1-04 | P1 | Annual billing toggle is presentational-only (dark-pattern shape) | Retire toggle; static annual line + sales contact; delete 5 dead keys | DONE |
| A1-05 | P1 | EN testiTitle "on Wasil" + trustNote "we serve" imply customers | Honest rewrite (AR already clean); keep disclosure | DONE |
| A1-06 | P1 | Inverted/un-native Arabic: fact3Label, howSub, solRealtorQ, faqA1 | Native rewrites (dict only) | DONE |
| A2-01 | P1 | Cookie vs localStorage locale conflict → mixed-language page (SSR=cookie, hydration flips to LS) | Cookie is authoritative; LS adopted only when cookie absent; LS re-synced otherwise | DONE |
| A3-01/02/04 | P1 | /help + /legal/* canonicalize to "/", inherit landing og:title/url, no descriptions | Cookie-aware generateMetadata per route (canonical, og, description) | DONE |
| A3-07/A2-04 | P1 | gradient-text midstop 2.33:1 light mode (p90 3.02:1) | Darken midstop mix 55%→72% primary (≥3:1 large text) | DONE |
| A3-12 | P1 | Landing ships dashboard app: ~706KB gzip / 24 chunks | Split AppGate into own module + next/dynamic (loading = existing FullScreenLoader) | DONE |
| A1-07 | P2 | Bento typing-dots infinite loop breaks one-ambient-motion law | Static dots (hero keeps the one loop) | DONE |
| A1-08 | P2 | Demo-widget fallback → sign-in mode; logic duplicated hero/final-cta | Shared `openDemoWidget` in shared.tsx; fallback → signup | DONE |
| A1-09/A2-05 | P2 | Lang toggle 28px touch target | h-11 mobile (sm:h-9) matching theme/hamburger pattern | DONE |
| A1-11 | P2 | gradient-text invisible under forced-colors | `@media (forced-colors)` override | DONE |
| A1-12 | P2 | how-it-works + footer CTAs full page reload | next/link | DONE |
| A1-13 | P2 | solutionsSub "real examples" (honesty law) | "Practical examples" | DONE |
| A1-14 | P2 | Missing "no credit card" trust chip (structurally true) | 4th hero chip + TRIAL card line | DONE |
| A1-15 | P2 | Double hairline proof-band/features seam | One border owner (drop features' border-t) | DONE |
| A1-16 | P2 | EN 2-3 vs 2–3; عربي/إنجليزي vs عربي + إنجليزي; realtor Q missing ريال | Unify (EN en-dash; AR "+" notation; مليونين) | DONE |
| A2-02 | P2 | Stale `<title>` after client locale switch | setLang → router.refresh() (server metadata re-render) | DONE |
| A2-03 | P2 | Reveal opacity-0 invisible in print/PDF captures | `data-reveal` + print CSS override | DONE |
| A3-08 | P2 | Login aside micro-copy 3.67:1 | /70 → /85 | DONE |
| A3-09/A2-06 | P2 | GlyphStep "/ 4" 3.04:1 | full muted-foreground | DONE |
| A3-10 | P2 | Sheet/Dialog close hardcoded English "Close" | Consume existing useCloseLabel bridge | DONE |
| A3-13 | P2 | Whole landing client components | DEFER — architectural; A3-12 captures the bulk of the win | — |
| A3-14 | P2 | 11 woff2 start at ~137ms, no preload | Drop unused Plex 300 weight (verified unused); preload = fragile, deferred | DONE (weight dropped; preload deferred) |
| A1-17 | P3 | Testimonials py-24 vs page rhythm py-28 | md:py-28 | DONE |
| A1-18 | P3 | Dead marquee component + CSS | Delete (zero importers, verified) | DONE |
| A1-19 | P3 | SEO mirrors: layout META, FAQ_KEYS duplication | Dict-derived META keys + shared FAQ_KEYS export | DONE |
| A1-20 | P3 | prefersReducedMotion triplicated | Single export in shared.tsx | DONE |
| A1-21 | P3 | legal-page text-[15px] off-token | text-base leading-loose | DONE |
| A1-22 | P3 | login-view brand "Wasil AI" in AR | t("brand") | DONE |
| A1-23 | P3 | AR title brand ×2 + JSON-LD 0-price TRIAL Offer | Single-brand title (dict-driven); offers = paid plans only + test update | DONE |
| A1-24 | P3 | Comparison mobile: row labels scroll away | Sticky start column | DONE |
| A1-25 | P3 | Programmatic section focus invisible | Quiet focus ring via global CSS | DONE |
| A1-26 | P3 | FAQ questions text-sm | text-base | DONE |
| A1-27 | P3 | cmpSummary hollow n-of-n stat | Honest non-numeric close | DONE |
| A1-28 | P3 | "ابدأ مجانًا" ×5 monotony | Vary comparison CTA (cmpCta) | DONE |
| A1-29 | P3 | Customer-bubble grammars + lang-toggle label inconsistency | Unify (bordered bg-card; target-specific label) | DONE |
| A2-06 | P3 | = A3-09 | — | DONE |
| A2-07 | P3 | Pricing CTA hierarchy (free tier weakest) | KEEP — deliberate emphasis strategy, defensible | — |
| A2-08 | P3 | "dev server" report | REFUTED by orchestrator: hashed chunks + no dev markers on :3000 | — |
| A2-09 | P3 | EN locale keeps Plex Arabic as primary Latin face | [lang="en"] font-stack override (Inter first, Plex fallback) | DONE |
| A2-10 | P3 | Nav smooth-scroll sets no hash (no deep links) | replaceState hash in scrollToSection | DONE |
| A2-11 | P3 | Login polish: badge contrast, password dots placeholder | Contrast fix; placeholder → wordy hint | DONE |
| A2-12 | P3 | Hero composition nits (badge overhang, echo overlap) | Verify visually in QA; adjust only with evidence | DONE |
| A3-05 | P3 | EN FAQ test coverage (only Q5/Q6 pinned) | Pin all 6 EN pairs | DONE |
| A3-06 | P3 | meta keywords dead signal | Drop | DONE |
| A3-11 | P3 | Footer/legal links ~20px tall | py-1 | DONE |
| A3-15 | P3 | widget.js always loaded | DEFER — needs pending-widget UX, risk > reward this cycle | — |
| A3-03 | P2 | No crawlable EN variant / hreflang (cookie i18n) | DEFER — path-based locales are an architecture change; documented as recommendation | — |

Counts: P0 ×1, P1 ×8, P2 ×15 (2 deferred), P3 ×17 (2 kept/refuted/deferred).

---

## Outcome (implementation complete)

Three parallel audit agents (code/copy, live-browser + VLM, SEO/a11y/perf)
produced 56 findings; every critical claim was re-verified by the
orchestrator before fixing (nav clipping measured live in both locales,
locale-persistence logic read, bundle graph traced, dead code rg-verified —
one audit claim was REFUTED: ":3000 serves a dev build" was wrong, hashed
production chunks confirmed).

### Implemented (46 items DONE)

**P0** — Header nav `md`→`lg` (CTA was clipped 44px AR / 66px EN at 768px;
re-measured post-fix: fully visible both locales, desktop nav fits at 1024).

**Honesty fixes** — WhatsApp comparison row aligned with the sandbox
disclosure; payments copy unified across Showcase + Pricing ("Billing on
Stripe — live payments coming soon"); EN testimonial title/disclosure
de-claimed ("on Wasil"/"we serve"); Solutions "real examples" → "practical
examples"; presentational annual-billing toggle retired (static annual line
+ sales contact, 5 dead keys deleted); JSON-LD offers now paid-plans-only
(no 0-price TRIAL "Free" rich treatment); native Arabic rewrites (fact3Label
VSO order, howSub, solRealtorQ "مليونين", faqA1).

**Correctness** — locale persistence is now cookie-authoritative (LS adopted
only when the cookie is absent; stale LS re-synced; the mixed-language
hydration flip is gone); locale toggle refreshes server metadata (stale
`<title>` fixed); per-route canonical/OG/description for /help + /legal/*
(were canonicalized to "/"); gradient-text midstop 72% mix = 3.2:1 (was
2.33:1, pixel-verified); Sheet/Dialog close labels localized via the
existing bridge; forced-colors + print-reveal CSS guards.

**Performance** — AppGate code-split via next/dynamic (entry JS
706KB → 370KB gzip, −48%; recharts/micromark/TanStack verified out of the
entry; signed-in flow re-verified end-to-end: login → dashboard renders);
StatCard extracted from ui-bits (its recharts import was dragging charts
into the landing via marketing's IconChip edge); unused Plex 300 weight
dropped; keywords meta dropped.

**UX/polish** — lang toggle 44px touch target; nav hash deep-links
(replaceState); demo-widget fallback → signup intent + shared helper;
next/link for the two full-reload CTAs; "no credit card" hero chip + TRIAL
card line; FAQ questions text-base; comparison sticky row-label column
(border-collapse→border-separate — sticky silently fails under collapsed
borders in Chromium; RTL-verified pinned at 390); typing-dots static in
bento (one-ambient-motion law); double hairline seam fixed; testimonials
rhythm; footer link targets; customer-bubble grammar unified; EN locale
leads with Inter (html[lang="en"] stack override); login brand/contrast/
placeholder fixes; legal body text-base; section focus rings; marquee dead
code deleted; SEO mirrors consolidated (dict-driven META, shared FAQ_KEYS
export); EN FAQ test coverage pinned to all 6 pairs.

### Verification evidence

- `bun run verify`: **371 passed / 2 todo** (baseline) · tsc clean ·
  lint 0 errors (20 pre-existing warnings) · `i18n:check` 1625 = 1625
- `bun run perf:budget`: OK (158.9/190 shared root, 1147.3/1150 total)
- Browser E2E (production build): AR/EN × light/dark × 1440/768/390 —
  zero horizontal overflow, zero page errors, clean console; P0 re-measured
  fixed; locale-conflict scenario (cookie=en + LS=ar) renders consistently
  EN with LS re-synced; locale toggle updates `<title>`; FAQ accordion
  opens; mobile menu flush-right full-height; login → dashboard flow works
  through the dynamic AppGate chunk; hero chat demo animates; JSON-LD
  carries 3 paid offers + 6 FAQs; /help + /legal/* canonicals correct
- VLM full-page review: AR 9/10, EN 9.5/10 — "no broken layout, no
  clipping, no RTL errors detected" (residual nitpicks are pinned-copy or
  documented design intent; three VLM defect claims were refuted by direct
  DOM/pixel measurement)
- Screenshots: `audit/issue-109-*.png` (6 captures)

### Deferred (with reasons, for a future cycle)

- A3-13 server-component conversion of static sections (architectural)
- A3-03 path-based locales + hreflang (AR-first launch acceptable)
- A3-15 idle-defer of widget.js (needs pending-widget UX)
- A3-14 font preloading (fragile against next/font hashing)
- A2-12 hero echo overhang micro-tuning (VLM: "looks intentional")
