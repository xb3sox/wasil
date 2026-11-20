# Uptime & Health Probes — Liveness/Readiness Contract

> Owner: ISSUE-020 · Consumers: `scripts/dev-watchdog.sh`, `scripts/load-validate.sh`,
> external uptime monitors, restart orchestrators.

## Endpoints

| Endpoint        | Kind      | Status           | Body keys (frozen)                              | DB access |
| --------------- | --------- | ---------------- | ----------------------------------------------- | --------- |
| `GET /api`      | Liveness  | always `200`     | `ok`, `service`                                 | never     |
| `GET /api/health` | Readiness | `200` up / `503` down | `ok`, `service`, `checks.db`, `latencyMs` (+ additive keys only) | `SELECT 1` every call |

- **Liveness** answers "is the process up?" — reserved for restart orchestrators
  (Kubernetes `livenessProbe`, Docker healthcheck). It never gates traffic and never
  touches the DB, so it cannot flap.
- **Readiness** answers "can this instance serve?" — the DB round-trip decides
  `200`/`503`. A briefly busy DB makes the instance read as not-ready (correct:
  monitors stop sending traffic; orchestrators do **not** restart on readiness
  failures).
- Both endpoints send `Cache-Control: no-store` — probes must never be served from a
  cache.

## Deep check (opt-in)

`HEALTH_CHECK_AI=1` adds an additive `checks.ai` key (`"up" | "down"`) to
`/api/health`: a bounded chat-completion probe (≤2s hard timeout via abort + race,
default OFF). **Do not enable it on monitors that poll readiness every 60s and page on
failures** — a provider hiccup would then page humans even though the app is healthy.
Use it for dashboards/demos where you want provider visibility in the same payload.

The existing keys and status semantics are frozen; additive keys only, never renamed
(`scripts/dev-watchdog.sh` and `scripts/load-validate.sh` parse these responses).

## External uptime monitoring (vendor-neutral recommendation)

- Any HTTP monitor that can poll a URL and alert on status codes works
  (e.g. UptimeRobot/Better Uptime/self-hosted Gatus — no vendor lock-in required).
- Poll **`GET /api/health`** (readiness) every **60s** from outside the network.
- **Alert after 2 consecutive non-200 responses** (one missed poll must not page).
- Poll **`GET /api`** (liveness) from restart orchestrators only — not from alerting.
- Do not enable `HEALTH_CHECK_AI=1` on paging monitors (see above).

## Status logic (unchanged from pre-ISSUE-020)

- `/api/health`: DB `SELECT 1` ok → `200 {ok:true, checks.db:"up"}`; DB error →
  `503 {ok:false, checks.db:"down"}`. `latencyMs` = round-trip duration.
- Non-fingerprinting payload holds (F-20): no version, no uptime seconds.

## Related

- Runbooks consuming this split: `docs/runbooks/` (ISSUE-021 — gateway-5xx,
  server-down drills).
- Gate re-check: ISSUE-036. Logger tags health 503s: ISSUE-018.
