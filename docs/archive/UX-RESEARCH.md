# UX-RESEARCH — Wasil AI Public Website Redesign

> Method: repository evidence (code, dicts, ADRs, tracker, demo seed) + public web
> evidence (competitor/pricing pages, SaaS convention articles, Nov 2026). No user
> interviews, analytics, or session recordings exist in this environment — every
> statement below is labeled **FACT** (evidence cited) or **ASSUMPTION**
> (reasoned hypothesis, unvalidated). Nothing in this document invents user data.

---

## 1. Product & Business Context (FACT unless noted)

**What Wasil AI is.** An Arabic-first, Saudi-market SaaS where SMBs build AI agents
("موظف ذكي" — AI employees) that answer customers on a website chat widget and a
WhatsApp channel: grounded replies from a knowledge base, lead capture, appointment
requests, and human handoff. Evidence: landing dict
`src/lib/i18n/dicts/marketing.ts:31-32`; agent engine
`src/lib/server/chat-engine.ts:65-70`; RAG `src/lib/server/rag.ts:11-13`.

**Console surface (what a paying user gets, per view code).** 6-step agent wizard with
5 Saudi business templates (e-commerce / real-estate / clinic / restaurant /
professional services — `src/lib/agent-templates.ts:40-112`); knowledge sources
(TEXT/URL/FAQ + org-level sharing); WhatsApp channel connect + inbound simulator;
three-pane inbox (takeover / resume-AI / resolve / AI-suggested replies / reply
rating); contacts + leads (CSV export); appointment confirm/reject workflow;
analytics (KPIs, charts, radial gauge); billing (entitlement meters, usage ledger,
ZATCA note); settings (2FA TOTP, 5 RBAC roles, JSON workspace export, typed
delete-all, audit viewer, API keys + webhooks). Evidence:
`src/components/app/shell/nav-config.ts:23-38` + view files §1 of mining report.

**Pricing (real, code-pinned).** TRIAL 0 SAR · STARTER 149 · GROWTH 449 (popular) ·
BUSINESS 999 · ENTERPRISE by quotation — agents 2/3/10/25, messages
100/1k/5k/20k, sources 5/25/100/400 (`src/lib/plans.ts:20-126`). Trial = 14 days,
server-enforced (`src/app/api/auth/register/route.ts:80-83`). Monthly billing only
today; annual toggle is display-only with an honest checkout note
(`marketing.ts:214-218`).

**Market posture.** Saudi-first: Arabic default (`wasil_lang` cookie, AR hero copy),
SAR pricing, Riyadh-anchored billing month (`usage.ts:7-17`), Saudi dialect tone
option, Saudi verticals in templates. Bilingual AR/EN product throughout.

## 2. Hard Honesty Constraints (FACT — must-not-overclaim list)

| Claim area | Reality | Required marketing language |
|---|---|---|
| WhatsApp | Full Cloud API webhook contract implemented fail-closed; live traffic needs Meta app review — ISSUE-030 **open**; demo channel is `WHATSAPP_SIM` | "WhatsApp-ready (sandbox execution until Meta approval)" — never "live WhatsApp" |
| Payments | Stripe sandbox-label; live needs a Saudi PSP (Mada/Apple Pay) — ISSUE-027 **open**; paid plans 503 without provider in prod | "Stripe-ready billing", "sandbox checkout" — no Mada/Apple Pay claims |
| ZATCA e-invoicing | Not implemented — ISSUE-028 **open** | No compliance claims; keep "VAT at checkout, review pending" |
| PDPL | Export/delete/retention machinery exists; certification pending — ISSUE-029 **open**; legal pages carry a draft badge | "Data controls built in", not "PDPL certified" |
| Testimonials | 6 illustrative personas with on-page disclosure (`marketing.ts:563-612`, `trust-strip.tsx:81-97`) | Keep disclosure note adjacent; no fabricated named customers/photos |
| Stats | FactsBand values are textual capability facts ("5 دقائق لإطلاق وكيلك", 24/7, عربي/إنجليزي, 1 نقرة) — no fabricated numerics (facts-band.tsx:26-29) | Keep capability facts; no traction/user counts |

## 3. Personas (CONSTRUCTED from code evidence — not user research)

