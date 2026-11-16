---
name: "Public website redesign: research → design system → section spine → waves"
id: "ISSUE-104"
labels: ["epic:ux-redesign", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-103"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-104 — Public website redesign (world-class SaaS marketing pass)

## Overview
User mission: transform the entire public-facing website into a premium SaaS
experience, research-first, with documented decisions, full section coverage,
browser validation. Executed as orchestrator + 2 research agents + 4
implementation waves (disjoint file ownership) + validation wave.

## Research (UX-RESEARCH.md, repo root)
- 2 parallel read-only audits: marketing-surface inventory + product-fact
  mining (every claim file:line-cited); competitor scan via web search (Wati /
  Chatbase / Botpress + 2025-26 SaaS conventions).
- Facts vs assumptions strictly separated; persona set constructed from demo
  seed + RBAC (labeled, not fabricated research); must-not-overclaim matrix
  (WhatsApp sandbox ISSUE-030, Stripe-ready ISSUE-027, ZATCA ISSUE-028, PDPL
  ISSUE-029, illustrative testimonials, no invented stats).

## Design (DESIGN-DECISIONS.md, repo root)
- Direction "Grounded Premium": amplify teal/paper brand; Stripe/Linear/Vercel/
  Supabase as references, not templates.
- New section spine (convention-backed journey): Hero → ProofBand (merged
  FactsBand+TrustStrip) → Features bento v2 → HowItWorks (+ mid-page CTA
  strip) → Solutions (+ real template tags) → Showcase (absorbs Capabilities;
  layered widget/WhatsApp/API mock) → Comparison → Pricing → FAQ → FinalCta →
  Footer.
- Page-level ambient-motion budget codified (hero chat demo = the one loop;
  marquee = pausable ticker; aurora = FinalCta-only); RTL law, honesty law,
  i18n parity restated as review gates.

## Implementation
- Orchestrator pre-wave: 13 new dict keys (AR+EN, parity-tested), shared
  primitives (StatTile, GlyphStep, SectionHead align="start"), `.feature-ring`
  gradient-border utility, app-router `robots.ts`/`sitemap.ts` honoring
  NEXT_PUBLIC_SITE_URL (static public/ files removed), landing.tsx re-spine.
- W1 hero (AR-safe display scale branch; chips 5→3 killing the documented
  FactsBand redundancy) + proof-band.tsx (StatTile grid + persona marquee
  with pause control + disclosure).
- W2 features bento v2 (feature-ring show tiles, gradient chart, honest
  sample captions text-xs) + how-it-works (GlyphStep rail + conversion strip
  with real `/login?mode=signup` CTA) + solutions (template badges from
  agent-templates.ts, conversation-card bubbles).
- W3 showcase.tsx (channel rows w/ sandbox disclosure verbatim, security
  chips, layered widget/WhatsApp/API mock — static, RTL-mirrored, honest
  endpoint shapes) + comparison polish (hover tint, Sparkles header, padding
  harmonization to the 6xl/28 rhythm).
- W4 site-header real anchor navigation (plain-click smooth-scroll + focus
  handoff; middle/cmd-click native deep link; scroll-spy/hide/compress
  preserved) + pricing (segmented toggle, honest note unconditional,
  price typography) + FAQ (Help Center secondary CTA) + final-cta scale-up +
  footer (anchors, TILE mini-CTA, bg-muted/30).
- Retired: facts-band.tsx, trust-strip.tsx, capabilities.tsx.

## Evidence
- `bun run verify` exit 0 (lint 0E/20W, tsc 0, 362 passed / 2 todo) — same
  baseline as ISSUE-103; i18n parity + seo-jsonld pins green throughout.
- Browser matrix (agent-browser): AR-RTL light + EN-LTR dark × 1440/390 —
  hero, proof band, bento, mechanism + CTA strip, verticals, showcase,
  comparison, pricing, FAQ interaction, final, footer, /login; anchor click →
  scroll + `document.activeElement.id === "pricing"` focus handoff verified;
  390px `scrollWidth` NO-OVERFLOW; WhatsApp sandbox language rendered
  verbatim; zero app-level console errors (transient RSC fallbacks from a
  watchdog restart window only).
- Honest residuals: comparison section keeps its h-12 CTA pair (deliberate);
  marquee star ratings are part of the disclosed illustrative quotes;
  `landing.trustAria` now unreferenced (parity kept).

## Done when
- [x] Research documented (UX-RESEARCH.md) · decisions documented
      (DESIGN-DECISIONS.md)
- [x] Every public section redesigned or harmonized; new spine live
- [x] Verify green · browser matrix green · honesty laws intact

## Verification
- `bun run verify` · browser: / (AR/EN × light/dark × 1440/390) + /login
