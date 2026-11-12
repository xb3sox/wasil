---
name: "Landing competitive upgrade + Saudi agent templates"
id: "ISSUE-069"
labels: ["epic:growth", "agent-ready", "priority:high", "ux"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-069 — Landing competitive upgrade + Saudi agent templates

## Overview
Mission: make Wasil meaningfully stronger against Chatbase for Saudi businesses.
Research (Chatbase site + pricing + review signals) showed the credible openings:
Chatbase has zero Arabic-first/Saudi positioning, USD credit pricing with add-on
fees (branding $99/mo, auto-recharge), and demos behind signup. Wasil's real
differentiators were already built (SAR flat pricing, Saudi tone, WhatsApp,
shared inbox, live on-page demo) but the landing never stated them, and new
users started the wizard from a blank page.

## Changes
1. **Comparison section** (`#comparison`) — honest category-level table
   (Wasil vs "typical global platforms"): Arabic-first, SAR flat pricing,
   WhatsApp day one, AI+human shared inbox, try-before-signup (the live
   public-demo agent), 5-minute no-code setup. Every Wasil cell is a verified
   platform fact; the others column describes patterns those platforms publish
   on their own sites — no named-competitor claims, no fabricated metrics.
2. **Capabilities band** — channels/capabilities that ship today (website
   widget, WhatsApp Cloud API, public API + webhooks, appointment requests,
   custom API actions, human handoff) and enterprise security fundamentals
   (per-org isolation, roles, audit log, 2FA) — all verified in code before
   publishing (`/api/audit`, totp.ts, org scoping).
3. **Nav + footer anchor** "لماذا واصل / Why Wasil" → `#comparison`; hero
   trust chip "أسعار بالريال بلا مفاجآت / Transparent SAR pricing".
4. **Saudi agent templates** — `src/lib/agent-templates.ts` (5 bilingual
   templates: e-commerce, real estate, clinic, restaurant, professional
   services) wired into wizard step 1 as chips; one tap prefills the business
   description (which becomes the agent's instructions), greeting, purpose,
   and Saudi tone. All fields stay editable.

## Acceptance
- [x] Every claim in the comparison/capabilities copy verified against code
      (plans.ts, /api/audit, totp.ts, widget.js, WhatsApp routes) — no
      fabricated capabilities, metrics, or testimonials.
- [x] AR + EN dictionary parity holds (tests/unit/i18n-parity.test.ts).
- [x] RTL-safe: logical classes only (ms/me/s/ps, grid auto-placement flips);
      desktop AR comparison renders correct column order (browser-verified).
- [x] `bun run lint` 0 errors (5 pre-existing warnings, untouched files).
- [x] `bun run typecheck` exit 0.
- [x] `bun run test` 269/269 (28 files).
- [x] Browser E2E: landing renders in AR (RTL) and EN with both new sections;
      public demo widget still boots; login → agents → wizard → template
      "عقارات" prefills description + greeting, purpose=SALES, tone=SAUDI
      (verified across steps 1/2/4).

## Landed
- `src/components/marketing/sections.tsx` — Comparison + Capabilities.
- `src/components/marketing/landing.tsx` — section order; `site-header.tsx`
  nav; `hero.tsx` trust chip.
- `src/lib/i18n/dicts/marketing.ts` — cmp*/cap*/navCompare/trustPricing AR+EN.
- `src/lib/agent-templates.ts` — new; `src/components/app/agents/agent-wizard.tsx`
  — template chips + applyTemplate; `src/lib/i18n/dicts/agents.ts` —
  templatesLabel/templatesHint AR+EN.

## Residual risks
- Comparison copy is category-level positioning; if a named-competitor table is
  ever wanted, each cell needs per-competitor verification at write time.
- Template instructions are strong defaults, not verified answers — knowledge
  sources still drive accuracy (RAG unchanged).