Sources: demo seed (`src/lib/server/demo.ts:17-388`), RBAC roles
(`team-tab.tsx:29-36`), wizard templates, demo agents. These are evidence-grounded
archetypes for design targeting; validation pending real users (**ASSUMPTION** that
they represent the buyer population).

- **P1 · Abdullah — Owner/Founder, e-commerce (Riyadh perfumes demo org).** Pays the
  bill, wants leads captured and after-hours questions answered without hiring.
  Uses Overview + Analytics; delegates daily ops. Conversion goal: trial signup.
- **P2 · Dr. Noura — Clinic/Workshop operator.** Books appointments through the
  agent (demo agent "ريم — حجز المواعيد"; services = consultation/workshop).
  Cares about the human-handoff promise. Conversion goal: start trial → agent
  template for clinic.
- **P3 · Salem — Support team lead.** Lives in the Inbox; wants AI to absorb
  repetitive questions and escalate with readable reasons. Values RBAC +
  suggest-reply. (5 roles incl. SUPPORT_AGENT/VIEWER imply team buying.)
- **P4 · Khalid — Viewer/Stakeholder (viewer@wasil.ai demo).** Reads analytics
  only; needs trust signals (security, data control) before the owner commits.

**Jobs-to-be-done (FACT-grounded from product):** stop losing after-hours leads;
answer repetitive Arabic questions correctly from business knowledge; book
appointments; keep a human in the loop; see what the AI said and did.

## 4. Customer Journey & Conversion Goals (FACT + ASSUMPTION)

**Journey facts (current code):** visitor lands on `/` (SSR, cookie-driven AR/EN) →
hero CTAs route to `/login` (`landing.tsx:30-33`) → "Start free" preselects signup
(`?mode=signup`) → header anchors scroll to sections with focus handoff
(`shared.tsx:13-25`); a real demo agent (PublicDemoWidget) floats on the landing and
streams live answers — the strongest conversion asset on the page
(`app-root.tsx:151-206`).

**Conversion-goal ASSUMPTIONS** (no analytics exist): primary = free-trial signups;
secondary = demo-agent engagement; tertiary = enterprise mailto
(`sales@wasil.ai`, `pricing.tsx:158-164`). Acting on these goals is safe; their
relative weight is unvalidated.

**Funnel leak identified by structural audit:** the hero → comparison stretch
(FactsBand, TrustStrip, Features, HowItWorks, Solutions ≈ 5 tall sections) contains
**zero** conversion points (`landing.tsx:51-80`); the second ask appears ~5 sections
deep. Fix planned (mid-page CTA after the mechanism story). Also: header nav uses
`<button>`s — sections are not deep-linkable/middle-clickable
(`site-header.tsx:190-211`, footer `site-footer.tsx:60-71`).

## 5. Competitor & Convention Scan (web evidence, Nov 2026)

**Direct/adjacent competitors.**
- **Wati** (WhatsApp Business API SaaS): leads with conversation-to-conversion
  copy and AI qualification; pricing page compares Growth/Pro/Business across
  messaging/automations/analytics/APIs/security; plan price shown ~$119/mo billed
  annually; cost framing splits subscription + messaging charges + add-ons.
- **Chatbase**: positions as "AI agents for customer service, sales, and product
  guidance… for over 10,000 businesses" — a named-scale social proof line.
- **Botpress**: "AI-native customer support platform… takes real action on refunds,
  account updates, multi-step workflows. Never hands complexity back" — action-first
  framing.

