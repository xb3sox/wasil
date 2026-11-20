# Sentry wiring, release tagging & alert policy (ISSUE-019)

Server/client error tracking is **inert unless a DSN is set** — dev,
self-host and sandbox run with zero SDK work. Every statement below reflects
the code as wired; nothing about real dashboard behavior is claimed from a
sandbox that has no DSN (the test-event drill in §5 documents what must be
pasted once a DSN exists).

## 1. What is wired today

| Surface | File | Gate | Behavior |
|---|---|---|---|
| Server init | `src/instrumentation.ts` | `SENTRY_DSN` set | `Sentry.init` with `release` (`SENTRY_RELEASE`), `environment`, `tracesSampleRate: 0.1`; request-error hook (`onRequestError`) captures route failures (OBS-1) |
| Client boundary init | `src/app/error.tsx`, `src/app/global-error.tsx` | `NEXT_PUBLIC_SENTRY_DSN` set | lazy `Sentry.init` (+ `release` = `NEXT_PUBLIC_SENTRY_RELEASE`) then `captureException(error)` |
| CSP | `src/lib/csp.ts`, `next.config.ts` | `NEXT_PUBLIC_SENTRY_DSN` set | `connect-src` gains `https://*.sentry.io` **conditionally** — CSP is byte-identical when the DSN is absent (verified: `rg -n "sentry.io" next.config.ts src/lib/csp.ts` shows both gates) |
| Retention / lifecycle | `src/instrumentation.ts` + `src/lib/server/lifecycle.ts` | — | untouched by Sentry (D33, OBS-4) |

## 2. Source-map strategy (CI-only, req 1)

`next build` runs on GitHub runners only (D18b bans local builds beside the
dev server), so source maps upload in the CI `verify` job right after Build:

- Step "Upload Sentry source maps" runs `bunx @sentry/cli sourcemaps upload
  --org … --project … --release <git sha> .next/static`
- **Strictly additive**: without the `SENTRY_AUTH_TOKEN` repo secret the step
  prints a skip line and exits 0 — tokenless builds succeed unchanged.
- Secrets: `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` are GitHub
  repo secrets, never runtime env (documented in `.env.example`).

## 3. Release tagging (req 2)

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

## 4. Alert policy (req 3)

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

## 5. Test-event drill (req 4 — documented, requires a real DSN)

Run this once after setting the DSNs in a non-sandbox environment, and paste
both dashboard links into the release PR:

1. **Server throw**: with `SENTRY_DSN` + `SENTRY_RELEASE=$(git rev-parse HEAD)`
   set, boot the production standalone, then trigger any route that surfaces
   an unhandled error (e.g. call a dev-gated throwing route or temporarily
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

**Sandbox honesty**: no DSN here, so §5 has never been executed; the wiring
is verified structurally (grep/typecheck below) and the drill is the first
post-DSN step.

## Self-verification (executed 2026-11-16)

```
rg -n "SENTRY_DSN|SENTRY_RELEASE" src/instrumentation.ts src/app/error.tsx .env.example
rg -n "sentry.io" next.config.ts src/lib/csp.ts     # conditional gates intact
rg -n "sourcemaps|AUTH_TOKEN" .github/workflows/ci.yml
bun run lint && bun run typecheck
```
