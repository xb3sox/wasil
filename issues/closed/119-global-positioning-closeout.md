---
name: "Global positioning closeout — Hijri billing fix + Next 16 proxy convention"
id: "ISSUE-119"
labels: ["epic:marketing", "agent-ready", "production-grade", "priority:medium"]
depends_on: ["ISSUE-118"]
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-119 — Global-positioning closeout: the two flagged follow-ups

> **Status: CLOSED.** ISSUE-118 shipped the full-site excellence sweep but
> honestly flagged two follow-ups; this issue closes both. Small, surgical,
> evidence-backed — no scope creep.

## Fix 1 — Billing AR renewal date rendered Hijri (ISSUE-118 flagged quirk)

- **Root cause**: `billing-view.tsx` formatted a FULL date (year+month+day)
  with `dateLocale()` → `ar-SA-u-nu-latn` — no `ca-gregory`. ar-SA's
  default calendar is islamic-umalqura, so browser runtimes rendered the
  renewal date Hijri (e.g. "جمادى الآخرة 1448هـ"), violating the app-wide
  Gregorian standard documented in `lib/format.ts`.
- **Environment subtlety (documented in the new test)**: the resolution is
  ICU-build-dependent — Bun/JavaScriptCore AND Chromium resolve
  `ar-SA-u-nu-latn` → islamic-umalqura (the bug users saw), while the
  Node that runs vitest resolves → gregory. Output-based regression pins
  are therefore unsafe; the test pins the structural contract instead.
- **Fix**: new `gregorianLocale()` helper in `lib/format.ts`; the 3 inline
  pinned ternaries (`fmtDate`/`fmtDateTime`/`fmtDayLabel`) refactored to
  use it (zero behavior change), and `billing-view.tsx:129` switched from
  `dateLocale` → `gregorianLocale` (the actual bug).
- **Audit**: full-codebase sweep of every `new Intl.DateTimeFormat(` site
  — exactly ONE other full-date site used a bare tag (this one); all
  others were already pinned, machine-key (`en-CA`), or time-only
  (calendar-agnostic, correct under `dateLocale`).
- **Test**: `tests/unit/format-locale.test.ts` (4 tests) — pins the helper
  tags, Gregorian output w/ Latin digits, no Hijri era marker (هـ), and
  the env-dependence documentation.

## Fix 2 — middleware.ts → proxy.ts (Next.js 16 convention)

- Dev log warned on every boot: `The "middleware" file convention is
  deprecated. Please use "proxy" instead.` (Next 16.1; middleware.ts is
  removed in a future major).
- `git mv src/middleware.ts src/proxy.ts`; `export async function
  middleware` → `export default async function proxy` (the default-export
  form Next's own error message prescribes; verified against Next
  16.1.x dist source). `config.matcher` unchanged.
- Stale path references updated: `next.config.ts` CSP note, `csp.ts`
  header comment. Historical ISSUE-009 narrative in logger.ts/http.ts
  left as history.
- **Verified post-rename**: fresh boot serves via `proxy.ts: 4ms` with NO
  deprecation warning; CSP header still present on `/`; Accept-Language
  EN negotiation still works end-to-end (see QA).

## Verification

- `bun run verify` → **397 passed / 2 todo** (baseline 393 + 4 new
  format-locale tests); `i18n:check` → 1662 = 1662; `bunx tsc --noEmit`
  → 0 errors; `bun run lint` → 0 errors (20 pre-existing warnings).
- Browser QA (agent-browser, post dev-server restart):
  - **EN negotiation survives the rename**: fresh context (en-US
    Accept-Language, no cookie) → landing rendered `lang="en" dir="ltr"`,
    `wasil_lang=en` cookie set, zero errors. Evidence:
    `audit/issue-119-en-negotiation-1440.png`.
  - **Hijri fix live**: demo login (GROWTH plan) → billing AR shows
    "التجديد القادم: **1 ديسمبر 2026**" (Gregorian, Latin digits);
    EN shows "Next renewal: 1 December 2026". Evidence:
    `audit/issue-119-billing-{ar,en}-renewal-1440.png`.
  - Overflow CLEAN at 375 (billing AR + landing AR) and 1440 (landing
    AR); zero page errors, zero console errors. Evidence:
    `audit/issue-119-{billing-ar-mobile375,landing-ar-mobile375}.png`.

## Notes

- The remaining ISSUE-118 backlog items stay deferred with reasons:
  `/en` URL routing (sandbox exposes only `/`; cookie negotiation is the
  right mechanism here), multi-currency (needs real pricing data +
  PSP), per-org timezone threading (DB column exists; chat-engine
  honors it).
