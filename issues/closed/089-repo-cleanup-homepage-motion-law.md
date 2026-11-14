---
name: "Repo cleanup — oversized-file splits + homepage motion-law & premium pass"
id: "ISSUE-089"
labels: ["epic:repo-hygiene", "epic:design-system", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-087", "ISSUE-088"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-089 — Repo cleanup: oversized-file splits + homepage motion-law & premium pass

## Overview

User directive: "start with clean up the repo and keep it concise and clear
and clean focusing on upgrading with shadcn eco system to frame look premium
with the current consistent design system."

Two workstreams, executed under the ISSUE-087 mechanical-split protocol
(verbatim extractions, pruned imports, no barrels, one-way layering,
orchestrators keep all state):

1. **Repo cleanup** — the remaining 8 oversized files (684–918 lines) split
   into 44 focused modules. Follow-up to ISSUE-087 (settings/agent-detail/
   inbox/marketing); this pass covers the rest of the repo.
2. **Homepage premium pass** — a full-page browser audit (AR/EN × light/dark
   × 1440/390px) produced a prioritized gap list; the high-severity finding
   was a motion-law violation: the hero ran ~6 concurrent infinite
   animations while every section below obeyed the one-motion-moment rule.

## Part 1 — Repo cleanup (mechanical splits)

Client splits (full-stack subagent 2-a):

| File | Before | After |
|---|---|---|
| `src/app/chat/[publicId]/chat-client.tsx` | 918 | ~426 + `chat-session.ts` / `chat-chrome.ts` / `chat-icons.tsx` / `chat-header.tsx` / `chat-messages.tsx` / `chat-composer.tsx` |
| `src/components/app/leads/leads-view.tsx` | 877 | ~270 + `leads-shared.ts` / `leads-table.tsx` / `lead-details-sheet.tsx` / `lead-add-dialog.tsx` |
| `src/components/app/app-shell.tsx` | 807 | ~345 + `shell/nav-config.ts` / `view-host.tsx` / `notifications-bell.tsx` / `user-menu.tsx` / `org-switcher.tsx` / `sidebar-nav.tsx` / `usage-card.tsx` / `trial-banner.tsx` |
| `src/components/app/auth-panel.tsx` | 684 | ~340 + `auth/url-params.ts` / `feedback.tsx` / `demo-panel.tsx` / `auth-fields.tsx` / `create-org-panel.tsx` |

Server + agents splits (full-stack subagent 2-b):

| File | Before | After |
|---|---|---|
| `src/lib/server/ingest.ts` | 628 | ~153 + `fetch-guard.ts` / `html-text.ts` / `page-fetch.ts` / `crawler.ts` (facade re-exports keep every import site compiling) |
| `src/lib/server/chat-engine.ts` | 808 | ~468 + `sse.ts` / `directives.ts` / `custom-actions.ts` / `chat-locks.ts` / `whatsapp-thread.ts` (facade) |
| `src/components/app/agents/source-manager.tsx` | 670 | ~347 + `source-add-dialog.tsx` / `source-preview-sheet.tsx` / `source-table.tsx` |
| `src/components/app/agents/agent-wizard.tsx` | 763 | ~358 + `wizard-shared.ts` + 6 step/indicator files |

Invariants preserved (verified): `MIN_ROLE_BY_VIEW` stays derived from `NAV`;
`notifQ` stays in AppShell (sidebar badge derives from it); banner
computation + `dismissedBanner` stay in AppShell (render-only extraction —
dismissal cannot re-surface); escalation markers byte-identical; SEC-1
redirect header-stripping + IPv4-mapped-IPv6 recursion copied verbatim;
per-process mutex Maps have single owners (`chat-locks.ts`,
`whatsapp-thread.ts`); FN-4 onSuccess contracts; 3s PENDING/PROCESSING poll;
RTL sheet-side contracts; wz-\* / auth-\* a11y id pairing; query keys
unchanged. `AGENTS.md:49` DIRECTIVE_TOKEN_RE pin repointed to
`src/lib/server/directives.ts`. Dead `termsPreview` export deleted
(zero importers). `page-fetch` exports `fetchPublicPageHtml` (crawler
consumer). Chat section components share one `ChatStrings` ar|en union type
(`chat-session.ts`).

Post-split fixes (orchestrator): `wizard-persona-step` ref prop renamed to
`nameTouchedRef` (react-hooks/immutability), shared `ChatStrings` union,
`fetchPublicPageHtml` export. Largest non-vendored file is now ~603 lines
(`integrations-tab.tsx`); `ui/sidebar.tsx` (726, vendored shadcn) untouched.

## Part 2 — Homepage premium pass

### Motion law (the high-severity fix)

The hero stacked ~6 infinite loops: pulsing grid squares, gradient-pan sheen
(7s), ping dot, chat status pulse, 3 floating-badge y-loops, plus the
scripted chat demo. The scripted chat demo IS the hero's one ambient moment;
everything else converged to static or one-shot:

- `AnimatedGridPattern` → static `.grid-pattern` div (border-token lines,
  same 44px cells + radial mask; also removes the last raw
  `stroke-neutral-400/30` color). Component + registry catalog entry +
  dist JSON removed (`registry:build` re-run — 2 items remain).
- `.gradient-pan` → static `.gradient-text` (same theme-adaptive color-mix
  gradient, no pan loop; reduced-motion override dropped).
- Badge ping → solid dot; chat status pulse → solid dot; FloatBadge →
  one-shot entrance (opacity/scale), no infinite y.

### Conversion & consistency

- **Hero pills de-duplicated**: replaced `trustReady`/`trustBilingual`/
  `trustHandoff` (verbatim FactsBand duplicates) with capability facts
  (`capWhatsapp`, `capAppts`) + new `trustTrial` (maps to the real TRIAL
  plan, priceSAR 0). Login view still uses the three original keys.
- **CTA geometry unified**: every primary conversion CTA is now
  `rounded-full` — header Start free (h-8), pricing cards (h-11), hero /
  comparison / final (h-12).
- **Comparison no longer dead-ends**: pill CTA pair under the table
  (`ctaStart` → signup, `navPricing` → smooth-scroll).
- **Mobile Sheet sign-in**: outline Sign in + pill Start free (sign-in was
  desktop-only).
- **Pricing numerals** `text-3xl` → `text-4xl` (conversion surface scale).
- **Capabilities heading** added (`capsEyebrow/capsTitle/capsSub`, both
  locales) — the only section without an h2.
- **TrustStrip**: h2 aligned to the section scale (`3xl/4xl`); quotes moved
  into the dict module as a typed bilingual `TRUST_QUOTES` export
  (t() resolves strings only; array surfaces are direct-access) + 3 more
  illustrative personas (6 total — 3 repeated visibly in the 60s loop;
  honesty note governs).
- **HowItWorks rail**: bare `top-[45px]` → `--rail-top: 46px` CSS var with
  its derivation documented (p-6 24px + size-11/2 22px; was 1px off-center).
- **Solutions scenario** no longer `aria-hidden` (real product copy).
- **FAQ trigger** `text-[15px]` → `text-sm` (only off-token size).
- **FactsBand affordance**: `card-hover` removed from `TILE_SURFACE` — no
  landing tile is clickable; dashboard keeps the utility for interactive
  cards.
- **Footer trust furniture**: real contact row (`footerContact` +
  sales@wasil.ai — the mailbox the pricing enterprise line already uses).
  CR/VAT numbers intentionally NOT added (nothing to publish yet — no
  fabrication).

New dict keys (both locales, parity-safe): `trustTrial`, `capsEyebrow`,
`capsTitle`, `capsSub`, `footerContact` + `TRUST_QUOTES` export.

## Verification (all actually executed)

- `tsc --noEmit` clean; `eslint` 0 errors (7 pre-existing warnings);
  `vitest` 289/289 (32 files).
- Browser (agent-browser): zero page errors, clean console after a fresh
  Turbopack start; horizontal overflow 0px on desktop 1440 and mobile 390.
- Visual: EN/AR hero (light+dark), comparison CTA pair, capabilities
  heading, trust strip scale, pricing pills, footer contact, mobile Sheet
  (sign-in + start pills), `/login?mode=signup` golden path renders the
  split auth panel. RTL direction verified (`dir=rtl`, mirrored hero,
  bidi-safe "24/7").
- Chat demo loop runs as the hero's single ambient moment (typing
  indicator observed mid-loop).
- Note: a phantom "usage-card parse error" during verification was a stale
  browser-session record from a subagent's intermediate write — file
  verified byte-clean, fresh load error-free (cleared with `errors --clear`).

## Risks / follow-ups

- `CustomAction` duplicated between `chat-engine.ts` (now
  `custom-actions.ts`) and `@/lib/types` — deliberate deferral, shapes
  identical; consolidation is a separate commit.
- `detectLang` (ingest) vs `detectLanguage` (ai) remain intentionally
  separate (different thresholds; unification needs a decision record).
- HowItWorks md breakpoint (2-col) still has no connector rail — accepted,
  would need vertical connectors (clutter risk).
