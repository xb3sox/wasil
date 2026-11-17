# Relluma — Landing Page, Design & Marketing Architecture

**Version:** 1.0.0  
**Date:** 2026-11-05  
**Scope:** Public Marketing Site, Brand Positioning, Hero Conversion Engine, Pricing & SEO  
**Status:** PROPOSED — pricing, copy, and claims provisional pending legal, brand, and pricing review

---

## 1. Positioning, Value Proposition & Messaging Hierarchy

Relluma positions itself as a **Customer AI Operations Platform**, differentiating sharply from generic wrappers and brittle chatbots.

| Level               | Messaging Copy                                                                                                                              | Core Objective                                                |
| :------------------ | :------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------ |
| **Headline (Hero)** | **Every conversation, resolved.**                                                                                                           | Immediate statement of business outcome.                      |
| **Subheadline**     | Build, ground, test, and operate AI agents that answer from verified knowledge, cite every assertion, and escalate smoothly to human teams. | Clarifies category, grounding principle, and safety controls. |
| **Primary CTA**     | **Test in Sandbox — Free** (No credit card required)                                                                                        | Low-friction product-led activation.                          |
| **Secondary CTA**   | **Watch 2-Min Guided Tour**                                                                                                                 | Educates visual and enterprise buyers.                        |
| **Trust Subtitle**  | Grounded in your documents. Answers cite their sources. (Privacy/compliance wording only after legal review — UNVERIFIED.)                  | Alleviates enterprise compliance anxiety upfront.             |

---

## 2. Landing Page Section Architecture (Information Blueprint)

The marketing homepage (`apps/web/src/app/[locale]/(marketing)/page.tsx`) uses a conversion-focused narrative:

```
┌────────────────────────────────────────────────────────────────────────┐
│ 1. Navigation Bar (Brand, Platform, Solutions, Pricing, Docs, Sign In) │
├────────────────────────────────────────────────────────────────────────┤
│ 2. Hero Section with Interactive Sandbox Demo                          │
│    - Left: Headline, Value Prop, CTA Buttons, Trust Badges             │
│    - Right: Interactive Live Agent Preview with Real Citation Drawers  │
├────────────────────────────────────────────────────────────────────────┤
│ 3. Social Proof & Integration Ecosystem                                │
│    - "Grounds knowledge from your existing stack"                      │
│    - PDF, S3, Notion, Zendesk, Chatwoot, Stripe                        │
├────────────────────────────────────────────────────────────────────────┤
│ 4. The 5 Operations Pillars (Bento Grid)                               │
│    1. Connect & Ingest  2. Verified Citations  3. Pre-Release Testing   │
│    4. Chatwoot Escalation  5. Real-Time Token & Cost Analytics         │
├────────────────────────────────────────────────────────────────────────┤
│ 5. "Hallucination vs. Relluma" Side-by-Side Proof                      │
│    - Generic AI: Fabricates false return policy (Red / Warning)        │
│    - Relluma: Cites exact clause [1] & refuses out-of-domain queries   │
├────────────────────────────────────────────────────────────────────────┤
│ 6. Interactive ROI & Cost Calculator                                   │
│    - Slider: Monthly customer conversations (1k to 100k)               │
│    - Real-time output: Hours saved, resolution rate, token spend in $  │
├────────────────────────────────────────────────────────────────────────┤
│ 7. Transparent Pricing Matrix (Starter / Pro / Enterprise)             │
│    - Message quotas, seat limits, custom branding, Chatwoot sync       │
├────────────────────────────────────────────────────────────────────────┤
│ 8. Enterprise Trust, Security & Compliance Strip                       │
│    - Tenant isolation, PII masking (no certification claims until audited)│
├────────────────────────────────────────────────────────────────────────┤
│ 9. Frequently Asked Questions (FAQ) with Search                        │
├────────────────────────────────────────────────────────────────────────┤
│ 10. Final High-Conversion CTA Banner & Footer                          │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Interactive Hero Component: The Live Grounding Sandbox

Instead of a static mockup image, the hero embeds a functional, client-side demo (`apps/web/src/modules/marketing/ai-demo.tsx`):

1. **Preset Question Buttons:**
   - _"What is your refund window?"_
   - _"How do I escalate to a live agent?"_
   - _"What is your pricing?"_
2. **Interactive Stream:**
   - Streams grounded text token-by-token.
   - Highlights clickable inline citations (`[1]`, `[2]`).
3. **Inspect Drawer (The "Aha!" Moment):**
   - Clicking a citation opens a floating inspection drawer showing the exact PDF excerpt, page number, and similarity score.
   - Demonstrates Relluma's transparent verification model in under 10 seconds.

---

## 4. Visual Design Language & Marketing Tokens

Extends `@workspace/ui-web` using the brand palette in [`docs/BRAND.md`](file:///d:/Projects/Development/Projects/relluma/docs/BRAND.md):

- **Background Canvas:** Deep, subtle dark/light contrast (`--color-cloud: #f7f8fc` in light; `--color-midnight: #0b0f19` in dark mode).
- **Brand Accent:** High-contrast Iris (`#6757e8`) for primary CTAs and interactive focus rings.
- **Verification Accent:** Aurora Teal (`#2ec5a7`) used exclusively for grounded confidence badges and verified citations.
- **Micro-Interactions:** Subtle border glow on hover; spring animations for modal drawers; zero jarring layout shifts.
- **Typography:** `Manrope` for bold, accessible display headlines; `Inter` for crisp feature copy; `IBM Plex Mono` for token counts and citation badges.

