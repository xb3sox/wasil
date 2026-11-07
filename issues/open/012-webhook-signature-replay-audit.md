---
name: "Webhook audit + replay tolerance + tests"
id: "ISSUE-012"
labels: ["epic:security", "agent-ready", "production-grade", "priority:critical"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-012 — Webhook audit + replay tolerance + tests

## Overview
CRITICAL REFRAME: webhook signature verification is already IMPLEMENTED and verified —
do NOT rebuild it. Stripe runs `constructEventAsync` over the exact raw bytes
(`src/app/api/billing/webhook/route.ts:71-74`, 400 on failure :74, 503 unconfigured
:56-58); WhatsApp verifies `x-hub-signature-256` HMAC with `timingSafeEqual`, fail-closed
503 when `WHATSAPP_APP_SECRET` is unset (`src/app/api/webhooks/whatsapp/route.ts:107-119`,
503 at :103-105). Real gaps: no endpoint audit table, no replay tolerance, no regression
tests for the fail-closed paths.

## Current State & Identified Gap
- Raw-body capture already correct in both webhooks (`req.text()` before verification —
  billing :67-68, whatsapp :114); 1MB DoS guards (billing :64-65, whatsapp :111-112).
  Document this requirement; do not refactor it.
- Idempotency exists: Stripe skips already-applied state (:90-91); WhatsApp dedupes on
  `providerMessageId` (:134-135). Stripe event ids make replays naturally idempotent —
  document; WhatsApp has NO timestamp envelope check or replay cache.
- Public/external-payload surface (verified, 85 routes total): `/api/billing/webhook`
  (Stripe HMAC), `/api/webhooks/whatsapp` (Meta HMAC; GET handshake rate-limited :29),
  `/api/v1/messages` (Bearer `wasil_` key — `integrations.ts:30,35`), `/api/widget/
  [publicId]/*` (64-hex session token, hash-at-rest, CORS `assertAllowedOrigin`
  `agent-utils.ts:159`), `/api/cron/retention` (timing-safe `CRON_SECRET`, :29-30),
  `/api/health`, `/api/config`, `/api/billing/plans` (unauthenticated read-only).
- ISSUE-027 (live PSP) and ISSUE-030 (WhatsApp production) both consume this contract.

## Target Files & Path Scope
**Create:**
- `docs/security-endpoint-audit.md` — audit table (below), committed to the repo.
- Replay guard helpers inside the WhatsApp webhook path (timestamp envelope check +
  seen-event cache with TTL) — colocate in `src/lib/server/` (e.g. `integrations.ts`).
- Regression tests for fail-closed paths (structure only until ISSUE-031 lands the
  runner — see Constraints).
**Modify:**
- `src/app/api/webhooks/whatsapp/route.ts` — timestamp tolerance + replay cache; keep
  HMAC verification and status codes exactly as they are.
- `src/lib/server/config.ts` — only if a replay-window constant needs to be configurable
  (default hard-coded is fine).
**Do Not Modify:**
- Stripe verification (`billing/webhook/route.ts` beyond comments), HMAC logic or
  fail-closed semantics in either webhook (do-not-regress list), `integrations.ts`
  requireApiKey, widget session/auth code, guard matrix.

## Detailed Technical Requirements
1. Audit table: every route accepting external payloads → caller → auth mechanism
   (Stripe HMAC / Meta HMAC / API key / session token / CRON_SECRET / none-read-only)
   → verdict + action. Conclusion recorded: zero endpoints mutate state on
   unauthenticated/unverified payloads.
2. WhatsApp replay tolerance: reject payloads whose timestamp (Meta header or envelope)
   is older than a documented tolerance (e.g. 5 min), plus a bounded seen-id cache so a
   redelivered signed payload within the window is a cheap no-op; miss of the cache must
   still be safe (DB `providerMessageId` dedupe is the backstop).
3. Stripe replay: document the event-id idempotency argument in the audit file; no code
   change unless the audit finds a hole.
4. Regression tests target the fail-closed matrix: no signature / tampered / stale /
   replayed → rejected AND no state change; unconfigured secret → 503. If the test
   runner (ISSUE-031) is not yet merged, deliver the tests as `*.test.ts` files plus a
   documented manual curl matrix and wire them in ISSUE-031's suite.
5. Document the raw-body requirement: signatures are computed over exact received bytes;
   any future webhook MUST read `req.text()` before any JSON parsing.

## Implementation Constraints
- Preserve response codes exactly: Stripe 400 bad signature / 503 unconfigured;
  WhatsApp 401 missing-or-bad signature / 503 unconfigured / 403 failed handshake.
  (The old issue's blanket "403 on failure" was inaccurate — codes are per-route.)
- No state-mutating work before verification in any webhook; Meta's fast-ack rule and
  the `after()` deferral pattern (whatsapp :83-90) stay.
- Sandbox law: no `next build`/restarts beside the dev server (D18b).
- Out of scope: PSP go-live (ISSUE-027), WhatsApp production approval (ISSUE-030),
  signing outbound deliveries, rate-limit backends (ISSUE-010).

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
# Fail-closed: whatsapp without configured secret → 503; stripe unconfigured → 503
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3000/api/webhooks/whatsapp \
  -H 'x-hub-signature-256: sha256=deadbeef' --data '{}'
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3000/api/billing/webhook \
  -H 'stripe-signature: t=1,v1=bad' --data '{}'
rg -c 'HMAC|verdict|none' docs/security-endpoint-audit.md   # table populated
```

## Acceptance Criteria
- [ ] `docs/security-endpoint-audit.md` committed: all 85 routes triaged, external-caller
      auth mechanisms named with file:line, conclusion "no unauthenticated mutation".
- [ ] WhatsApp webhook enforces timestamp tolerance + replay cache; duplicates are
      idempotent no-ops; HMAC verification and status codes unchanged (diff proves it).
- [ ] Stripe replay/idempotency argument documented (event id + :90-91 skip logic).
- [ ] Fail-closed regression tests exist (or are delivered ISSUE-031-ready with a curl
      matrix in the PR): missing/tampered/stale/replayed → rejected, no state change.
- [ ] Raw-body capture requirement documented in the audit file.
- [ ] `bun run lint` 0 errors · `bun run typecheck` exit 0.

## Context & Hints for AI Agents
- Start from the audit table; only then touch code — the code delta here is small and
  must stay small (the hardening already exists).
- Meta timestamps arrive in the payload envelope/value metadata; check what the Cloud API
  actually sends before inventing a header. Absent a timestamp field, rely on the replay
  cache + DB dedupe and document why.
- The seen-id cache is per-instance memory (fine for now) — note ISSUE-017. Blocks
  ISSUE-027 + ISSUE-030; tests fold into ISSUE-031.
