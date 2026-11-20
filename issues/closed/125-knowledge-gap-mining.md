---
name: "Knowledge-gap mining — INSUFFICIENT_INFO + ungrounded aggregation, unanswered-questions surface"
id: "ISSUE-125"
labels: ["epic:upgrade-mission", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-120", "ISSUE-123"]
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-125 — Knowledge-gap mining v1: unanswered-questions surface

## Overview

Roadmap row 5 of the ISSUE-120 upgrade plan (stage 2: Knowledge Intelligence).
ISSUE-123 shipped the `groundedAnswers` aggregate and named this issue as its
successor: the counter says HOW MANY answers lack grounding — this issue says
WHICH questions the knowledge base fails to answer, ranked by frequency, so
the operator knows what to write next. That is the core "failed-question
analysis" capability of the mission's Area B (Knowledge Intelligence).

## Current State & Identified Gap

Two gap signals already exist in persisted data, neither surfaced:

1. **Strong — `[[ESCALATE:INSUFFICIENT_INFO]]`**: the model's own declaration
   that the knowledge base lacks the answer (`src/lib/server/ai.ts:23`,
   parsed by `parseDirectives`, applied in `chat-engine.ts:477-503`).
   Persistence today: the CONVERSATION row stores a LOCALIZED label
   (language-dependent, overwritten by later escalations — mining-hostile);
   the `handoff_requested` analytics event carries the raw key but is
   best-effort and carries no question text.
2. **Soft — ungrounded answers**: delivered AI replies whose persisted
   `meta.citations` is empty/absent (the exact predicate ISSUE-123's
   `groundedAnswers` already aggregates). The unanswered QUESTION is the
   preceding VISITOR message in the same thread.

No surface aggregates either. Gap: no actionable "what should I add to my
knowledge base" view anywhere in the product.

## Scope

**In:**
- `MessageMeta.escalationReason?: string` — raw `ESCALATION_REASONS` key
  stamped on the AI reply's meta at persist time (first-class, per-message,
  language-independent). Stamp happens whenever the model emitted the
  directive (sandbox included — PLAYGROUND threads are excluded at query
  time like every other live metric).
- `src/lib/server/knowledge-gaps.ts` — bounded SQL fetch of gap candidate
  rows (ungrounded OR INSUFFICIENT_INFO, delivered-only, non-PLAYGROUND,
  question-paired via correlated subquery, 1000-row scan cap) + pure
  grouping (`groupGapRows`) over `normalizeArabic`-normalized question keys
  (ONE normalization law shared with retrieval — D36).
- Overview payload += `knowledgeGaps: { items, capped }` (top 20 by count;
  item = question, count, escalated/ungrounded split, lastAskedAt, sample
  conversationId).
- Analytics UI: knowledge-gaps card (DataTable grammar of the staff table:
  sortable end-aligned numerics, dir=auto question, deep-link row action to
  the inbox thread via `navigate("inbox", { conversationId })`).
- Demo dataset: 3-4 gap-bearing conversations (gift-card question asked with
  orthographic variants → one merged group; a commercial-registration
  escalation) + live demo-org refresh (cascade-delete + self-heal reseed,
  the ISSUE-118/123 procedure).
- Tests: integration pins (signals, pairing, normalization merge, PLAYGROUND
  /FAILED/out-of-range/cross-org exclusion, greeting-like rows, role gate)
  + unit pins for the pure grouping/normalizer.

**R-1 reviewer hygiene folded in (findings that share this issue's files or
semantics):**
- **F2 (minor)**: `groundedAnswers` denominator counts FAILED partial AI
  replies as ungrounded "answers" — a mid-stream provider failure is a
  delivery failure, not a knowledge failure. Fix: exclude
  `deliveryStatus = 'FAILED'` from both the total and ungrounded queries;
  same filter in the gap candidate scan. Test repinned.
- **F4 (nit)**: retrieval eval harness re-implements `expandQueryTokens`
  (not exported) — divergence risk against D36's exact-pipeline law. Fix:
  export from `rag.ts`, import in `tests/unit/retrieval-eval.test.ts`.
- **F5 (nit)**: `BILINGUAL_EXPANSION.shipping` carries a duplicate
  "توصيل" term. Fix: dedupe.

