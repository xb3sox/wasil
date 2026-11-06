# 018 — Structured logging + request IDs

| | |
|---|---|
| **Epic** | EP5 — Observability & ops |
| **Labels** | `infra` `quality` |
| **Priority** | P1 |
| **Estimate** | M |
| **Depends on** | — |

## Problem
Server logs are unstructured `console.*` scattered across `src/lib/server/*`; there is no
request correlation ID, so a user-reported failure cannot be tied to log lines. `handleApiError`
(`src/lib/server/http.ts`) logs `[api] unhandled` then returns a generic 500 with no traceable
id. Dev forensics after OOM incidents (DECISIONS D18/D18b) depend on grepping `dev.log` —
harder than it should be.

## Context
- Dev runs `bun run dev` → `| tee dev.log`; watchdog preserves `dev.log.prev` for forensics
- No `src/middleware.ts` exists yet; issue 009 introduces one for CSP nonces — land on the
  same pass or keep this issue standalone (instrumentation fallback)
- `jsonError`/`handleApiError` in `src/lib/server/http.ts` is the single error funnel
- Auth flows log emails/phones — PII must be redacted at the emitter, not per-call

## Acceptance criteria
- [ ] `src/lib/server/logger.ts` emits JSON lines (level, msg, requestId, route, durationMs) and is adopted by `handleApiError` + existing `console.*` call sites in `src/lib/server`
- [ ] Middleware (or instrumentation fallback) generates/propagates `x-request-id` (honoring an inbound value) and echoes it on every response, including error JSON
- [ ] 500 responses carry `requestId`; `src/app/error.tsx` / `global-error.tsx` surface it (AR+EN copy) for support correlation
- [ ] Emitter redacts PII (email/phone/token patterns) — no raw credentials or bearer tokens in any log line
- [ ] Dev console stays readable: pretty human format in development; `dev.log` carries no per-request spam (lifecycle + warn/error only)
- [ ] Watchdog forensics still work: `rg` on `dev.log`/`dev.log.prev` finds requestId-tagged errors; `scripts/load-validate.sh` passes unchanged

## Out of scope
- External log shipping/aggregation (ELK, Datadog), metrics, Sentry events (issue 019)

## Verification
- `bun run lint && bun run typecheck`
- `bun run dev` then `curl -si localhost:3000/api/health | grep -i x-request-id`
- `tail dev.log` shows JSON lines containing the same requestId; force a 500 path and match it
- `bash scripts/load-validate.sh` final run unchanged: health+home 200 at every sample

## References
- `src/lib/server/http.ts`, `src/instrumentation.ts`, `scripts/dev-watchdog.sh`
- DECISIONS D18/D18a/D18b (dev.log forensics), issue 009 (shared middleware pass)
