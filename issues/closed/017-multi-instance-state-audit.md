---
name: "Multi-instance shared-state audit"
id: "ISSUE-017"
labels: ["epic:data-scale", "agent-ready", "production-grade", "priority:medium"]
depends_on: ["ISSUE-010"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-017 — Multi-instance shared-state audit

## Overview
Several subsystems assume a single instance; run two and behavior silently diverges.
No single document says which single-instance constraints are real versus incidental.
Outcome: a complete per-instance state table (every item fixed or explicitly documented
as a single-instance constraint) plus a DECISIONS scale-out checklist. The rate-limit
backend itself is ISSUE-010's deliverable — this issue audits what REMAINS.

## Current State & Identified Gap
- `turnLocks` Map — per-conversation turn mutex, per-process (`chat-engine.ts:78`; the
  comment states "single-process sandbox — no DB claim needed"). At N>1 two instances
  can interleave turns on one thread (out-of-order replies, double-billing risk).
- AI circuit breaker — process-local (`ai-provider.ts:108`; comment acknowledges
  "per instance in a multi-node deploy"): each instance opens/closes independently
  (redundant probes, but no correctness break).
- Rate-limit memory Maps + `unhealthyUntil` breaker — per-process (`ratelimit.ts:5`,
  `ratelimit-async.ts:27,72`) — backend unification is ISSUE-010 (this depends on it).
- Retention sweeper — VERIFIED SAFE at N>1: in-process single-flight only
  (`retention.ts:37-46`) plus cutoff-keyed `deleteMany` that is idempotent across
  processes (`retention.ts:21-22`); `instrumentation.ts:1-5` claims overlap no-ops —
  cite this, don't re-derive it.
- `.auth-secret` — per-deployment FILE beside the DB (`config.ts:83`); instances that
  do not share the volume/env generate DIFFERENT secrets → cross-instance session and
  field-decryption breakage.
- Sessions — DB rows (SHA-256 token-at-rest, `auth.ts:87-89`): already shared-state
  safe; cite as a non-item. WhatsApp deferred turns (`after()` queue) are per-process
  but idempotent via `providerMessageId` — cite as safe-by-backstop.

## Target Files & Path Scope
**Create:**
- `docs/multi-instance-audit.md` — the audit table (below) — or fold the table into the
  DECISIONS entry if the team prefers one artifact.
- DECISIONS entry — scale-out checklist for the next instance (each row: shared already
  / fixed here / accepted single-instance constraint with trigger to revisit).
**Modify:**
- `src/lib/server/chat-engine.ts` — turn serialization at N>1: EITHER a DB-level claim
  (e.g. conditional update/"turn lease" on the conversation row) OR an explicit
  documented single-instance constraint — recommend the fix only if it stays small.
- `src/lib/server/config.ts` / docs — `.auth-secret` requirement: env-provided secret
  (D19 precedence already wins) or shared read-only volume; failure mode documented.
**Do Not Modify:**
- `ratelimit.ts`/`ratelimit-async.ts` backends (ISSUE-010 owns them), `retention.ts`
  (verified safe — no lock to add), `ai-provider.ts` breaker semantics (document only),
  `auth.ts` session storage, ISSUE-014's schema work.

## Detailed Technical Requirements
1. Audit table columns: state item → location (file:line) → per-instance? → impact at
   N>1 → resolution (fixed / documented constraint). Minimum rows: rate-limit Maps (→010),
   rate-limit circuit breaker, `turnLocks`, AI provider breaker, sweeper overlap,
   `.auth-secret`, FS caches (`.next` — dev-only turbopack cache; standalone prod serves
   from memory/standalone output), sessions (safe), WhatsApp `after()` queue (safe by
   idempotent backstop).
2. Every remaining per-instance item lands in one of exactly two buckets: fixed here
   (small, verified) or a written single-instance constraint with the observable
   failure mode and the trigger to revisit.
3. Sweeper overlap: record the verified evidence (retention.ts:21-22, :37-46) in the
   table — do not add a lock that isn't needed.
4. `.auth-secret` row must state the requirement positively: all instances serve the
   SAME secret (env per D19, or shared volume) — per-instance generation is the bug.
5. DECISIONS checklist must be actionable: someone standing up instance #2 follows it
   top-to-bottom with no other document needed.

## Implementation Constraints
- No Redis beyond what ISSUE-010 already introduces; no new infrastructure dependencies.
- Do not run two dev servers against one DB in the sandbox as a "fix" — two-instance
  smoke is only valid when a fix actually lands (e.g. 010's Redis 429 seen via either
  instance), and even then on a scratch DATABASE_URL. Sandbox law: no `next build`/
  restarts beside the dev server (D18b).
- Out of scope: actually running N instances in production, Postgres migration (014),
  object storage (015), container orchestration (assessment: N/A — single standalone
  node is the proven path, D2).

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
rg -n 'turnLocks|new Map' src/lib/server/chat-engine.ts | head -5     # locate + confirm state
rg -c 'per-instance|single-instance|N>1' docs/multi-instance-audit.md # table populated
rg -n 'sweeper|retention' docs/multi-instance-audit.md                # evidence cited
# If a turn-serialization fix lands: two-process smoke on a scratch DB showing no
# interleaved turns (or the documented-constraint rationale pasted instead)
```

## Acceptance Criteria
- [ ] Audit table committed covering all minimum rows with file:line evidence; every
      item resolved as fixed or documented constraint (no "unknown" cells).
- [ ] Sweeper overlap recorded as verified-safe with the cited lines.
- [ ] `.auth-secret` shared-secret requirement documented (env/volume), failure mode named.
- [ ] `turnLocks` fixed (DB-level serialization) or explicitly documented as a
      single-instance constraint with its failure mode.
- [ ] DECISIONS scale-out checklist entry; `bun run lint` 0 errors · typecheck exit 0.

## Context & Hints for AI Agents
- Cheap correct fixes beat clever ones: for `turnLocks`, a conditional UPDATE claiming
  the conversation (`WHERE handling = 'IDLE'`-style state machine) already half-exists
  in the chat turn flow — read `runChatTurn` before inventing a lease table.
- The AI breaker being per-instance is FINE (document it): worst case is duplicate
  half-open probes, never wrong results.
- The audit doc is the deliverable most likely to be skimmed — keep the table tight and
  evidence-first, matching REPOSITORY_ASSESSMENT.md's voice. Depends on ISSUE-010
  (rate-limit rows reference its landed outcome); consumed by ISSUE-036 + ISSUE-034.

## Acceptance Criteria — RESULT
- [x] Audit table committed covering all minimum rows with file:line evidence; every
      item resolved as fixed or documented constraint (no "unknown" cells).
      → `docs/multi-instance-audit.md`: 11 rows (rate-limit Maps, Redis breaker,
      `turnLocks`, AI breaker, sweeper, `.auth-secret`/crypto key, sessions,
      WhatsApp `after()` queue, D16 reservations, memoized clients, FS caches)
      + extras found by a repo-wide module-level-state sweep.
- [x] Sweeper overlap recorded as verified-safe with the cited lines
      (retention.ts:38-46 single-flight + :72-104 cutoff-keyed deleteMany).
- [x] `.auth-secret` shared-secret requirement documented (env per D19 / shared
      read-only volume), failure mode named (cross-instance `enc1:` decryption
      breakage — sessions unaffected, they never use AUTH_SECRET).
- [x] `turnLocks` explicitly documented as a single-instance constraint with its
      failure mode (interleaved/out-of-order replies, double handling flips, both
      turns bill — D16 still bounds quota) + trigger to revisit (D22 row 3: DB
      turn-lease lands with ISSUE-014's schema work).
- [x] DECISIONS D22 scale-out checklist entry (top-to-bottom, actionable);
      `bun run lint` 0 errors · typecheck exit 0.

## Execution record (2026-11-07)

- Branch `audit/issue-017-multi-instance-state`. Docs-only change (audit doc +
  D22 ADR + index/README rows); zero runtime code modified — load-validate
  skipped (no memory/hot-path change), browser check N/A (no UI surface).
- Evidence sweep: every module-level `Map`/`let` state in `src/lib/server/**` +
  `src/app/api/**` enumerated (grep `^const .*new Map|^let `), each mapped to a
  row. AUTH_SECRET consumer audit: only `crypto.ts` field encryption (scrypt)
  — sessions use random tokens + SHA-256-at-rest, unaffected.
- `turnLocks` decision rationale: a correct cross-instance lease requires a
  claim column; adding one now = hot-path schema change colliding with
  ISSUE-014's scope (issue's own Do-Not-Modify). Documented-constraint path
  chosen per the issue's "recommend the fix only if it stays small" clause.
- Verification: `bun run lint` → 0 errors; `bun run typecheck` → exit 0;
  `rg -c 'per-instance|single-instance|N>1' docs/multi-instance-audit.md` →
  populated; README/AGENTS ADR ranges updated to D1–D22.