**R-1 findings FIXED here (same-touch hardening, small):**
- **F1 (minor)**: `validateForPublish` validates only 6 scalars — a
  hand-corrupted snapshot with unbounded `appointmentServices`, >3
  `customActions`, or oversize `widgetConfig` fields would flow back via
  rollback (and forward via publish) bypassing the PATCH zod bounds. Fix:
  run `agentActionsSchema` + `agentWidgetConfigSchema` + the
  `allowedOrigins` bound (array ≤20 × string ≤200, mirroring the PATCH
  route) inside `validateForPublish`. Rollback integration test added.
- **F3 (minor)**: label TOCTOU in PATCH /api/conversations/[id] — a label
  deleted between the org-count validation and `createMany` yields FK
  P2003 → 500 instead of the clean 400 the foreign-label path returns.
  Fix: catch P2003 in the transaction → 400 same copy. (Race itself is not
  deterministically testable from outside the route; the deterministic
  foreign-label 400 is already pinned — the catch is defense-in-depth.)

**Out (documented):**
- Historical INSUFFICIENT_INFO escalations before this change are not
  back-mined: the conversation-level localized label is language-dependent
  and overwritten by later escalations — matching it was rejected as
  fragile. The surface fills going forward from per-message signals.
- Per-agent gap filtering, gap→knowledge-source authoring flow ("write the
  answer" button) — next iteration.
- F6 (VIEWER visibility of staff table — product sign-off), F7 (pluralAr
  dual form), F8 (dialog button 44px convention) — deferred with reasons,
  not this issue's files.

## Verification (executed, 2026-11-20)

- `bun run verify` → exit 0: **486 passed / 2 todo / 0 failed** (+21 from 465:
  10 unit `knowledge-gaps.test.ts` [normalizer folding: hamza seats,
  ta-marbuta, tashkeel/tatweel, case/punctuation, 160-char cap, empty-key;
  grouping: variant merge + split + most-recent display, count/recency sort,
  GAP_TOP_N cap, null-question + empty-key drops, GAP_SCAN_CAP pin] ·
  9 integration `knowledge-gaps.test.ts` [ungrounded→question pairing,
  INSUFFICIENT_INFO escalated signal incl. cited-OR branch, cited≠gap,
  FAILED excluded from gaps AND groundedAnswers denominator w/ null rate,
  PLAYGROUND + out-of-range + cross-org + greeting-like exclusions, variant
  merge + latest-variant/thread display, VIEWER reads] · 2 rollback
  blob-bounds pins [corrupted appointmentServices snapshot → 500 لقطة غير
  صالحة, live row untouched, no version minted; oversize allowedOrigins
  same]). tsc 0 errors, lint 0 errors.
- `bun run i18n:check` → 1743 = 1743 (+10 keys AR+EN).
- Live demo org refreshed (cascade-delete → demo-login self-heal re-seed):
  15 AI msgs, 4 ungrounded, 2 INSUFFICIENT_INFO rows — matches specs exactly.
- Browser QA (agent-browser, demo org): EN+AR light+dark 1440 + AR mobile
  375 (scrollWidth=375 zero-overflow); 30d golden path — gift-card group
  **count 3 = 1 escalated + 2 ungrounded, one merged row**, display = most
  recent variant, last-asked Gregorian; commercial-reg row count 1
  escalated; 7d range correctly excludes the 9-day-old ask (range law);
  cited-answers KPI coherent (11/15 = the 4 gap rows); deep-link row action
  → `?view=inbox&conv=<id>` with the thread selected + question visible;
  zero page/console errors. VLM dark-card review (~7/10) triaged: alignment
  claim disproven by computed styles (th=td=end), footer/sort-icon/row-rule
  nits are app-wide DataTable conventions shared with the staff/agents
  tables — deferred with the F6-F8 group. Evidence:
  `audit/issue-125-{en-analytics-gaps,ar-analytics-gaps,ar-analytics-gaps-dark,
  ar-analytics-gaps-mobile375,en-deeplink-inbox}-*.png` ×5.

## Deferred with reasons (documented)

- Historical pre-125 INSUFFICIENT_INFO escalations not back-mined
  (conversation-level localized label is language-dependent + overwritten —
  matching rejected as fragile; surface fills forward from per-message keys).
- Per-agent gap filter + "write the answer" authoring flow — next iteration.
- R-1 F6 (staff-table VIEWER visibility — product sign-off), F7 (pluralAr
  dual form — i18n-wide convention), F8 (dialog button 44px — app-wide
  convention), sort-icon contrast + row rules (DataTable-wide polish).

## Status

CLOSED — verified.
