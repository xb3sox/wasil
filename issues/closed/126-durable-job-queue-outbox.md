---
name: "Durable job queue + transactional outbox — SQLite-backed v1 (D38)"
id: "ISSUE-126"
labels: ["epic:upgrade-mission", "production-grade", "priority:high", "reliability"]
depends_on: ["ISSUE-120", "ISSUE-121"]
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-126 — Durable job queue + transactional outbox (SQLite v1)

> **Status: CLOSED (verified).** Roadmap priority-1 of the upgrade mission
> (ISSUE-120 §4). NUMBERING NOTE: the audit's roadmap table numbered this
> work "128" and gave 126 to the procedures engine; it is minted as
> ISSUE-126 because issue IDs follow the tracker's next-free counter — the
> roadmap slot and the tracker ID deliberately diverge (recorded in the
> master index and in ISSUE-120's index row context).

## Problem (verified by R-2 review)

Three async surfaces are at-most-once today — a crash silently drops work:

| Surface | Today | Failure mode |
|---|---|---|
| `emitWebhooks` (integrations.ts) | fire-and-forget `void (async…)()` HTTP, zero retries | crash between business commit and delivery loses the org-facing event forever |
| WhatsApp AI-turn drain (webhooks/whatsapp/route.ts) | in-process `after()` post-ack | crash between Meta 200-ack and generation end loses the visitor's answer — no Meta redelivery (we acked) |
| Takeover auto-summary (takeover/route.ts) | best-effort `after()` | crash loses the handoff summary; human starts blind |

ISSUE-129 (knowledge ingestion) and the procedures engine (roadmap 126-slot)
both explicitly ride this queue — sequencing it first is the audit's call.

## Design (D38 contract)

1. **Two tables, two semantics.** `Job` = internal async work (typed
   handlers, retry/backoff, DLQ). `OutboxEvent` = external delivery
   (org-facing webhook events, dispatch passes with backoff). No job-in-job
   recursion.
2. **At-least-once execution.** Attempts increment at CLAIM. Handlers must be
   idempotent — `chat.turn` dedupes via `providerMessageId` find-or-create in
   the engine + a handler-level "already answered" pre-check;
   `conversation.summary` regenerates harmlessly (single UPDATE).
3. **FIFO via monotonic ids.** Job ids are app-minted (`j` + fixed-width
   ts36 + counter + randomness) so the claim scan (`ORDER BY id`) preserves
   multi-message WhatsApp payload order even within one millisecond.
4. **Claiming = optimistic transaction.** Read PENDING+due → conditional
   `updateMany WHERE status=PENDING` → count check. SQLite serializes
   writers; the pattern is portable to PostgreSQL (D31 path: SKIP LOCKED).
5. **Visibility timeout.** RUNNING rows with `lockedAt` older than 5 min are
   returned to PENDING (crashed mid-run). Attempts already counted the
   stalled run, so repeated crashes converge to DEAD.
6. **Backoff.** Jobs: 5s × 2^(n−1), cap 10 min. Outbox dispatch: 30s × 2^(n−1),
   cap 15 min. Outbox retries only while ≥1 endpoint matched AND ALL failed —
   healthy endpoints never get re-spammed for a sibling's outage.
7. **Dead letters.** Jobs: `status=DEAD` + lastError (kept 30d for ops).
   Outbox: `deliveredAt` set + lastError dead-letter note (deliveredAt means
   "removed from queue" — delivered or abandoned; the distinction is
   lastError null vs set).
8. **Stable delivery id.** Webhook body `id` = the OutboxEvent row id,
   constant across retry passes — receivers can dedupe redeliveries of the
   same logical event (pre-126 every attempt had a fresh random id).
9. **Worker runtime.** Single in-process poller started from
   instrumentation.ts (3s interval, unref'd) + a debounced poke on enqueue
   (≈50ms) so WhatsApp latency stays near today's `after()` behavior.
   `JOBS_DISABLED=1` kill-switch. Tick never overlaps itself.
10. **Transactional enqueue.** `enqueueJob({ tx })` lets the takeover route
    mint the summary job INSIDE the takeover transaction (business change +
    job land atomically). WA route enqueues after per-message resolution
    (crash window shrinks from "60s generation" to "one insert").
11. **Retention.** DONE jobs + delivered outbox events pruned after 7d;
    DEAD/dead-lettered kept 30d (DLQ visibility), via the existing sweeper.

## Scope

- **In**: Prisma models Job + OutboxEvent · jobs/ module (types, enqueue,
  handlers, worker) · outbox dispatcher (rewritten emitWebhooks) ·
  deliverToEndpoint extraction (same HMAC + SSRF guard + quarantine law) ·
  engine find-or-create visitor message (idempotent WA turns) · WA route
  enqueue · takeover in-tx enqueue · instrumentation worker boot · retention
  pruning · integration tests (queue semantics + outbox + real-engine turn
  retry) · D38 ADR.
- **Out (documented follow-ups)**: per-endpoint delivery ledger (retry
  individual endpoints) · same-transaction outbox writes at chat-engine call
  sites · Redis/BullMQ swap (D31) · job dashboard UI (observability rides
  roadmap 130 Backstage) · notification durability.

## Verification plan

`bun run verify` (Vitest) + integration pins: claim/success/retry/backoff/
DLQ/permanent-error/stall-recovery/FIFO/unknown-type/malformed-payload ·
real-engine chat.turn happy + duplicate + partial-failure resume · outbox
enqueue/dispatch/signature/stable-id/retry/dead-letter/no-endpoints ·
updated WA routing/replay suites (worker tick replaces after-drain) ·
browser QA on the live sandbox (takeover still works end-to-end, widget
golden path intact, dev server healthy).


## Delivered & verified

**Schema (db:push applied, live + test DBs):** `Job` (app-minted monotonic id —
FIFO inside one millisecond, the multi-message WA payload-order law; attempts
increment at CLAIM; runAt eligibility gate; lockedAt/lockedBy visibility
timeout; lastError; indexes [status,runAt] claim scan + [status,lockedAt]
stalled recovery + [orgId,createdAt]) · `OutboxEvent` (attempts, maxAttempts,
nextAttemptAt backoff gate, deliveredAt = "removed from queue", stable row-id
delivery identity; index [deliveredAt,nextAttemptAt] dispatcher scan).

**Module `src/lib/server/jobs/`:** `types.ts` (JOB_TYPES, zod payload
schemas, PermanentJobError) · `poke.ts` (enqueue→worker wake seam, cycle-free)
· `enqueue.ts` (monotonicJobId exported, tx-aware enqueueJob) ·
`handlers.ts` (chat.turn: providerMessageId pre-check [gte — same-ms reply
law] + engine drain with P2002-as-redundant; conversation.summary:
org-scoped existence check + regenerating generator) · `worker.ts`
(claimNextJob optimistic-tx claim, executeJob done/retry/dead settlement,
recoverStalledJobs 5-min visibility timeout, runWorkerTick with
never-overlap guard, startJobWorker 3s interval + debounced 50ms poke +
JOBS_DISABLED=1).

**Outbox:** `emitWebhooks` persists first (signature unchanged — all 6 call
sites untouched); explicit `nextAttemptAt` (Prisma-engine default collides
with an immediate scan at the same-ms boundary); `outbox.ts` dispatcher
(all-failed-only retry with 30s×2ⁿ⁻¹ cap-15min backoff; ≥1 healthy endpoint
→ delivered; attempt exhaustion → dead-letter note in lastError);
`deliverToEndpoint` extracted from the old `deliver()` byte-for-byte (HMAC
at signing time, SSRF-guarded fetch, OBS-5 quarantine warn).

**Engine:** visitor message is now find-or-create by providerMessageId
(WhatsApp turns re-executable; widget/playground path unchanged — no
provider id, plain create).

**Surfaces migrated:** WA webhook `after()` drains → `chat.turn` jobs
(sequential enqueue preserves payload order; crash window shrinks from the
~60s generation to one insert) · takeover `after()` summary → in-tx
`conversation.summary` enqueue (business change + job land atomically) ·
`emitWebhooks` → outbox. Retention sweeper prunes DONE jobs 7d / DEAD 30d /
delivered outbox 7d. `instrumentation.ts` boots the worker (log-verified on
three sandbox restarts).

**Tests (26 new):** `job-queue.test.ts` (14 — monotonic ids, atomic claim,
FIFO, future-runAt skip, retry+backoff, budget exhaustion → DEAD, permanent
→ immediate DEAD, unknown type, malformed JSON, stall recovery + fresh-lock
immunity, one-tick backlog drain, backoff math) · `outbox.test.ts` (7 —
persist-first row, signed delivery w/ HMAC-over-exact-bytes + stable id,
non-matching/inactive skip, all-failed retry + recovery redelivery,
one-healthy-marks-delivered + sibling failCount, dead-letter exhaustion,
backoff math) · `chat-turn-job.test.ts` (5 — real-engine happy path, FULL
duplicate zero-new-rows, PARTIAL-FAILURE resume without duplication, real
summary generation, deleted-conversation no-op). Updated: whatsapp-routing
(3), whatsapp-replay (4), webhook-replay (6), webhooks (3) — worker ticks
replace after-drains; queue-semantics suites wipe tables in beforeEach
(global scans, cross-suite due-row pollution).

**Verification:** `bun run verify` → **512 passed / 2 todo** (486 + 26), lint
0 errors, tsc clean · i18n 1743 = 1743 (backend-only issue) · tracker PASS ·
browser QA live: takeover → in-tx job → worker claim (attempts 1) → REAL
Arabic AI summary rendered in the details pane ("الزائر تركي يسأل عن توفر
الدفع عند الاستلام في جدة…") + Job row DONE in the live DB · widget golden
path intact (grounded Jeddah-shipping reply, persisted + displayed) · mobile
375 scrollWidth = 375 zero overflow · zero console/page errors · evidence:
`audit/issue-126-{takeover-summary,widget-golden-path}-1440.png`,
`audit/issue-126-widget-mobile375.png`.

**R-2 review fold-in:** M-2 numbering swap recorded (audit doc + this file +
index row). M-3 (conservative capped flag) left as-is — errs safe side.
M-1 (demo-workspace label/version drift) NOT folded here — demo.ts reseed
is demo-content work, deferred to the next demo-surface issue with reasons
(it is not queue work and this issue is already at full scope).

**Deferred (documented in D38):** per-endpoint delivery ledger ·
same-transaction outbox writes at chat-engine call sites · notification
durability · job observability UI (rides roadmap 130 Backstage).
