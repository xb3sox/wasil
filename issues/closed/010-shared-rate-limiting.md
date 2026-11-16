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

---

## Closure — 2026-11-16 (orchestrator + Task T-1 re-certification)

Unified store selection landed and re-certified:

1. **One source of truth**: `ratelimit-async.ts` reads `REDIS_URL` from the zod
   schema export (`./config`) — `rg "process.env.REDIS_URL" src/` → **0 matches**
   outside `config.ts`'s whole-env `safeParse`. The ONE shared in-memory sliding
   window (`memoryRateLimit`: bounded Map, MAX_BUCKETS 5000, opportunistic sweep)
   lives in the async file; `ratelimit.ts` keeps its sync public signature
   (20+ call sites untouched) and delegates; `rateLimitAsync` is a genuine
   re-export. Sync-path design decision: stays in-memory even with REDIS_URL set
   (Redis fixed-window INCR requires async; forcing 20 sync call sites async or
   sync-over-Redis would change latency/failure semantics — documented in D31,
   flipping later is mechanical).
2. **Key registry single-source**: 36-row table in the `ratelimit-async.ts`
   docstring (prefix | limit | identity | hits/window | entry) — all issue-listed
   prefixes + 4 found by grep (`suggest:` `summarize:` `sessrev:` `sesslist:`),
   every number derived from the actual call site; `verify:` dual-use documented
   (userId vs IP identities never collide).
3. **TRUST_PROXY degradation** (F-05 clientIp "local" shared bucket) byte-identical.
4. **`.env.example`** REDIS_URL note states the final behavior.
5. **D31** recorded in DECISIONS.md.

**DoD evidence (exact commands)**
- `bun run lint` → **0 errors / 20 warnings** (none from touched files) ·
  `bun run typecheck` → exit 0 · `bun run test` → **38 files / 362 passed /
  2 todo / 0 failures** (+8 pins in `tests/unit/ratelimit-store.test.ts`:
  re-export identity, config-driven selection — sync never touches Redis even
  when set, memory 429 + window recovery, Redis stub leg (`rl:` INCR, TTL
  re-arm, singleton), dead-Redis fallback + breaker, sweep cap + live-bucket
  survival, F-05 model).
- Live 429 proof (post-restart, current source): 15× `POST /api/auth/login {}` →
  **10× 400 admitted (body zod rejects before the credential check) + 5× 429** —
  exact configured limit, hard stop after.
- `scripts/load-validate.sh` → full pass: Phase A 0 failures, Phase B 0 failures
  (4/4 real AI turns 200), Phase C 9 samples/8 min, verdict
  `VALIDATION COMPLETE: A_fail=0 B_fail=0`.
- **Redis leg: UNVERIFIED (honest)** — no redis-server/redis-cli binary in the
  sandbox; installing violates the no-new-deps law. Adapter is pinned via the
  node-redis stub; D31 records the blocker + the pre-deploy smoke recipe
  (`REDIS_URL=redis://… ` + `redis-cli --scan --pattern 'rl:*'`).

Known residuals (report-only, documented): `verify:` dual-use safe by identity;
with REDIS_URL set a cluster's sync limiters stay per-instance (D31 trade-off);
sweep window-mix edge pinned by test; `config.REDIS_URL` binds at boot.
