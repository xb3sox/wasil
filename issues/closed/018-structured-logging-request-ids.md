---
name: "Structured logging + request IDs"
id: "ISSUE-018"
labels: ["epic:observability", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-018 — Structured logging + request IDs

## Overview
Server logging is unstructured `console.*` with zero request correlation: a user-reported
failure cannot be tied to log lines. Outcome: a JSON-lines logger (`src/lib/server/logger.ts`)
with level control and PII redaction, and an `x-request-id` that is accepted, generated,
echoed on every response (including error JSON), and stamped on server log lines.

## Current State & Identified Gap
- 30 `console.*` call sites in `src/` (17 in `src/lib/server/*`, verified by grep); no
  structured logger exists; `handleApiError` (`src/lib/server/http.ts:125-131`) logs
  `[api] unhandled` then returns a generic Arabic 500 with no traceable id.
- 0 matches for `x-request-id` anywhere in `src/`; no `src/middleware.ts` exists yet
  (ISSUE-009 introduces one for CSP nonces).
- Dev logs via `bun run dev … | tee dev.log` (package.json:9); forensics after OOM
  incidents (D18/D18a/D18b) depend on grepping `dev.log` / `dev.log.prev` — harder
  than it should be without ids and levels.
- Auth flows log emails/phones — PII must be redacted at the emitter, not per-call.

## Target Files & Path Scope
**Create:**
- `src/lib/server/logger.ts` — level-gated JSON-lines logger: `log(level, msg, fields)`
  plus `logError/logWarn/logInfo/logDebug`; reads level from env (`LOG_LEVEL`, default
  `info` in production / `debug` in development); redaction list applied at the emitter
  (email, phone, bearer/token, authorization headers, password fields).
**Modify:**
- `src/lib/server/http.ts` — `handleApiError`/`jsonError` paths log via the logger with
  `requestId` and echo it in the 500 response body (`details.requestId`) + `x-request-id`
  response header. Error `code` values and `{code,message,details}` shape stay untouched.
- Existing `console.*` call sites in `src/lib/server/*` (http, chat-engine, integrations,
  retention, email, ratelimit-async, audit, ai, demo, config, summary, crypto) — migrate
  progressively; a pure passthrough (`logInfo → console.info`) in dev keeps output readable.
- `.env.example` — document `LOG_LEVEL` (+ `x-request-id` passthrough note).
**Do Not Modify:**
- SSE frame format (`chat-engine.ts` stream events) and the error-codes contract
  (`src/lib/types.ts` API_ERROR_CODES + SSE error map ~:448-459).
- `scripts/dev-watchdog.sh`, `scripts/load-validate.sh` (must pass unchanged).

## Detailed Technical Requirements
1. Middleware-less approach is acceptable: attach the request id inside route handlers via
   the `http.ts` funnel (or `src/instrumentation.ts` boot shim). If ISSUE-009's middleware
   lands first, prefer generating/propagating `x-request-id` there and note the ordering in
   the PR — do not duplicate the logic in two places.
2. Propagation rule: accept an inbound `x-request-id` (length-capped, sanitized to
   `[A-Za-z0-9_-]`), else generate (crypto UUID). Echo on every response header.
3. Line format: one JSON object per line — `ts, level, msg, requestId, route, durationMs`
   (optional fields). No multi-line stack traces: newline-escape or fold into one field.
4. Dev readability: in development the logger may render human-readable prefixes, but the
   `dev.log` file must stay greppable — lifecycle + warn/error only, no per-request spam.
5. Redaction runs centrally in the logger (pattern list: emails, phone numbers, `Bearer …`,
   token/password/secret keys in objects) — adding a call site must not require remembering
   redaction.
6. Migrate call sites in small commits per module; each keeps or improves current log value.

## Implementation Constraints
- Sandbox rules (D18b): no `next build` beside the dev server; do not restart the dev
  server; verify with `bun run lint/typecheck`, live curl against `localhost:3000`.
- Out of scope: external log shipping/aggregation (ELK, Datadog), metrics, Sentry events
  (ISSUE-019), new middleware (ISSUE-009 owns it).
- Backward compatibility: `load-validate.sh` greps must still hit; `dev.log.prev`
  forensics workflow (D18b) must keep working with the new line format.

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
curl -si http://localhost:3000/api/health | grep -i x-request-id      # header echoed
curl -si -H 'x-request-id: test-123' http://localhost:3000/api/health | grep -i x-request-id  # inbound honored
grep -h '"requestId":"test-123"' dev.log | head -3                    # correlated log lines
tail -5 dev.log                                                       # JSON lines, no PII (manual scan)
bash scripts/load-validate.sh                                          # unchanged pass
```

## Acceptance Criteria
- [x] `src/lib/server/logger.ts` exists; all `src/lib/server` `console.*` migrated (or
      thin-wrapped) and `handleApiError` logs with requestId/route/durationMs.
      *Note:* requestId ✅ everywhere (funnel-resolved). `route`/`durationMs` are
      **deferred to ISSUE-009**: an ALS `enterWith` inside the guard does not propagate
      to the caller's continuation, so a middleware-less init cannot span the handler
      body — no guard-level context was shipped (dead code removed). ISSUE-009's
      middleware should forward the id as a REQUEST header; these funnels pick it up
      unchanged, and only it can stamp route/start-time.
- [x] `x-request-id` echoed on every API response; inbound value honored; 500 bodies carry
      `requestId`; no raw PII/tokens in any emitted line.
      *Note:* via the `jsonOk`/`jsonError`/`handleApiError` funnels (~all API responses;
      raw `Response` SSE streams are the documented exception — ISSUE-009 closes that
      gap too). Widget CORS exposes the header (`access-control-expose-headers`).
- [x] Dev console readable; `dev.log` greppable by requestId (verified with the curl above).
      *Note:* ONE compact debug-level access line per response (`api ok`); production
      default level `info` keeps access lines out unless `LOG_LEVEL=debug`.
- [x] `scripts/load-validate.sh` passes unchanged; watchdog forensics (D18b) intact.
      *Evidence (2026-11-07 00:00):* VALIDATION COMPLETE — A_fail=0 (12 routes 2xx),
      B_fail=0 (4 real AI streaming turns 200), anon steady 2296→2307 MB across 8
      samples, no deaths/restarts.
- [x] `bun run lint` 0 errors · `bun run typecheck` exit 0 · SSE/error contracts untouched.
      *Note:* `jsonOk`/`jsonError`/`handleApiError` became async (Promise<Response>);
      plain `return` call sites are transparent, the 17 `withCors(...)`-wrapped widget
      call sites gained `await`. 139 tests green; SSE frames + error-code contract
      untouched (client `view-error-boundary.tsx` console is out of server scope).

## Implementation notes (2026-11-06)
- `logger.ts` is Node & Edge-safe (globalThis.crypto, no node:* imports) so
  instrumentation.ts can use it; Edge branch there imports it dynamically.
- Redaction is emitter-side and central: secret-ish keys (`pass(word)|secret|token|
  authorization|api-key|cookie|credential`) → `[redacted]`; free-text email / Saudi
  phone / `Bearer …` → `[redacted:*]`; Error → `{name,message,stack,code?,status?}`
  (duck-typed to avoid a logger↔http import cycle); depth/array/circular caps.
- Migrated call sites: 11× `src/lib/server/*`, 3× `instrumentation.ts`, 10× route files
  (`billing/webhook`, `webhooks/whatsapp` ×5, `takeover`, `team/invite`, `register`).
- Self-verification evidence: echo/inbound/hostile-id-rejected curls, `grep
  '"requestId":"test-123"' dev.log` hit, PII scan clean, 139 tests green,
  lint/typecheck 0 errors.

## Context & Hints for AI Agents
- `jsonError` (`http.ts:43-45`) is the single error funnel — one edit point covers ~80
  routes; do not add per-route logging.
- Keep the logger dependency-free (no pino/stdlib) — a 60-line module is enough; bun/Node
  both run it.
- Pitfall: `instrumentation.ts` runs on both Edge and Node runtimes (its own guard at :17
  exists for a reason) — don't import node-only modules unguarded there.
- Related: ISSUE-009 (shared middleware pass — coordinate), ISSUE-019 (Sentry release
  tagging can reuse requestId as fingerprint hint), ISSUE-021 (runbooks cite log fields).
