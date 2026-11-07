---
name: "Billing period is DAY-granular — monthly plan caps reset daily"
id: "ISSUE-038"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-038 — Billing period is DAY-granular — monthly plan caps reset daily

## Overview
Discovered by the ISSUE-031 regression suite (the suite's intended purpose).
`currentPeriodStart` (src/lib/server/usage.ts:10-18) documents "Start of the
current billing month", but it formats with `en-CA` `{year, month, day}` and
builds `new Date("YYYY-MM-DDT00:00:00+03:00")` — i.e. the start of the current
Riyadh **DAY**. Every quota window built on it resets daily.

## Current State & Identified Gap
- usage.ts:10-18 — day-granular period start; docstring and product copy say
  month ("100 رسالة شهريًا" → effectively 100/day, ≈30× the purchased
  entitlement for every plan: TRIAL 100/mo → 100/day, GROWTH 5000/mo → 5000/day).
- Consumers: `getEntitlements` (usage.ts:40-42 org message cap), per-agent cap
  (usage.ts:108), and everything deriving from `Entitlements` (settings,
  widget daily caps `max(100, monthlyQuota/30)`).
- Impact: direct revenue leak + AI-cost abuse vector + plan copy mismatch.
- Pinned AS IMPLEMENTED (with a deviation note) in
  tests/unit/usage-period.test.ts so a fix must consciously update the pins.

## Target Files & Path Scope
**Create:** —
**Modify:** `src/lib/server/usage.ts` (only `currentPeriodStart` + its
docstring) · `tests/unit/usage-period.test.ts` (update pins to month
granularity; move the deviation note to the fix PR description).
**Do Not Modify:** chat-engine.ts / widget-session & message routes (quota
call sites stay untouched — they consume the same function), PLANS copy,
pricing, `assertMessageQuota`/`chatQuotaViolation` logic.

## Detailed Technical Requirements
1. Return 00:00 (+03:00) of the **1st of the current Riyadh month** — e.g.
   format `en-CA` with `{year, month}` and append `"-01"`, keeping the fixed
   +03:00 offset semantics (`new Date("YYYY-MM-01T00:00:00+03:00")`).
2. Keep the function pure, synchronous and allocation-light (hot path — runs
   on every chat turn).
3. Update the unit pins: mid-month instant → 1st of month; month boundary
   crossing exactly at 21:00Z (Riyadh midnight); non-31-day months.
4. The integration quota pins (tests/integration/quota.test.ts) are written
   to hold under BOTH granularities — verify they stay green unchanged.

## Implementation Constraints
- Single source of truth stays `currentPeriodStart` — do not move period
  math into call sites or the client.
- No schema/data migration: UsageRecord rows are date-filtered, not bucketed.
- Do not touch analytics date bucketing (analytics/overview has its own range
  logic — out of scope).

## Agent Self-Verification Commands
```bash
bun run test                    # updated usage-period pins + full suite green
bun run lint && bun run typecheck
git diff --stat                 # src/ limited to src/lib/server/usage.ts
```

## Acceptance Criteria
- [x] `currentPeriodStart(new Date("2025-07-15T10:00:00Z")).toISOString()`
      === `"2025-06-30T21:00:00.000Z"` (Jul 1 00:00+03) and the boundary
      pair (`20:59:59Z` → June, `21:00:00Z` → July) holds.
- [x] tests/unit/usage-period.test.ts updated pins green; full suite green.
- [x] src/ diff limited to usage.ts; lint/typecheck exit 0.

## Context & Hints for AI Agents
- The bypass that surfaced this: `en-CA` with `{year, month, day}` yields
  `YYYY-MM-DD` — dropping `day` from the format options yields `YYYY-MM`,
  which must be completed to `YYYY-MM-01` before Date parsing.
- Related: ISSUE-031 (suite that found it), ISSUE-024 (perf budgets — the
  fix must not add per-turn allocations).

## Execution Notes (2026-11-06)
- Fix = drop `day` from the `en-CA` format options and complete the string to
  `YYYY-MM-01` before Date parsing (single source of truth kept, still pure +
  allocation-light — one Intl format call per turn, same as before).
- Unit pins consciously updated to month granularity (boundary pair at 21:00Z,
  non-31-day month Feb→Mar, Riyadh-day-== 1st assertion on the no-arg default).
- Integration quota pins (tests/integration/quota.test.ts) stayed green UNCHANGED,
  as the issue predicted (they hold under both granularities).
- Verified: `bun run test` 138 passed + 2 todo · `bun run typecheck` 0 errors ·
  `bun run lint` 0 errors (1 benign font warning) · `git diff --stat` src/ limited
  to `src/lib/server/usage.ts` (+ its test file + this issue move).
- Effect: TRIAL 100/mo and GROWTH 5000/mo are now truly monthly — the ≈30×
  entitlement leak is closed. Widget daily caps (`max(100, monthlyQuota/30)`)
  untouched by design.
