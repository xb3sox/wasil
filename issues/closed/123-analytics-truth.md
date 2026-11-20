---
name: "Analytics truth — first-response time, grounded-answer rate, appointment funnel, staff table"
id: "ISSUE-123"
labels: ["epic:upgrade-mission", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-120"]
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-123 — Analytics truth: FRT, grounded rate, appointment funnel, staff table

## Overview

Roadmap row 3 of the ISSUE-120 upgrade plan (stage 4: Analytics & BI truth).
The analytics overview is honest but incomplete vs the Chatbase-competitive
bar: no first-response-time (FRT), no per-staff performance, no appointment
funnel, and no retrieval-quality signal. All four are computable from data
the platform ALREADY persists — this issue adds zero schema changes and zero
new dependencies.

## Current State & Identified Gap

`src/app/api/analytics/overview/route.ts` computes volume, resolution rate,
escalations, CSAT, leads funnel, channel split, per-AGENT table, topics,
journey, usage. Missing (verified by ISSUE-120 audit + independent reviewer
S0-REVIEW-1):

1. **FRT** — no first-response-time anywhere in `src/` (grep-verified). Ops
   KPI table-stakes for support-team buyers.
2. **Staff performance** — no per-member metrics; inbox work is invisible.
3. **Appointment funnel** — only a flat total; the REQUESTED→CONFIRMED→
   COMPLETED lifecycle (with CANCELLED/REJECTED exits) is not surfaced.
4. **Retrieval quality** — AI answers persist `meta.citations` but nothing
   aggregates them; "ungrounded answers" is the input ISSUE-125 (knowledge
   gap mining) will build on. This issue ships only the counter.

Also folded in (reviewer honesty finding): **D12 ADR retraction** —
`docs/decisions/DECISIONS.md` D12 claims pdf-parse v2 / mammoth that were
never installed (TASKS.md claim was corrected in ISSUE-121; the ADR was not).

## Target Files & Path Scope

**Create:** `tests/integration/analytics-truth.test.ts`
**Modify:**
- `src/lib/types.ts` — `AnalyticsOverview` += `responseTime?`,
  `groundedAnswers?`, `appointmentsByStatus?`, `staff?` (all optional:
  older cached payloads stay renderable).
- `src/app/api/analytics/overview/route.ts` — four new computed blocks.
- `src/lib/format.ts` — `fmtDuration(seconds, lang)` (AR ث/د/س units).
- `src/lib/i18n/dicts/ops.ts` — `an.*` keys (AR+EN, parity-checked).
- `src/components/app/analytics/analytics-view.tsx` — 2 KPI cards
  (FRT, cited answers), appointment-funnel card, staff DataTable.
- `docs/decisions/DECISIONS.md` — D12 index row + D12a retraction section.
- Docs at close: `docs/TASKS.md`, `docs/CHANGELOG.md`, `issues/README.md`.

**Do NOT modify:** Prisma schema (zero migrations), chat-engine, widget.

## Detailed Technical Requirements

1. **FRT (responseTime)** — cohort = conversations CREATED in range
   (non-PLAYGROUND, same denominator as `totals.conversations`). Per
   conversation: first VISITOR message → first AI-or-AGENT reply strictly
   AFTER it (the AI greeting precedes the visitor's question and must NOT
   count). SQL-side CTE computes deltas (INTEGER ms → REAL seconds — no
   BigInt crosses the boundary). Payload: `{ avgSeconds, medianSeconds,
   measured }`, nulls when `measured === 0` (honest-empty law).
2. **Grounded answers (groundedAnswers)** — AI answers in range
   (non-PLAYGROUND) where persisted `meta.citations` is a non-empty array.
   `json_valid` CASE-guarded so a malformed meta row cannot 500 analytics.
   Payload: `{ total, grounded, ungrounded, ratePct }`, `ratePct` null at 0.
3. **Appointment funnel (appointmentsByStatus)** — zero-filled in funnel
   order REQUESTED, CONFIRMED, COMPLETED, CANCELLED, REJECTED; same
   relation filter as the existing `totals.appointments` (sums reconcile).
4. **Staff table (staff)** — per member: `replies` (senderType `AGENT`,
   range-scoped; NOTE excluded), `conversations` (distinct), `assignedOpen`
   (point-in-time: not-RESOLVED threads currently assigned). Members with
   zero activity render zero rows (not hidden). Sorted replies desc.
5. **UI** — FRT + cited-answers StatCards in the KPI grid; appointment
   funnel as chips (journey-card grammar); staff DataTable (sortable numeric
   columns, end-aligned, capped scroll `max-h-96`, role badges via existing
   `st.role*` labels, 44px targets, `dir="auto"` names). All strings AR+EN.

## Implementation Constraints

- No schema changes; no new dependencies; PLAYGROUND excluded everywhere
  (ISSUE-110 law); no invented metrics — every number traceable to rows.
- SQL follows the file's existing laws: parameterized `$queryRawUnsafe`,
  orgId-scoped, BigInt→Number at the boundary, no unbounded content scans.
- i18n parity must hold (`bun run i18n:check`).

## Agent Self-Verification Commands

- `bun run test` (441 → +new analytics-truth suite)
- `bun run typecheck && bun run lint`
- `bun run i18n:check` · `bun run tracker:verify`

## Acceptance Criteria

- [x] FRT math verified incl. greeting exclusion, unanswered-conv exclusion,
      PLAYGROUND exclusion, range-cohort exclusion, cross-org isolation.
- [x] Grounded counter matches seeded metas (cited / empty / null / invalid).
- [x] Appointment funnel ordered + zero-filled; sums equal totals.
- [x] Staff replies exclude NOTE; assignedOpen excludes RESOLVED; zero
      activity members visible; sort replies desc.
- [x] AR+EN render, RTL, mobile 375 no-overflow, browser QA evidence.
- [x] D12a retraction landed in DECISIONS.md.
- [x] Verify suite green; docs + tracker updated; issue closed.

## Context & Hints for AI Agents

Reviewer S0-REVIEW-1 flagged "no FRT, estimated-only tokens" — measured
token accounting is ISSUE-128 scope (queue work), NOT this issue. Keep this
slice additive; `staff`/`responseTime` are optional payload fields so cached
older responses never break the view.

## Verification (executed 2026-11-20)

- `bun run verify` → exit 0: **448 passed, 2 todo** (+7: tests/integration/analytics-truth.test.ts — FRT greeting/cohort/PLAYGROUND/isolation + honest nulls; grounded cited/empty/null/malformed; staff NOTE/RESOLVED/zero-member/sort; funnel order/zero-fill/reconciliation).
- `bunx tsc --noEmit` → 0 errors · `bun run lint` → 0 errors (20 pre-existing warnings, unchanged baseline).
- `bun run i18n:check` → **1717 AR = 1717 EN** (+19 net; FRT hint uses the pluralAr 3-form grammar — "قياس من 6 محادثات").
- Browser QA (demo workspace, agent-browser): EN + AR light/dark 1440, AR mobile 375 — scrollWidth 375 (zero overflow), dir=rtl, zero page/console errors. Live values: FRT "1 د 15 ث / قياس من 6 محادثات", cited answers "100% — 8 من 8", appointment funnel "مطلوب 2 · مؤكد 1 · مكتمل 1" (4 sample appointment rows seeded into the persistently-labeled demo org for funnel evidence), staff table renders all 5 demo members with roles + honest zeros. Evidence: `audit/issue-123-analytics-{en,ar,ar-dark}-1440.png`, `audit/issue-123-analytics-ar-mobile375.png`.
