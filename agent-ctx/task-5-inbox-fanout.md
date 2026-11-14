# Task 5 — Inbox details-pane fan-out (ISSUE-046.5) — work record

Agent: Task 5 (full-stack) · date: 2026-11-14

## What was done
1. `src/app/api/leads/route.ts` GET: new `conversationId` search param (trim + `.slice(0, 64)`,
   same hygiene as `q`), added to the Prisma where as `...(conversationId ? { conversationId } : {})`.
   Guard / include / orderBy / take+1 / envelope `{ leads, hasMore }` unchanged. Param is optional →
   route is backwards-compatible.
2. `src/app/api/appointments/route.ts` GET: same param, same hygiene, same where-clause addition;
   z-enum status check, take+1, envelope `{ appointments, hasMore }` unchanged.
3. `src/components/app/inbox/inbox-view.tsx`:
   - `leadsQ` key `["leads", {}]` → `["leads", { conversationId: selectedId }]`.
   - `apptsQ` key `["appointments", "inbox", "ALL"]` → `["appointments", "inbox", selectedId]`.
   - Both queryFns now request the scoped page only; `enabled: !!selectedId`, polling, mutations,
     `.find`/`.filter` useMemos, and pane rendering untouched.
   - Stale envelope-bug comment replaced with an accurate one (still documents the `"inbox"`
     namespacing away from the appointments view's `["appointments", "ALL"]` envelope cache).
4. New test `tests/integration/inbox-scoped-lookup.test.ts` (5 tests) following the
   tenant-isolation harness (`callRoute`/`buildRequest`/`authHeaders` + direct handler import).

## Deviation (one, verified empirically)
Spec said queryFn `api.leads.list({ conversationId })` / `api.appointments.list({ conversationId })`.
Runtime forwarding works (wrappers delegate to `listLeadsPage`/`listAppointmentsPage`), but the
deprecated `list()` wrappers' param TYPES in `src/lib/api.ts` (do-not-touch) don't declare
`conversationId` → `tsc` errors TS2353 on both calls (reproduced, then fixed):
- `inbox-view.tsx(296,37) error TS2353 ... 'conversationId' does not exist in type '{ status?: string; q?: string }'`
- `inbox-view.tsx(311,44) error TS2353 ... '{ status?: string }'`

Adaptation: queryFn uses the prepared `api.leads.listPage({ conversationId: ... }).then(p => p.leads)`
and `api.appointments.listPage({ conversationId: ... }).then(p => p.appointments)` — identical wire
request (`GET /api/leads?conversationId=X`), identical cached value (array), keys unchanged.
Suggest the orchestrator widen the `list()` param types in a follow-up (api.ts was off-limits here).

## Verification (all actually run)
- `bun run typecheck` → 0 errors. (Note: one transient failure `.next/dev/types/validator.ts TS2344
  '"/api/auth/sessions"'` was a co-agent race — another task created that route mid-check; resolved
  after the dev server regenerated route types. My baseline typecheck before that was also clean.)
- `bun run lint` → 0 errors, 7 pre-existing warnings (scripts/console + layout font; not from this task).
- `bun run test` → 30 files / 280 tests, all passed, incl. `tests/integration/inbox-scoped-lookup.test.ts (5 tests) 111ms`.

## Test coverage honesty notes
- Covered: scoped lookup returns only rows of conversation X + only caller's org (leads + appointments);
  cross-org conversation id from another org's session → empty (both routes); no-param behavior unchanged
  (envelope shape, hasMore boolean, linked+unlinked rows returned, org-only rows); whitespace-only param
  trims to absent (leads).
- NOT covered (impractical in this harness, stated not assumed): the take+1 `hasMore: true` path with
  the scoped param (needs 201 seeded rows per page — covered generically by existing suites' envelope
  contract and asserted `hasMore` presence/boolean instead); browser-level polling behavior of the inbox
  (no E2E in this harness).
