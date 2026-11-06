# 017 — Multi-instance shared-state audit

| | |
|---|---|
| **Epic** | EP4 — Data & scale |
| **Labels** | `infra` `quality` |
| **Priority** | P2 |
| **Estimate** | M |
| **Depends on** | — |

## Problem
Several subsystems assume a single instance. Run two app instances and behavior
silently diverges: rate-limit Maps are per-process (issue 010 fixes that), the
retention sweeper starts in every process, `.auth-secret` is a per-deployment
file (D19), and any in-memory session or FS cache is unshared. No single
document says which single-instance constraints are real versus incidental.

## Context
- `src/instrumentation.ts` claims sweeper overlap "simply no-ops" — verify, don't trust
- `src/lib/server/ratelimit.ts` / `ratelimit-async.ts`: in-memory Maps, ~5000-key self-clean (D18: not the OOM cause)
- Production-scale framing assumes 014 (Postgres); 010 covers the rate-limit backend

## Acceptance criteria
- [ ] Audit table: state item → location → per-instance? → impact at N>1 → fix landed or single-instance constraint documented
- [ ] Minimum items covered: rate-limit Maps (→ 010), FS caches, sweeper overlap, `.auth-secret` file, in-memory sessions if any
- [ ] Sweeper overlap verified safe at N>1 (cutoff-based `deleteMany` idempotent) — or a lock added; evidence in PR
- [ ] `.auth-secret`: requirement that all instances share one secret documented (env-provided per D19), with the per-deployment-file failure mode described
- [ ] Every remaining per-instance item fixed or explicitly listed as a single-instance constraint
- [ ] DECISIONS entry: scale-out checklist for the next instance

## Out of scope
- Actually running N instances in production; Redis beyond rate limiting (issue 010); Postgres migration (issue 014)

## Verification
- `bun run lint && bun run typecheck`
- Where a fix lands: two-instance smoke (two dev servers) shows shared behavior — e.g. 010's Redis-backed 429 observed via either instance
- Audit table + DECISIONS entry reviewed in the PR

## References
- `src/instrumentation.ts`, `src/lib/server/retention.ts`, `ratelimit.ts`, `ratelimit-async.ts`, `config.ts` (D19), issues 010/014, DECISIONS D18/D19
