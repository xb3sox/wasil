---
name: "Unify rate limiting; Redis adapter via config"
id: "ISSUE-010"
labels: ["epic:security", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-010 — Unify rate limiting; Redis adapter via config

## Overview
Rate limiting is PARTIAL, not missing: two independent implementations exist —
`src/lib/server/ratelimit.ts` (43 ln, sync in-memory sliding window) and
`ratelimit-async.ts` (178 ln, Redis INCR+TTL with memory fallback + 30s circuit
breaker). Per-instance Maps multiply limits by instance count and reopen abuse
windows on restart. Outcome: one shared backend selection, Redis driven through
`config.ts`, one documented key registry, 429 path proven.

## Current State & Identified Gap
- `ratelimit.ts:7` sync `rateLimit(key, limit, windowMs)`; bounded Map (5000 keys,
  opportunistic cleanup :17-22); D18 cleared these Maps as the OOM cause — this is a
  backend unification, not a policy rewrite.
- `ratelimit-async.ts:135` async `rateLimitAsync` — Redis fixed window (`rl:` prefix
  :161, INCR :162, TTL re-arm :165-169), memory fallback, `UNHEALTHY_MS = 30_000`
  breaker (:27), connect timeout 2s (:26).
- GAP: `ratelimit-async.ts:144` reads `process.env.REDIS_URL` DIRECTLY, bypassing the
  zod schema that already declares it optional (`config.ts:23`, export :117). Two files,
  two memory stores, one config bypass.
- Call sites (verified, 20+): widget `session/message/config/rate`, auth
  `login/register/password/forgot/reset/resend-verification/2fa/demo-login`, conversations
  reply+export, leads/data export, whatsapp `simulate/verify/hook`, `/api/v1/messages`,
  knowledge add+reprocess, agents playground, team `invite/transfer-ownership`.

## Target Files & Path Scope
**Create:**
- Nothing (registry documented in the module docstring or `docs/` — prefer in-file).
**Modify:**
- `src/lib/server/ratelimit.ts` — re-export the unified entry points; make the sync
  path delegate to the same store selection as the async one.
- `src/lib/server/ratelimit-async.ts` — read `REDIS_URL` from `./config` (drop the :144
  `process.env` read); remain the single adapter implementation.
- `src/lib/server/config.ts` — only if the REDIS_URL export needs shaping (it already exists).
- `.env.example` — REDIS_URL note already present (:30); confirm it matches final behavior.
**Do Not Modify:**
- Any call-site limits/policies (numbers, windows, keys stay identical), `guard.ts`,
  billing quota (`usage.ts`), `scripts/dev-watchdog.sh`, `scripts/load-validate.sh`.

## Detailed Technical Requirements
1. One shared export pair (`rateLimit`/`rateLimitAsync`) that every call site uses;
   store selection: `REDIS_URL` set → Redis (lazy import, existing breaker/fallback
   semantics preserved); unset → in-memory (existing bounded-Map behavior).
2. Per-limit key registry documented in one place: namespace, limit name, identity
   (IP via `clientIp` F-05 model, userId, orgId, connection id), window, TTL — covering
   all verified prefixes (`wcfg: wpoll: wmsg: worg: wrate: wsession: reply: csv-*: export:
   sim: wa-verify: wa-hook: apiv1: kadd: pg: invite: transfer: login: register: reset:
   pwchange: forgot: verify: 2fa: demo:`).
3. `TRUST_PROXY` degradation (ratelimit.ts:26-42, "local" shared bucket) must survive
   the unification unchanged.
4. Redis behavior under load is UNVERIFIED today — verification must exercise it and
   record the result; if no Redis is available in the environment, record UNVERIFIED
   with the exact blocker in the PR.

## Implementation Constraints
- Zero behavior change when `REDIS_URL` is unset (sandbox default; single-instance in-memory
  stays the default posture — see REPOSITORY_ASSESSMENT exclusions: Redis is not a hard dep).
- Sandbox law: no `next build`/restarts beside the dev server (D18b); run
  `scripts/load-validate.sh` for hot-path changes.
- Out of scope: new/changed limits or quotas, billing metering, other shared-state items
  (ISSUE-017), Postgres (ISSUE-014).

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
for i in $(seq 1 30); do curl -s -o /dev/null -w "%{http_code}\n" -X POST \
  -H 'Content-Type: application/json' -d '{}' http://localhost:3000/api/auth/login; done
# expect: 401/200 early, then 429 after the configured limit
NODE_ENV=development bun -e 'const m=await import("./src/lib/server/ratelimit.ts");
console.log(typeof m.rateLimit, typeof m.rateLimitAsync);'   # both exported
# With a local Redis available: REDIS_URL=redis://localhost:6379 <restart-free check via
# a scratch process> → same 429; keys visible: redis-cli --scan --pattern 'rl:*'
scripts/load-validate.sh   # if the hot path changed
```

## Acceptance Criteria
- [ ] Single unified module pair; no call site imports two divergent limiters; no
      `process.env.REDIS_URL` read outside `config.ts` (grep proves it).
- [ ] In-memory default byte-equivalent; Redis path selected only via config; breaker +
      memory fallback semantics preserved (no unhandled rejection on dead Redis).
- [ ] Key registry documented (every prefix above) in the module or `docs/`.
- [ ] 429 path proven by curl transcript (pasted) on the in-memory backend; Redis path
      verified or explicitly recorded UNVERIFIED with blocker.
- [ ] DECISIONS entry: adapter choice + network-hop trade-off.
- [ ] `bun run lint` 0 errors · `bun run typecheck` exit 0.

## Context & Hints for AI Agents
- Sync callers cannot await — if unification changes the sync signature, the mechanical
  fix is routing sync callers through the in-memory window (unchanged semantics) while
  Redis is reachable only via the async pair; do NOT force 20+ call sites to async.
- Pitfall: `ratelimit-async.ts` intentionally duplicates its memory window — unify or
  explicitly justify keeping two implementations in the DECISIONS entry.
- `clientIp` trust model (F-05) is security-relevant: never key limits on client-controlled
  headers when TRUST_PROXY=false.
- Related: ISSUE-017 (audit consumes this outcome — depends on it), ISSUE-013/014 touch
  `src/lib/server/*` in the same wave — coordinate on `config.ts`.
