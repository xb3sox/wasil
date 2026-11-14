---
name: "Health endpoint depth + uptime monitoring"
id: "ISSUE-020"
labels: ["epic:observability", "agent-ready", "production-grade", "priority:medium"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-020 — Health endpoint depth + uptime monitoring

## Overview
`/api/health` conflates liveness and readiness: it always runs a DB round-trip and returns
503 when the DB is briefly busy, so a booting instance reads as dead to uptime monitors.
Outcome: a documented liveness/readiness split that keeps the existing `/api/health`
response shape intact, an optional env-gated deep check, `no-store` caching, and a
vendor-neutral external uptime recommendation.

## Current State & Identified Gap
- `src/app/api/health/route.ts:10-31`: GET runs `SELECT 1` (parameterized `$queryRaw`),
  returns `{ok, service, checks.db, latencyMs}` with 200/503. Its own doc comment (:7-8)
  names `/api` as the trivial liveness ping — `src/app/api/route.ts` exists — but the
  split is undocumented and liveness has no contract.
- No `Cache-Control` header on health responses.
- Consumers that must keep working unchanged: `scripts/dev-watchdog.sh` (polls health on
  its 15s loop) and `scripts/load-validate.sh` (samples `/api/health`) — D18/D18a.
- F-20: version/uptimeSec deliberately removed from the payload (anti-fingerprinting) —
  verified in the route comment (:25-27); keep it that way.
- No documented external uptime monitoring recommendation.

## Target Files & Path Scope
**Create:**
- `docs/observability/uptime.md` — liveness/readiness contract (paths, codes, shapes),
  deep-check flag semantics, vendor-neutral external monitor recommendation: any HTTP
  monitor polling readiness every 60s, alert after 2 consecutive non-200s; liveness
  reserved for restart orchestrators.
**Modify:**
- `src/app/api/health/route.ts` — add `Cache-Control: no-store` to responses; add the
  optional deep check behind `HEALTH_CHECK_AI=1` (hard timeout ≤2s, off by default);
  document the liveness/readiness split in the route doc comment. Keep the existing
  JSON shape and status logic byte-compatible.
- `src/app/api/route.ts` — only to add/confirm the same `no-store` header and a doc
  comment marking it the liveness ping (no body-shape change without checking consumers).
- `.env.example` — document `HEALTH_CHECK_AI` (default off).
**Do Not Modify:**
- `scripts/dev-watchdog.sh`, `scripts/load-validate.sh` — update only if the response
  shape changes, which this issue deliberately avoids; `Caddyfile` (sandbox gateway).

## Detailed Technical Requirements
1. Readiness stays at `/api/health` exactly as today: same keys (`ok`, `service`,
   `checks.db`, `latencyMs`), same 200/503 semantics, DB check unchanged.
2. Liveness contract: `/api` (or `/api/health?live=1` if `/api` has consumers that forbid
   extension — check before choosing) returns 200 with a minimal body and no DB access;
   documented in `docs/observability/uptime.md`.
3. Deep check: when `HEALTH_CHECK_AI=1`, probe AI-provider reachability with an
   `AbortController` timeout ≤2s; result surfaced as an extra key (e.g.
   `checks.ai`) without altering existing keys; response stays well-formed on timeout.
   Default off so readiness never flaps on provider hiccups.
4. All health variants send `Cache-Control: no-store`.
5. Payload stays non-fingerprinting — no version/uptime additions (F-20 holds).

## Implementation Constraints
- Backward compatibility is the hard constraint: watchdog + load-validate parse these
  responses today; any shape change is a regression. Additive keys only, never renamed.
- Sandbox rules (D18b): no `next build`, no dev-server restarts; no `bun run dev` spin-up
  of a second instance. Stopping the DB to test 503 is out of scope in-sandbox — verify
  status logic by code review + lint/typecheck; the drill belongs in the runbook (ISSUE-021).
- Out of scope: metrics/APM endpoints, public status page, gateway-level checks
  (ISSUE-021 runbooks), signal handlers (ISSUE-034).

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
curl -si http://localhost:3000/api/health | grep -i cache-control      # no-store
curl -s http://localhost:3000/api/health                               # {ok,service,checks.db,latencyMs} unchanged
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api       # 200, no DB dependency
HEALTH_CHECK_AI=1 bun -e 'console.log("flag documented in .env.example")' && rg -n "HEALTH_CHECK_AI" .env.example src/app/api/health/route.ts
bash scripts/load-validate.sh                                           # unchanged pass
```

## Acceptance Criteria
- [x] `/api/health` response shape and codes unchanged (diff of `curl -s` output vs the
      pre-change snapshot shows no key/status drift); `no-store` present.
- [x] Liveness variant documented and returns 200 without touching the DB.
- [x] `HEALTH_CHECK_AI=1` deep check: ≤2s timeout, additive `checks.ai` key, off by default.
- [x] `docs/observability/uptime.md` covers the split, the deep check, and the
      vendor-neutral external-monitor recommendation (60s poll, alert on 2 consecutive
      non-200s).
- [x] Watchdog + load harness untouched and green. `bun run lint` 0 errors ·
      `typecheck` exit 0.

## Context & Hints for AI Agents
- The route comment already sketches the design ("use /api for the trivial liveness
  ping", route.ts:8) — this issue makes it contractual and documented.
- Check `scripts/dev-watchdog.sh` + `scripts/load-validate.sh` greps before choosing the
  liveness path so neither consumer's pattern breaks.
- Pitfall: a "deep" check that runs on every readiness poll turns provider hiccups into
  false-dead alerts — the env flag default-off exists precisely for that.
- Related: ISSUE-021 (gateway-5xx + server-down runbooks consume the liveness/readiness
  split), ISSUE-036 (gate re-checks health), ISSUE-018 (logger tags health 503s).


## Execution record (2026-11-07)

- Branch `feat/issue-020-health-depth`; changes: `src/app/api/health/route.ts`
  (no-store header, doc-comment liveness/readiness contract, `HEALTH_CHECK_AI=1`
  deep probe bounded ≤2s via abort + race, additive `checks.ai`), `src/app/api/route.ts`
  (no-store + liveness doc comment), `.env.example` (flag documented),
  `docs/observability/uptime.md` (contract + vendor-neutral monitor recommendation).
  Watchdog + load-validate untouched (diff verified).
- Evidence: `bun run lint` 0 errors · `bun run typecheck` exit 0 · `bun run test`
  149/149 pass (13 files). Curl: `/api/health` 200 + `cache-control: no-store`, body
  diff vs pre-change snapshot shows no key/status drift (latencyMs excluded as
  per-request); `/api` 200 + no-store, body `{ok,service}` frozen.
- `bash scripts/load-validate.sh`: VALIDATION COMPLETE A_fail=0 B_fail=1; Phase C
  steady anon 1484-1494MB ≤1600MB with health=200 home=200 every sample. B_fail=1
  root-caused to the D18 watchdog restart at 21:28:43 colliding with AI turn 2 at
  21:28:45 (curl 000 while server down) — failing request is the widget-message SSE
  path, untouched by this diff; turns 1/3/4 all 200. Deep-check live probe verified
  by code review + race/abort design per the issue's own verification commands
  (in-sandbox restart with env flag intentionally avoided, D18b).
