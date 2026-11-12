---
name: "Production-readiness audit R4 (RTL & Arabic completeness, 3 auditors + independent verifier)"
id: "ISSUE-065"
labels: ["epic:code-quality", "agent-ready", "production-grade", "priority:high", "rtl"]
depends_on: ["ISSUE-063", "ISSUE-064"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-065 — Production-readiness audit R4 (RTL & Arabic completeness)

## Overview

Fourth evidence-driven audit round (after R1/ISSUE-062, R2/ISSUE-063,
R3/ISSUE-064), triggered by the directive "fix all RTL issues in Arabic
components — fully RTL, not LTR". Three parallel read-only auditors on
disjoint scopes — **R4-A** (app/marketing/app-pages views: RTL semantics &
typography), **R4-B** (i18n dicts, locale formatting, Arabic plurals),
**R4-C** (UI kit + shared + CSS layer + repo-wide hidden-physical-class
scanner) — produced ~20 unique findings (deduped across teams), all
dispositioned in `docs/archive/2026-11-12-audit-r4-matrix.md`. Fixes landed
centrally, then an **independent verifier** re-tested all 17 fix claims with
compiled-CSS empirical proofs and adversarial sweeps → VERDICT: APPROVE.

Headline verdict from the auditors: the codebase is exceptionally RTL-clean
(logical utilities everywhere, `flip-rtl` discipline, `rtl:tracking-normal`
house pattern, lang-aware sheets/toasts/charts/calendar, Radix
DirectionProvider wired); the defects found were concentrated in one
typography bug, mixed numeral systems, one plural gap, one locale leak, and
stock-shadcn kit remnants.

## Key fixes (with evidence)

- **R4A-01 (CRITICAL)** 2FA login input rendered its Arabic placeholder
  ("6 أرقام") under `tracking-widest` — positive letter-spacing breaks Arabic
  cursive joining on the login touchpoint. Fixed with
  `placeholder:tracking-normal` (scoped to the pseudo-element; typed OTP
  digits keep widest). Compiled-CSS verified by the independent verifier.
- **R4B-02 (MED) Mixed numeral systems** — 5 AR dict values hardcoded
  Arabic-Indic digits (٠-٩) while every runtime formatter standardizes on
  Western digits (`ar-SA-u-nu-latn`): `marketing.chartLast7` ("آخر ٧ أيام"
  next to a rendered "128"), `authfix` verifyResent/pwShort/twoFaSetupDesc/
  twoFaLoginPh. Fixed to Latin digits; **pinned by a new
  `tests/unit/i18n-numerals.test.ts`** (15 namespace-level tests).
- **R4B-03 (MED) Locale leak in EN mode** — `ui/chart.tsx` tooltip hardcoded
  `toLocaleString("ar-SA-u-nu-latn")`, so EN analytics tooltips showed Arabic
  grouping/decimal separators. Fixed: `useI18n()` → per-lang locale
  (browser-verified both directions).
- **R4B-04 (MED) Arabic plural gap** — crawler crawl toast always used the
  singular noun ("تمت فهرسة 8 صفحة" is ungrammatical for 3–10). Fixed: added
  `crawler.crawledFew`/`crawlFailedFew` (AR+EN parity) and routed the toast
  through `pluralAr` like the 6 existing correct call sites.
- **R4C-01 (MED) Calendar range rounding was physical** — `rounded-l-md`/
  `rounded-r-md` on range_start/end + day first/last-child selectors rounded
  the wrong corners in RTL (rdp mirrors the grid). Fixed to logical
  `rounded-s-md`/`rounded-e-md`; live-verified by selecting a range in RTL
  (logical longhand confirmed in computed style).
- **R4A-02/R4C-02 (MED) EmptyTitle tracking** — every Arabic empty-state
  title rendered with negative tracking; added `rtl:tracking-normal`
  (alert.tsx house precedent).
- **R4A-08 (LOW) error.tsx digest line** forced `dir="ltr"` on the whole line
  including the Arabic label; label now flows in page direction with only
  the digest isolated in `<span dir="ltr">`.
- **R4A-07 (LOW)** chat-widget SendIcon mirrored via inline physical style →
  replaced with the house `flip-rtl` utility (rtl var still used elsewhere;
  html dir comes from the wasil_lang cookie).
- **R4A-06 (LOW) Help dev-FAQ bidi** — raw code tokens
  (`POST /api/v1/messages`, `Authorization: Bearer wasil_…`, JSON body,
  `x-wasil-signature`, `sha256=…`) now wrapped in U+2066/U+2069 isolates;
  browser-verified coherent LTR runs inside Arabic prose.
- **R4C-03/04/05 (LOW, kit)** pagination prev/next chevrons + breadcrumb
  separator get `rtl:-scale-x-100`; scroll-area vertical gutter
  `border-l`→`border-s` (Radix mirrors the scrollbar to left:0 in RTL);
  orphan sidebar kit `right-1`→`end-1`, `border-l`→`border-s`, 1px nudges
  mirrored. Orphan kit findings (16 unused stock files) dispositioned as
  NOT APPLICABLE/latent with fixes applied where one token.
- **R4B-01 (MED, latent)** missing-key fallback leaked raw dict keys
  silently; dev-only `console.warn` added (eslint-disabled line with
  justification; verifier swept 2420 dict leaves for false positives).
- **R4B-05 (LOW)** login-view hardcoded `aria-label="Wasil AI"` →
  `t("brand")` («واصل AI» in AR).

## Disposition notes (no action)

- R4B-06: stock-shadcn English strings in orphan kit (sidebar sr-only,
  pagination "Previous/Next", breadcrumb "More", calendar month formatter)
  — dormant, zero imports/unused props; localize if ever adopted.
- R4B-07: `pluralAr` maps 2→many (singular noun, not dual) — documented
  deliberate simplification, applied consistently.
- R4C-06: navigation-menu motion pair `slide-in-from-right/left` — orphan +
  upstream shadcn limitation; recorded, untouched (avoid unnecessary
  rewrites).
- V-02: sidebar physical `data-side` anchors are component-API semantics,
  not dir semantics — pre-existing, correct.
- Pre-existing dev-log warning: `src/instrumentation.ts` process.on flagged
  "not supported in Edge Runtime" (compile-pass warning only; runtime
  healthy, file untouched this round).

## DoD evidence

- `bun run lint` → 0 errors, exactly the 5 pre-existing warnings
  (seed.ts ×3, layout.tsx ×1, view-error-boundary.tsx ×1).
- `bunx tsc --noEmit` → exit 0.
- `bun run test` → **25 files / 259 passed** (244 → 259: +15 numeral pins).
- Browser (agent-browser): AR landing flip discipline; /help dev-FAQ
  isolates; app-shell RTL mirror; agent-detail ExternalLink computed
  `matrix(-1,0,0,1)`; analytics AR tooltip `ar-SA-u-nu-latn` + "آخر 7 أيام"
  Western digits; calendar RTL range selection with logical radii; EN mode
  full LTR flip + en-US tooltip; mobile 390×844 AR clean; console clean.
- Independent verifier: 17/17 claims PASS, 4 INFO notes, no test/security
  weakening, zero frozen-contract touches (API_ERROR_CODES, SSE frames,
  health keys, CSRF guard, backend routes untouched).
- Coverage matrix frozen: `docs/archive/2026-11-12-audit-r4-matrix.md`.
