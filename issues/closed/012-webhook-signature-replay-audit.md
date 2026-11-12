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
- Public/external-payload surface: `/api/billing/webhook`, `/api/webhooks/whatsapp`,
  `/api/v1/messages`, `/api/widget/[publicId]/*`, `/api/cron/retention`, `/api/health`,
  `/api/config`, `/api/billing/plans`. Full table: `docs/security-endpoint-audit.md`.
- ISSUE-027 (live PSP) and ISSUE-030 (WhatsApp production) both consume this contract.

## Target Files & Path Scope
**Create:**
- `docs/security-endpoint-audit.md` — audit table, committed to the repo.
- `src/lib/server/webhook-replay.ts` — replay window + seen-id cache + stale-envelope helper.
- `tests/integration/whatsapp-replay.test.ts` — fail-closed/replay regression pins.
**Modify:**
- `src/app/api/webhooks/whatsapp/route.ts` — timestamp tolerance + replay cache; HMAC
  verification and status codes unchanged.
**Do Not Modify:**
- Stripe verification (`billing/webhook/route.ts`), HMAC logic or fail-closed semantics in
  either webhook, `integrations.ts` requireApiKey, widget session/auth code, guard matrix.

## Detailed Technical Requirements
1. Audit table: every route accepting external payloads → caller → auth mechanism
   → verdict + action. Conclusion recorded: zero endpoints mutate state on
   unauthenticated/unverified payloads.
2. WhatsApp replay tolerance: stale timestamp envelopes acked-but-not-acted (300 s
   tolerance), bounded seen-id cache so a redelivered signed payload within the window is
   a cheap no-op; cache miss stays safe (DB `providerMessageId` dedupe is the backstop).
   Marked on the SUCCESS path only — transient skips (rate limit, unroutable tenant) stay
   unmarked so Meta's redelivery still processes them.
3. Stripe replay: event-id idempotency + already-applied state-skip documented; R3's
   stale-event guards (`event.created` vs `planActivatedAt`, superseded-subscription-id)
   referenced. No code change.
4. Regression tests: missing/tampered/stale/replayed → rejected-or-acked with no state
   change; unconfigured secret → 503 proven via live curl matrix (env-level 503 paths
   cannot be pinned in-suite — single env per worker, see tests/setup/env.ts).
5. Raw-body requirement documented in the audit file.

## Implementation Constraints
- Preserve response codes exactly: Stripe 400 bad signature / 503 unconfigured;
  WhatsApp 401 missing-or-bad signature / 503 unconfigured / 403 failed handshake.
- No state-mutating work before verification in any webhook; Meta's fast-ack rule and
  the `after()` deferral pattern stay.
- Sandbox law: no `next build`/restarts beside the dev server (D18b).
- Out of scope: PSP go-live (ISSUE-027), WhatsApp production approval (ISSUE-030),
  signing outbound deliveries, rate-limit backends (ISSUE-010).

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
# Fail-closed (dev server unconfigured → 503s; configured 401/400 pinned by suite):
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3000/api/webhooks/whatsapp \
  -H 'x-hub-signature-256: sha256=deadbeef' --data '{}'
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3000/api/billing/webhook \
  -H 'stripe-signature: t=1,v1=bad' --data '{}'
rg -c 'HMAC|verdict|none|no-op' docs/security-endpoint-audit.md   # table populated
```

## Acceptance Criteria
- [x] `docs/security-endpoint-audit.md` committed: 86 routes triaged, external-caller
      auth mechanisms named with file:line, conclusion "zero unverified mutation".
- [x] WhatsApp webhook enforces timestamp tolerance (300 s) + replay cache; duplicates
      are idempotent no-ops; HMAC verification and status codes unchanged (diff proves it).
- [x] Stripe replay/idempotency argument documented (event id + state-skip + R3 guards).
- [x] Fail-closed regression tests exist: stale → acked-no-op (no rows), replayed →
      enqueued exactly once, absent/garbage timestamp → still ingests (backstops),
      fresh → ingests (control). `tests/integration/whatsapp-replay.test.ts`.
- [x] Raw-body capture requirement documented in the audit file.
- [x] `bun run lint` 0 errors · `bun run typecheck` exit 0.

## Landed (2026-11-13)
- `src/lib/server/webhook-replay.ts`: `REPLAY_WINDOW_SEC=300`, `markReplaySeen`
  (bounded 10k Map, TTL anchored at first sight, opportunistic sweep), 
  `isStaleWaTimestamp` (absent/unparseable → not stale).
- Route: `timestamp?: string` added to the envelope interface; stale skip after the
  malformed check; `markReplaySeen` at the enqueue point (success path only).
- Suite 265 → **269 tests** (28 files) — all green. Live curl matrix (dev unconfigured):
  wa-no-sig 503 · wa-bad-sig 503 · stripe-bad-sig 503 · health ok. Browser pass:
  login → dashboard AR-RTL renders, zero console errors.
- Unblocks ISSUE-027 + ISSUE-030 (still gated on external credentials).
