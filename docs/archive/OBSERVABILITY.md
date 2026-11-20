# Observability — health probes, error tracking & alert policy

Merged (ISSUE-131) from `observability/UPTIME.md` (ISSUE-020) and
`observability/SENTRY.md` (ISSUE-019); originals frozen whole in
`docs/archive/`. Consumers of §1: `scripts/dev-watchdog.sh`,
`scripts/load-validate.sh`, external uptime monitors, restart orchestrators.

## 1. Uptime & health probes — liveness/readiness contract

### Endpoints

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

### Deep check (opt-in)

`HEALTH_CHECK_AI=1` adds an additive `checks.ai` key (`"up" | "down"`) to
`/api/health`: a bounded chat-completion probe (≤2s hard timeout via abort + race,
default OFF). **Do not enable it on monitors that poll readiness every 60s and page on
failures** — a provider hiccup would then page humans even though the app is healthy.
Use it for dashboards/demos where you want provider visibility in the same payload.

The existing keys and status semantics are frozen; additive keys only, never renamed
(`scripts/dev-watchdog.sh` and `scripts/load-validate.sh` parse these responses).

### External uptime monitoring (vendor-neutral recommendation)

- Any HTTP monitor that can poll a URL and alert on status codes works
  (e.g. UptimeRobot/Better Uptime/self-hosted Gatus — no vendor lock-in required).
- Poll **`GET /api/health`** (readiness) every **60s** from outside the network.
- **Alert after 2 consecutive non-200 responses** (one missed poll must not page).
- Poll **`GET /api`** (liveness) from restart orchestrators only — not from alerting.
- Do not enable `HEALTH_CHECK_AI=1` on paging monitors (see above).

### Status logic (unchanged from pre-ISSUE-020)

- `/api/health`: DB `SELECT 1` ok → `200 {ok:true, checks.db:"up"}`; DB error →
  `503 {ok:false, checks.db:"down"}`. `latencyMs` = round-trip duration.
- Non-fingerprinting payload holds (F-20): no version, no uptime seconds.

## 2. Sentry wiring, release tagging & alert policy (ISSUE-019)

Server/client error tracking is **inert unless a DSN is set** — dev,
self-host and sandbox run with zero SDK work. Every statement below reflects
the code as wired; nothing about real dashboard behavior is claimed from a
sandbox that has no DSN (the test-event drill in §2.5 documents what must be
pasted once a DSN exists).

### 2.1 What is wired today

| Surface | File | Gate | Behavior |
|---|---|---|---|
| Server init | `src/instrumentation.ts` | `SENTRY_DSN` set | `Sentry.init` with `release` (`SENTRY_RELEASE`), `environment`, `tracesSampleRate: 0.1`; request-error hook (`onRequestError`) captures route failures (OBS-1) |
| Client boundary init | `src/app/error.tsx`, `src/app/global-error.tsx` | `NEXT_PUBLIC_SENTRY_DSN` set | lazy `Sentry.init` (+ `release` = `NEXT_PUBLIC_SENTRY_RELEASE`) then `captureException(error)` |
| CSP | `src/lib/csp.ts`, `next.config.ts` | `NEXT_PUBLIC_SENTRY_DSN` set | `connect-src` gains `https://*.sentry.io` **conditionally** — CSP is byte-identical when the DSN is absent (verified: `rg -n "sentry.io" next.config.ts src/lib/csp.ts` shows both gates) |
| Retention / lifecycle | `src/instrumentation.ts` + `src/lib/server/lifecycle.ts` | — | untouched by Sentry (D33, OBS-4) |

### 2.2 Source-map strategy (CI-only, req 1)

`next build` runs on GitHub runners only (D18b bans local builds beside the
dev server), so source maps upload in the CI `verify` job right after Build:

- Step "Upload Sentry source maps" runs `bunx @sentry/cli sourcemaps upload
  --org … --project … --release <git sha> .next/static`
- **Strictly additive**: without the `SENTRY_AUTH_TOKEN` repo secret the step
  prints a skip line and exits 0 — tokenless builds succeed unchanged.
- Secrets: `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` are GitHub
  repo secrets, never runtime env (documented in `.env.example`).