---

## 5. Pricing Page & Plan Tier Strategy

Defined in `apps/web/src/app/[locale]/(marketing)/pricing/page.tsx`:

| Tier             | Price / Month         | Message Quota       | Storage / Sources       | Key Capabilities & Limits                                                 |
| :--------------- | :-------------------- | :------------------ | :---------------------- | :------------------------------------------------------------------------ |
| **Free Sandbox** | **$0** (Free forever) | 100 messages/mo     | 1 agent, 10MB PDF       | Dashboard playground, basic widget, "Powered by Relluma" badge.           |
| **Starter**      | **$29** / mo          | 2,000 messages/mo   | 2 agents, 50MB storage  | Website widget, domain allowlisting, lead capture forms.                  |
| **Pro**          | **$99** / mo          | 10,000 messages/mo  | 5 agents, 250MB storage | **Chatwoot live escalation**, whitelabeling (remove badge), analytics.    |
| **Enterprise**   | **Custom**            | 50,000+ messages/mo | Unlimited agents & GBs  | Dedicated Qdrant partition, custom SLAs, SAML SSO, Saudi PDPL audit logs. |

---

## 6. Trust, Security & Compliance Marketing

B2B buyers reject generative AI unless safety is verifiable. The marketing site features a dedicated **Trust & Security** section:

1. **Data Use Statement:** State only what model-provider contracts verifiably guarantee (e.g., API data not used for training per provider terms). No absolute guarantee wording — UNVERIFIED until provider DPAs are reviewed.
2. **Hard Multi-Tenant Isolation:** Visual diagram illustrating tenant-scoped vector partitioning.
3. **Client-Side PII Masking:** Demonstrates credit card and phone number scrubbing before storage.
4. **Regulatory Readiness:** No GDPR / PDPL / SOC 2 badges or "compliant" wording until legal review and (for SOC 2) a completed audit. Until then: "Designed with privacy controls" only.

---

## 7. Global SEO, Metadata & Localization (English & Arabic RTL)

- **Next.js 16.4 Metadata:** Dynamic localized OpenGraph images, Twitter cards, and semantic `SoftwareApplication` JSON-LD schemas.
- **Bilingual MENA / GCC Expansion:**
  - Full RTL layout support (`dir="rtl"`) powered by TurboStarter i18n (`@workspace/i18n`).
  - Native Arabic typography via Google Fonts (`IBM Plex Sans Arabic` / `Cairo`).
  - Localized marketing copy avoiding direct word-for-word translation in favor of natural regional business tone.

---

## 8. Marketing-to-Product Activation Hook

To maximize conversion rate from visitor to active tenant:

1. Visitor types test question in landing page hero sandbox.
2. System displays grounded answer + citation.
3. Call-to-action pops inside the sandbox: _"Want this on your website? Connect your PDF and embed in 60 seconds."_
4. One-click Google / GitHub OAuth immediately opens the dashboard with the demo agent pre-staged in the user's workspace.
