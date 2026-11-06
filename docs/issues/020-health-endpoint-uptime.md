# 020 — Health endpoint depth + uptime monitoring

| | |
|---|---|
| **Epic** | EP5 — Observability & ops |
| **Labels** | `infra` |
| **Priority** | P2 |
| **Estimate** | S |
| **Depends on** | — |

## Problem
`/api/health` (`src/app/api/health/route.ts`) conflates liveness and readiness: it always
runs a DB round-trip and returns 503 when the DB is down — a booting or DB-briefly-busy
instance reads as dead to uptime monitors. Its own comment names `/api` as the trivial ping,
but the split is undocumented. No cache headers, no external monitoring recommendation.

## Context
- Consumers that must keep working: `scripts/dev-watchdog.sh` (30s health check) and
  `scripts/load-validate.sh` (samples `/api/health` per minute) — DECISIONS D18/D18a
- F-20: payload deliberately omits version/uptimeSec (anti-fingerprinting) — keep it that way
- Caddy (`Caddyfile`) reverse-proxies `:3000`; gateway 5xx diagnosis is runbook material (021)

## Acceptance criteria
- [ ] Liveness vs readiness split implemented + documented: cheap liveness (no DB) at `/api` or `/api/health?live=1`; readiness keeps the DB check at `/api/health`
- [ ] Optional deep check: AI-provider reachability behind an env flag (e.g. `HEALTH_CHECK_AI=1`), hard timeout ≤2s, off by default so readiness never flaps on provider hiccups
- [ ] `Cache-Control: no-store` on all health variants
- [ ] Payload stays non-fingerprinting — no version/uptime additions (F-20 holds)
- [ ] External uptime monitoring recommendation documented, vendor-neutral: any HTTP monitor polling readiness every 60s, alert after 2 consecutive non-200s; liveness used for restart orchestrators
- [ ] Watchdog + load harness untouched and green (same endpoints, same shapes)

## Out of scope
- Metrics/APM endpoints, public status page, gateway-level checks (issue 021 runbooks)

## Verification
- `bun run lint && bun run typecheck`
- `curl -si localhost:3000/api/health` → 200 with `cache-control: no-store`; liveness variant → 200 with the DB stopped (readiness → 503 at the same moment)
- `HEALTH_CHECK_AI=1` with a bogus provider key → check times out ≤2s, response still well-formed
- `bash scripts/load-validate.sh` final run unchanged: health+home 200 at every sample

## References
- `src/app/api/health/route.ts`, `scripts/dev-watchdog.sh`, `scripts/load-validate.sh`, `Caddyfile`
- DECISIONS D18/D18a (watchdog), issues 006/021 (agent + ops context)
