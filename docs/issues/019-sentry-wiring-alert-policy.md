# 019 — Sentry wiring review + alert policy

| | |
|---|---|
| **Epic** | EP5 — Observability & ops |
| **Labels** | `infra` `quality` |
| **Priority** | P2 |
| **Estimate** | S |
| **Depends on** | — |

## Problem
Sentry is wired ad hoc: server init in `src/instrumentation.ts` gates on `SENTRY_DSN`
(tracesSampleRate 0.1); client init is lazy inside `src/app/error.tsx` only, gated on
`NEXT_PUBLIC_SENTRY_DSN`. There is no release tagging, no source-map upload strategy,
no documented alert thresholds, and no proof that events actually arrive end-to-end.

## Context
- `next.config.ts` opens `connect-src https://*.sentry.io` only when `NEXT_PUBLIC_SENTRY_DSN`
  is set — enabling the client DSN silently changes the shipped CSP
- `@sentry/nextjs` ^11.10.0 already in dependencies; no `SENTRY_RELEASE`/org/project envs exist
- Standalone output (`bun run build` copies `.next/standalone`) — sourcemap upload needs a
  build-time token and must not break tokenless builds (CI sets none)

## Acceptance criteria
- [ ] Source-map strategy decided and documented (`.env.example` + a short note in `docs/`): upload on build via `SENTRY_AUTH_TOKEN`, or explicitly disabled with rationale; `bun run build` succeeds with and without the token
- [ ] `SENTRY_RELEASE` (git sha) set consistently for server + client init; naming matches the 005 release/tag flow
- [ ] Alert policy documented: error-rate threshold (issues/hour), p95 latency via traces, new-issue notifications — with owners and where alerts land
- [ ] Test event E2E: a dev-gated route/script throws on server and client; both events visible in the dashboard with correct release + environment
- [ ] CSP verified with Sentry enabled: pages load and events send with zero console `connect-src` violations

## Out of scope
- Session replay, performance monitoring beyond the existing 0.1 sample rate, structured logs (issue 018)

## Verification
- `bun run lint && bun run typecheck`
- `bun run build` (tokenless) then with `SENTRY_AUTH_TOKEN` set — both green
- Curl the test-event route; confirm server + client events in the dashboard
- `rg "sentry.io" next.config.ts` — CSP gate still conditional on the DSN

## References
- `src/instrumentation.ts`, `src/app/error.tsx`, `next.config.ts` (CSP), `.env.example`
- Issue 005 (release flow/tags)