### 2.3 Release tagging (req 2)

`SENTRY_RELEASE` = **git sha** everywhere, one value across three surfaces:

1. Server boot: `SENTRY_RELEASE` env read in `instrumentation.ts`
2. Client init: `NEXT_PUBLIC_SENTRY_RELEASE` env (same value, public side)
3. CI upload: `${{ github.sha }}` — identical sha

Naming is consistent with the release flow (ISSUE-005): tags are `vX.Y.Z`,
images are tagged `X.Y.Z`/`X.Y`/sha — Sentry groups on the **sha** because
deploys are image-digest-addressed; the GitHub Release body carries the same
sha. Set `SENTRY_RELEASE=$(git rev-parse HEAD)` and
`NEXT_PUBLIC_SENTRY_RELEASE=$(git rev-parse HEAD)` in the deploy environment
at boot (documented in `.env.example`).

### 2.4 Alert policy (req 3)

Thresholds below are the **starting policy** — tune after the first month of
real signal. Vendor wording kept factual; exact UI paths differ per Sentry
version.

| Alert | Condition (starting point) | Why this shape | Lands where |
|---|---|---|---|
| Error-rate spike | > 50 issues/hour **or** 5× the trailing 7-day hourly median for 15 min | Catches incidents (bad deploy, provider outage) that many small alerts would bury; 7-day median self-adjusts to traffic | Ops email/Slack channel; owner: platform on-call |
| New issue notification | every new issue with ≥ 3 events in 24h | Low-noise gate — one-off noise (bots, extensions) never alerts, real defects repeat | Same channel; owner: platform on-call |
| p95 latency (traces) | p95 > 2 s over 30 min on money routes (`/api/conversations`, widget message, `/api/auth/*`) | Ties to the product promise (24/7 customer service); per-route not global so a slow admin page never pages | Same channel; owner: platform on-call |
| New release health | crash-free session rate < 99% in the hour after a deploy | Deploys are the highest-risk moments (ISSUE-005 flow); an immediate check catches regressions within the hour | Same channel; owner: deployer |

Owner placeholder: **platform on-call** (single-team project; revisit when a
second team exists). All alerts target the same ops channel to keep one
triage surface.

### 2.5 Test-event drill (req 4 — documented, requires a real DSN)

Run this once after setting the DSNs in a non-sandbox environment, and paste
both dashboard links into the release PR:

1. **Server throw**: with `SENTRY_DSN` + `SENTRY_RELEASE=$(git rev-parse HEAD)`
   set, boot the production standalone, then trigger any route that surfaces an
   unhandled error (e.g. call a dev-gated throwing route or temporarily
   add `throw new Error("sentry-drill")` behind a feature flag) — expect the
   issue in the dashboard with environment = `production` and release = the
   booted sha.
2. **Client throw**: with `NEXT_PUBLIC_SENTRY_DSN` +
   `NEXT_PUBLIC_SENTRY_RELEASE` set, open the app, force the error boundary
   (same drill flag client-side) — expect the capture from
   `src/app/error.tsx` with the same release value.
3. **CSP check (req 5)**: with the public DSN set, confirm zero
   `connect-src` violations in the console while events send; with it unset,
   diff the served CSP against the DSN-less baseline — must be
   byte-identical (the gate is conditional at both build sites).

**Sandbox honesty**: no DSN here, so §2.5 has never been executed; the wiring
is verified structurally (grep/typecheck) and the drill is the first
post-DSN step.

### 2.6 Self-verification (executed 2026-11-16)

```
rg -n "SENTRY_DSN|SENTRY_RELEASE" src/instrumentation.ts src/app/error.tsx .env.example
rg -n "sentry.io" next.config.ts src/lib/csp.ts     # conditional gates intact
rg -n "sourcemaps|AUTH_TOKEN" .github/workflows/ci.yml
bun run lint && bun run typecheck
```

## Related

- Runbooks consuming §1: `docs/runbooks/` (ISSUE-021 — gateway-5xx,
  server-down drills). Gate re-check: ISSUE-036 (QUALITY_BASELINE §6).
  Logger tags health 503s: ISSUE-018.
