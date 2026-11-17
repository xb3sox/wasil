# Relluma — Brand & Design System Guide

**Version:** 1.0.0-draft  
**Date:** 2026-11-05  
**Status:** Provisional Brand Guidelines

---

> [!WARNING]
> **Provisional Brand Clearance Notice**  
> The brand name **Relluma**, pronunciation _reh-LOO-ma_, category descriptor, tagline, provisional logo, color palette, and domain references are provisional. They remain subject to professional trademark clearance, legal validation, domain acquisition, app store clearance, and social handle verification in all target operating jurisdictions. Do not file trademarks or commit to commercial publication prior to qualified legal review.

---

## 1. Brand Identity & Positioning

- **Name:** Relluma
- **Pronunciation:** reh-LOO-ma
- **Category:** Customer AI Operations Platform
- **Tagline:** Every conversation, resolved.
- **Descriptor:** Build and operate AI agents that answer, act, and improve.
- **Positioning:** Relluma turns approved business knowledge and connected systems into reliable customer conversations and controlled outcomes. It unifies grounded answers, pre-publication testing, controlled actions, human escalation, and operational analytics in one governed workspace.

---

## 2. Brand Principles & Voice

### 2.1 Principles

1. **Clarity:** Unambiguous language, intuitive controls, transparent sources.
2. **Control:** Operators govern what agents know, how they act, and when humans intervene.
3. **Resolution:** Every feature exists to help resolve customer intent accurately.
4. **Trust:** Absolute refusal to hallucinate. Clear admissions of ignorance over fabricated claims.
5. **Learning:** Continuous improvement driven by customer feedback and unresolved questions.

### 2.2 Voice & Tone Rules

- **Direct, Calm, and Reassuring:** Speak with quiet technical competence.
- **Confident but Never Absolute:** Acknowledge probability and grounding bounds.
- **Clear over Clever:** Avoid buzzwords.

| Preferred Language                                    | Prohibited Buzzwords                         |
| :---------------------------------------------------- | :------------------------------------------- |
| "Connect a knowledge source"                          | "Magic auto-learning"                        |
| "Test your agent in the playground"                   | "Revolutionary autonomous intelligence"      |
| "Review release before publishing"                    | "Guaranteed 100% accurate AI"                |
| "I could not verify that from the available sources." | "I am an all-knowing artificial brain"       |
| "Human approval is required to continue."             | "Seamless full autonomy without supervision" |

---

## 3. Visual Design System & Palette

Relluma extends TurboStarter Core's `@workspace/ui-web` Tailwind CSS v4 design system. The provisional palette balances calm authority with focused clarity:

### 3.1 Provisional Color Tokens

```css
:root {
  /* Core Neutrals */
  --color-midnight: #111827; /* Primary dark neutral / typography */
  --color-slate: #667085; /* Secondary text / captions */
  --color-mist: #e8eaf2; /* Borders & subtle dividers */
  --color-cloud: #f7f8fc; /* Background canvas */
  --color-white: #ffffff; /* Surface cards & modals */

  /* Brand Accents */
  --color-iris: #6757e8; /* Primary brand / interactive actions */
  --color-iris-dark: #4c3cc9; /* Hover / active state */
  --color-aurora: #2ec5a7; /* Success / resolved / high confidence */
  --color-sky: #3b82f6; /* Information / citation badges */
  --color-amber: #d97706; /* Warning / escalation triggered */
  --color-coral: #dc4c64; /* Error / destructive action */
}
```

### 3.2 Typography Guidelines

- **Headings & Display:** `Manrope` (Clean, geometric, accessible sans-serif).
- **Body & UI Text:** `Inter` (Optimized for high legibility at micro-sizes).
- **Technical Values & Citations:** `IBM Plex Mono` (Exact token counts, IDs, code snippets).
- **Fallback Stack:** `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`.

---

## 4. UI States & Component Patterns

Every interactive component and page in Relluma must explicitly handle all 15 operational states:

1. `Default`
2. `Hover`
3. `Focus` (Visible 2px iris outline)
4. `Active`
5. `Disabled`
6. `Loading / Skeleton`
7. `Empty State` (Actionable guidance)
8. `Success`
9. `Error`
10. `Validation Error` (Inline message)
11. `Permission Denied`
12. `Session Expired`
13. `Offline`
14. `Retry State`
15. `Partial Failure`
