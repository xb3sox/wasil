# 010 — Shared rate limiting for multi-instance (Redis)

| | |
|---|---|
| **Epic** | EP3 — Security hardening |
| **Labels** | `security` `infra` |
| **Priority** | P1 |
| **Estimate** | M |
| **Depends on** | — |

## Problem
`src/lib/server/ratelimit.ts` and `ratelimit-async.ts` keep per-instance
in-memory Maps (self-cleaning above ~5000 keys). With more than one app
instance, limits are multiplied by instance count and abuse windows reopen on
every restart. DECISIONS D18 already cleared these Maps as the OOM cause — this
is a backend swap behind an adapter, not a policy rewrite.

## Context
- `REDIS_URL` already exists as optional in `src/lib/server/config.ts` (Zod schema + export); document it in `.env.example` (create if missing)
- Rate limits gate auth, widget (public!), and API endpoints — working 429s are the observable contract
- `scripts/load-validate.sh` is the repo's check for server hot-path changes

## Acceptance criteria
- [ ] Adapter interface over the current store (e.g. `incr(key, windowMs) → { allowed, remaining, retryAfterSec }`)
- [ ] In-memory implementation is the default: zero behavior change when `REDIS_URL` is unset
- [ ] Redis implementation selected automatically when `REDIS_URL` is set; client lazy/optional so builds without it are unaffected
- [ ] Per-limit key format documented (namespace, limit name, identity, window TTL)
- [ ] 429 path proven by curl against a real endpoint (auth or widget) on both backends
- [ ] DECISIONS entry records the adapter + Redis trade-off (network hop vs shared state)

## Out of scope
- New or changed limit policies/quotas; billing quota enforcement
- Other shared-state fixes (issue 017); Postgres (issue 014)

## Verification
- `bun run lint && bun run typecheck`
- `for i in $(seq 1 30); do curl -s -o /dev/null -w "%{http_code}\n" -X POST -H 'Content-Type: application/json' -d '{}' http://localhost:3000/api/auth/login; done` → 200/401 then 429 after the configured limit
- Repeat with `REDIS_URL=redis://localhost:6379` (local Redis) → same 429; keys visible via `redis-cli keys 'wasil:rl:*'`
- `scripts/load-validate.sh` if the hot path changed

## References
- `src/lib/server/ratelimit.ts`, `ratelimit-async.ts`, `config.ts` (REDIS_URL), DECISIONS D18, issue 017
