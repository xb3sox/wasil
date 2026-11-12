---
name: "Landing SSR + structured data (SEO) + honest sample-data label"
id: "ISSUE-070"
labels: ["epic:growth", "agent-ready", "priority:high", "seo"]
depends_on: ["ISSUE-069"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-070 — Landing SSR + structured data (SEO)

## Overview
WASIL 2.0 gap analysis (Chatbase teardown, issue-069 covered the content
upgrade) found the single biggest remaining technical gap: the landing was a
`ssr:false` SPA shell. The server sent a loader + metadata — **crawlers
indexed zero marketing content** while Chatbase ships a fully server-rendered
marketing site. Every prior audit (GATE-4, audit-r2..r5) treated that as
pre-existing architecture, not a defect; this issue reclassifies it: for a
growth-stage SaaS the landing must be indexable.

Second finding: the features bento chart rendered sample metrics
(128/34/+18%…) unlabeled — a compliance risk against the project's own
honesty bar (trust-strip precedent).

## Changes
1. **SSR the landing for signed-out visitors** — `page.tsx` branches on the
   `wasil_session` cookie at SSR time:
   - no cookie → `LandingRoot` (new export in app-root.tsx): providers +
     `LandingGate`, which renders the landing **on the server** (first paint
     = full marketing content) and still revalidates the session client-side
     via the cached `["me"]` query; if a valid session appears despite the
     missing SSR-time cookie, it promotes to the unchanged `AppGate`
     (loader-free — AppGate reuses the same query cache entry).
   - cookie present → `AppRoot` (unchanged SPA gate; stale-cookie degradation
     identical to before).
   - `Landing` switched from `next/dynamic { ssr:false }` to a static import:
     `ssr:false` is what dropped it from SSR; `ssr:true` would paint the
     dynamic loading fallback before the chunk arrives (hydration mismatch).
     Cost: the marketing chunk joins the "/" bundle for signed-in users —
     signed-out visitors downloaded it right after hydration anyway.
   - SSR-safety was verified for every landing dependency before the switch:
     theme toggle (mounted-guard placeholder), BrandMark (inline logo +
     module-level gradient ids), framer-motion (`Reveal` whileInView and the
     hero chat loop render valid initial markup; timers/effects only),
     Radix accordion/sheet, pure dict/format/plans modules.
2. **JSON-LD structured data** — `src/lib/server/seo.ts` builds a
   `@graph` (Organization, WebSite, SoftwareApplication with SAR plan
   offers, FAQPage) injected by `page.tsx`. The builder reads the SAME
   sources the landing renders (`src/lib/plans.ts`, marketing dict FAQ) so
   the schema can never advertise a price/answer that is not on the page;
   ENTERPRISE is excluded (by-quotation is not a 0-price Offer).
   `tests/unit/seo-jsonld.test.ts` (6 tests) pins the contract.
3. **Honest sample-data label** — `landing.chartSampleNote`
   ("بيانات تجريبية للتوضيح" / "Sample data for illustration") appended to
   the bento chart caption and its sr-only summary, both languages (parity
   test enforces the EN mirror).

Deliberately NOT done: replacing `public/robots.txt` / `public/sitemap.xml`
with app metadata routes — they already exist, are more complete (they also
disallow `/chat/` share threads), and app routes for those paths 500 with
"conflicting public file and page file" (caught and reverted during this
issue).

## Environment fix (not a code change)
The local dev DB was missing the `public-demo` agent → the landing demo
widget showed "Invalid agent id" (404 embed_invalid). Healed via the app's
own idempotent seeding path (`POST /api/auth/demo-login` →
`ensureDemoData()`); no seed script, no direct DB write. Widget config now
200 and the demo chat answers end-to-end.

## Acceptance
- [x] `curl http://localhost:3000/` returns 162KB HTML containing the hero
      H1, FAQ copy, SAR prices and one valid `application/ld+json` @graph —
      previously a loader shell (SSR proof).
- [x] `curl -H "Cookie: wasil_lang=en" /` returns the English hero (SSR
      language follows the cookie, same source as `lang/dir`).
- [x] Browser AR-RTL: `ar/rtl`, H1 renders, no hydration warnings, no
      console errors; Reveal sections reach opacity 1 on scroll.
- [x] Browser EN toggle: `en/ltr`, English H1; demo widget opens and a real
      chat exchange ("كم سعر الشحن للرياض؟") returns a grounded reply with
      citation chips (after the seed heal above).
- [x] Gold path: landing → /login → demo persona sign-in → dashboard (EN).
- [x] lint 0 errors (5 pre-existing warnings in untouched files) · tsc 0 ·
      275/275 tests (28→29 files, +6 JSON-LD pins).
- [x] health `{"ok":true,"service":"wasil-ai","checks":{"db":"up"}}`.