**Convention evidence (2025–26 SaaS landing playbooks).** Consensus section order:
hero → pain/transformation → how it works → features → social proof → pricing → FAQ
→ final CTA; repeated across sources surveyed (51-examples roundup; 9-section
playbook; SaaS-hero-structure guide). Two findings worth weighting for Wasil:
specific numbers and named customers outperform vague logo walls ("Specificity
signals honesty"); every high-converting page repeats CTA access across the scroll
(common-elements list). **Wasil's honesty law aligns with the specificity finding —
capability facts and disclosed illustrative quotes are the honest substitute for
traction stats we do not have.**

**Differentiation window (ASSUMPTION from competitor copy):** none of the scanned
global platforms lead with native Arabic/Saudi-dialect experience, SAR pricing, or
Saudi vertical templates — Wasil's strongest honest wedge ("بالعربية فصيحًا وبسعودي
لِبق", Saudi-first badge) stays the headline story.

## 6. Current-Site Audit Summary (FACT citations; issues labeled ASSESSMENT)

Full inventory in the audit working notes (research phase). Key facts: 13 sections in
render order Hero→FactsBand→TrustStrip→Features→HowItWorks→Solutions→Comparison→
Capabilities→Pricing→FAQ→FinalCta→Footer (`landing.tsx:51-80`); consistent grammar
(SectionHead + TILE_SURFACE + Reveal scroll-reveal, `sections/shared.tsx:13-93`);
disciplined motion (framer-motion in exactly 4 marketing files; hero scripted chat
demo is the one ambient moment per ISSUE-082; BorderBeam banned and absent);
strong a11y (skip link, marquee pause control, role="img" chat mock, aria-current
spy); JSON-LD @graph pinned by tests (org/website/software offers/FAQ —
`src/lib/server/seo.ts:37-86`).

**Prioritized issues (ASSESSMENT, evidence-cited):**
1. **Monotone card-grid rhythm** — every section = eyebrow+title → grid of identical
   rounded-2xl cards; no editorial/media break; reads as a well-made template.
2. **Conversion dead zone** — see §4.
3. **Redundant adjacency** — FactsBand repeats hero-chip semantics immediately under
   the hero; bilingual claim appears 4×.
4. **Capabilities section anti-climactic** — chip clouds with no CTA/imagery stall
   momentum between Comparison and Pricing (`landing.tsx:71-73`).
5. **Nav not deep-linkable** — buttons not anchors (§4).
6. **Honesty captions illegible** — `text-3xs` sample-data notes
   (`features.tsx:51`) below readable size.
7. **robots/sitemap hardcoded domain** — static `public/robots.txt`/`sitemap.xml`
   ignore `NEXT_PUBLIC_SITE_URL` (`seo.ts:8-10` expects the sync contract).
8. **Mobile residuals** — hero H1 wraps 3 lines AR on phones (lg documented,
   mobile untested `hero.tsx:99-103`); pricing popular-badge overlap guarded only
   by `pt-3.5` (`pricing.tsx:79-81`).

## 7. Opportunity Map (bridges to DESIGN-DECISIONS.md)

| # | Opportunity | Evidence anchor |
|---|---|---|
| O1 | Re-architect section order into the convention-backed journey: Hero → proof strip → value bento → mechanism → verticals → **product showcase/integrations** (absorbs Capabilities) → comparison → pricing → FAQ → close | §5 conventions + §6.2/6.4 |
| O2 | Merge FactsBand + TrustStrip into one proof zone (stats as big-type tiles + persona marquee), removing hero-adjacent redundancy | §6.3 |
| O3 | Enrich bento with miniature product-UI mockups (SVG/CSS console fragments — citations chat, appointments card, analytics sparkline) for the "show, don't tell" layer | §5 (Botpress action-first), mission brief §4 |
| O4 | Add mid-page conversion point after HowItWorks; keep pricing/final CTAs | §4 funnel leak |
| O5 | Real anchor navigation (header/footer `<a href="#…">`) with scroll-spy retained | §6.5 |
| O6 | Legibility/prominence pass for honesty captions + disclosure notes | §2 + §6.6 |
| O7 | App-router `robots.ts`/`sitemap.ts` honoring env domain | §6.7 |
| O8 | Page-level ambient-motion budget codified (hero chat loop = page's one ambient system; marquee = pausable ticker; aurora = FinalCta-in-view only) | §6 + ISSUE-082 law |
| O9 | Keep + polish the live demo agent, hero spotlight, gradient-text headline (they already match the premium direction) | §6 strengths |

## 8. Explicit Non-Facts (things this research does NOT claim)

- No conversion rates, bounce rates, traffic, or user counts exist anywhere in the
  repo or web evidence — none are asserted.
- Testimonials are disclosed illustrations, not customer quotes.
- Competitor feature comparisons on the current page were written from their
  published sites at dict-authoring time (`marketing.ts:154-155` discloses this);
  this research does not re-verify each cell, and the redesign will not weaken that
  disclosure.
- Persona list is constructed from seed data + RBAC (§3), not interviews.
