---
name: "Help content single-source + accuracy (executes ISSUE-046 items 1+6)"
id: "ISSUE-049"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-048"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-049 (P1) — Help content single-source + accuracy (046 items 1+6)

## Overview
Three hand-maintained FAQ corpora drift independently: `/help` route page (inline
`COPY`, `src/app/help/page.tsx`), in-app HelpView (inline `CATEGORIES`+`COPY`,
`src/components/app/help/help-view.tsx`, ~210 lines bypassing i18n), and the landing FAQ
(already dict-backed via `marketing.ts`). Real drift shipped: help copy says the wizard
has **5 steps** while `agent-wizard.tsx:40` defines **6**; upload copy describes a feature
that is broken until ISSUE-048 lands. This issue single-sources the help content and
executes ISSUE-046 items 1 (help-view i18n migration) + 6 (FAQ duplication).

## Current State & Identified Gap
- `help-view.tsx:26-195` hardcodes bilingual `CATEGORIES`/`COPY` — invisible to any
  parity checker (ISSUE-022's usage checker would flag it).
- `/help` page keeps 8 flat FAQs inline; HelpView keeps 6 categories / 11 FAQs; wording
  differs between the two (e.g. role-permission phrasing).
- 5-vs-6 wizard-step error in both help surfaces (`help/page.tsx:21,62`,
  `help-view.tsx:35,119`).
- `t()` cannot return arrays today (noted in ISSUE-046) — content lives in TS modules.

## Target Files & Path Scope
**Create:**
- `src/lib/help-content.ts` (or `src/lib/i18n/help-content.ts`) — typed bilingual FAQ
  content module: `{ key, ar, en }` structure per category/question/answer; imported by
  both surfaces. NOT part of the deep-merged dict trees (arrays); sits beside them.
**Modify:**
- `src/components/app/help/help-view.tsx` — consume the module; drop ~170 inline lines.
- `src/app/help/page.tsx` — consume the module (same corpus, rendered flat).
- `src/components/marketing/sections.tsx` — landing `Faq` may keep its curated 5-6
  marketing questions from `marketing.ts`; add a comment cross-referencing the module so
  future edits know the canonical home.
**Modify (issues only):**
- `issues/open/046-ux-audit-leftovers.md` — mark items 1+6 executed here (AC checkboxes),
  leaving items 2/4/5 open.
**Do Not Modify:** `agent-wizard.tsx`, dicts' merged trees, `marketing.ts` FAQ keys.

## Implementation Constraints
- Content corrections are limited to factual fixes: 5→6 steps (bilingual), upload copy
  stays (048 makes it true), Developer API copy must keep the REAL contract documented in
  `23c9a07` (`publicId` + `message`, scope `messages:send`, 30 req/min/IP).
- Keep section structure of both surfaces stable (nav links/screenshots in docs reference
  them). No redesign of the help layouts here (that is ISSUE-052 for the h1/PageHeader).
- AR + EN content must stay structurally identical (same keys, both languages complete).

## Agent Self-Verification Commands
```bash
rg -c "categories|FAQ" src/lib/help-content.ts
rg -n "5 خطوات|5-step" src/   # must return no matches
bun run lint && bun run typecheck && bun run test
```

## Acceptance Criteria
- [x] One shared bilingual help-content module; `/help` and HelpView both consume it.
- [x] Zero inline bilingual FAQ arrays left in `help-view.tsx` / `help/page.tsx`.
- [x] Wizard-step copy says 6 in both languages; upload copy truthful post-048 (adds MD).
- [x] Landing FAQ untouched except a cross-reference comment.
- [x] lint/typecheck/test green; browser check of `/help` + in-app help (AR + EN) in the
      batch verification pass.

## Execution record (2026-11-07)
- `src/lib/help-content.ts`: 6 categories / 10 FAQs, typed `Bi` strings + `LucideIcon`;
  accuracy pins in the header (6 wizard steps with real names, PDF/DOCX/TXT/MD 10MB,
  real /api/v1 contract). `/help` renders it flat; HelpView grouped by category; search
  matches current-language text.
- In-app chrome strings → new dict module `dicts/help.ts` (registered in i18n index) —
  ISSUE-046 item 1 executed; help-view dropped from 389 → 149 lines.
- F-11 role wording (owner/admin separation) adopted as the single team-roles answer.
- Landing FAQ: cross-reference comment added (marketing questions stay curated).
- Verified: typecheck 0 · lint 0 errors · 149 tests · `rg "5 خطوات|5-step" src/` empty.

## Context & Hints for AI Agents
- HelpView currently uses `useI18n()` for lang switching — keep that mechanism, just
  source content from the module (`lang === "ar" ? item.ar : item.en`).
- The route page is a server component reading the `wasil_lang` cookie — same module
  works there without the provider.
