# Security Endpoint Audit — external-payload surface (ISSUE-012)

Every route accepting payloads from callers outside the authenticated dashboard
session. **86 of 100 `route.ts` files triaged** (2026-11-13; the untriaged
remainder are session/CSRF-guarded dashboard routes — `guard.ts` D15, org
scoping resolved server-side only — plus routes added after the triage:
job-queue/outbox era + mission surfaces, **unaudited — re-triage filed as
ISSUE-127**). **Conclusion (as of the 2026-11-13 triage): zero endpoints
mutate state on unverified payloads.** Every mutating endpoint names a
credential below.

## Raw-body requirement (binding on all future webhooks)

Signatures are computed over the **exact received bytes**. Any webhook handler
MUST `await req.text()` into a variable BEFORE any JSON parsing or framework
body consumption, and verify the signature over that string. Existing proof:
`billing/webhook/route.ts` (:69 raw read precedes `constructEventAsync` :72)
and `webhooks/whatsapp/route.ts` (:123 raw read precedes the HMAC :124-128).
Both also refuse bodies > 1 MB before buffering (413).

## Audit table

| Endpoint | Caller | Credential mechanism | Verdict / action |
|---|---|---|---|
| `POST /api/billing/webhook` | Stripe | HMAC over raw bytes via `constructEventAsync` (billing/webhook/route.ts:72, `STRIPE_WEBHOOK_SECRET`); 400 on bad sig :75-77; 503 unconfigured :57-58; 413 oversize :66 | Verified fail-closed. No code change. |
| `POST /api/webhooks/whatsapp` | Meta Cloud API | `X-Hub-Signature-256` HMAC, constant-time compare (webhooks/whatsapp/route.ts:122-128); 401 missing/bad :117,:128; 503 unconfigured :112-114; 413 :121 | Verified fail-closed + replay tolerance (below). |
| `GET /api/webhooks/whatsapp` | Meta handshake | timing-safe `hub.verify_token` match via `verifyTokenHash` SHA-256 (:31-42) + legacy timing-safe compare (:57-63); rate-limited 30/60s (:31); 403 otherwise | Verified. |
| `POST /api/v1/messages` | External API consumers | Bearer `wasil_` key — hashed lookup, org resolution, scope + suspension gate in `requireApiKey` (integrations.ts:32+; route:43) | Verified. |
| `POST /api/widget/[publicId]/messages` | Website visitors | 64-hex session token, hash-at-rest — conversation row matched on `sessionTokenHash` (widget/[publicId]/messages/route.ts:60); publicId-scoped agent | Verified. |
| `GET|POST /api/widget/[publicId]/config|rate` | Website visitors | publicId read-only config; CORS `assertAllowedOrigin` (agent-utils.ts:159); rate POST bound to an existing tokened conversation | Verified. |
| `POST /api/cron/retention` | Scheduler | Timing-safe `CRON_SECRET` compare (cron/retention/route.ts:29-33); 404 missing/mismatch; disabled in production without secret; DEMO_MODE exemption removed (R3) | Verified. |
| `GET /api/health` · `/api/config` · `/api/billing/plans` | Anonymous | None — read-only, no state mutation, no PII | Safe by construction. |

## Replay posture

- **Stripe:** naturally idempotent — event ids + the route's already-applied
  state-skip logic; R3 added stale-event guards (`event.created` vs
  `planActivatedAt`, superseded-subscription-id checks). Redelivery of a valid
  signed event is a state no-op. No further code change.
- **WhatsApp (this issue):** three layers — (1) envelopes older than
  `REPLAY_WINDOW_SEC` (300 s, `webhook-replay.ts`) are acked but not acted on;
  (2) a seen-id cache marks processed ids on the success path, so redeliveries
  inside the window are cheap no-ops (also closes the in-flight `after()` drain
  race the DB alone cannot); (3) `Message.providerMessageId` unique dedupe is
  the permanent backstop — a cold cache is always safe. Transient skips (rate
  limit, unroutable tenant) stay unmarked so Meta's redelivery still processes
  them. Regression pins: `tests/integration/whatsapp-replay.test.ts`.

## Known limitation

The seen-cache is per-instance memory (single-node truth; the DB dedupe makes
multi-instance drift harmless). Redis-backed unification is ISSUE-010/017.
