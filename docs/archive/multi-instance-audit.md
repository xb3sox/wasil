# Multi-instance shared-state audit (ISSUE-017)

Every piece of per-process state in the server, one row each. Every row is
either **shared already** (no work needed), **fixed** (by a landed issue), or a
**documented single-instance constraint** with its observable failure mode and
the trigger to revisit. Scale-out checklist: `docs/decisions/DECISIONS.md` D22.

Scope note: the proven deployment path is one standalone node (D2). This audit
is what someone standing up instance #2 must resolve first — it does not claim
N instances run today.

| # | State item | Location (file:line) | Per-instance? | Impact at N>1 | Resolution |
|---|------------|----------------------|---------------|---------------|------------|
| 1 | Sync rate-limit windows | `src/lib/server/ratelimit.ts:5` (`buckets` Map) | Yes — sliding-window Map | Each instance counts its own window → effective limit ×N (a 10/min key allows 10 per instance) | **Owned by ISSUE-010** (CLOSED 2026-11-16 — 5a7213f unified store, D31; history preserved): Redis fixed-window backend exists (`ratelimit-async.ts`); 010 moved hot routes onto it |
| 2 | Redis client + its circuit breaker | `src/lib/server/ratelimit-async.ts:72` (`clientPromise`), `:73` (`unhealthyUntil`) | Yes — one client/breaker per process | While Redis is down each instance falls back to its own memory window (limit ×N, same as row 1) and re-probes independently (duplicate reconnects, benign) | **Owned by ISSUE-010**; the per-instance breaker itself is accepted (fail-open, never wrong results) |
| 3 | Per-conversation turn mutex | `src/lib/server/chat-engine.ts:79-106` (`turnLocks` Map, promise-chain mutex) | Yes — serializes turns within one process only | Two instances run concurrent turns on the same thread: interleaved/out-of-order replies, double handling-state flips, both turns bill (quota still bounded by the D16 reservation). Visitor message ordering is not corrupted (each insert is atomic) — the visible damage is reply interleave + duplicate AI replies | **Documented single-instance constraint.** A correct cross-instance lease needs a DB claim column (`turnClaimUntil` conditional-`updateMany` claim/release — the conditional-update pattern already exists in-engine at `chat-engine.ts:665`). Trigger to revisit: before any N>1 rollout, land the lease with ISSUE-014's schema work (D22 row 3) |
| 4 | AI provider circuit breaker | `src/lib/server/ai-provider.ts:105-138` (`breaker` object) | Yes | Each instance opens/closes independently → up to N−1 redundant half-open probes per open window (extra probe traffic during an outage). Never wrong results, no state divergence | **Accepted constraint (documented)** — fail-fast semantics are per-process by design; worst case is duplicate probes |
| 5 | Retention sweeper single-flight | `src/lib/server/retention.ts:38-46` (`running` promise) | Yes — guards overlap within one process only | Two instances sweep concurrently — **safe**: deletes are cutoff-keyed `deleteMany` (idempotent; `retention.ts:72-104`), a duplicate run is a no-op. Each process boots its own timer (`src/instrumentation.ts` — every 6h + boot pass) | **Verified safe at N>1** — no lock to add; cited evidence, not re-derived |
| 6 | `.auth-secret` / field-encryption key | `src/lib/server/config.ts:76-114` (`resolveAuthSecret`), `src/lib/server/crypto.ts:38-58` (scrypt key cache) | Secret is per-deployment (file beside the DB); the scrypt cache is per-process but derives from that secret | **The one hard breakage:** instances that do NOT share the volume/env generate different secrets → different derived keys → instance B cannot decrypt `enc1:` fields written by A (channel tokens, stored API keys fail). Sessions are unaffected (random tokens, SHA-256 at rest) | **Documented requirement (positive form):** all instances must serve the SAME secret — explicit `AUTH_SECRET` env (D19 precedence) or a shared read-only volume holding the `.auth-secret` file. Failure mode if violated: silent `decryptField` failures on cross-read fields. Revisit trigger: any second instance, before first boot (D22 row 1) |
| 7 | Sessions | DB rows, `src/lib/server/auth.ts:87-89` (`hashToken` SHA-256 at rest) | No — DB-backed | Any instance validates any session | **Shared already** — non-item |
| 8 | WhatsApp deferred turns (`after()` queue) | `src/app/api/webhooks/whatsapp/route.ts:84` (drain registered per request) | Yes — `after()` work runs in the receiving process | A Meta retry can drain on a different instance than the original event; no cross-instance ordering. Correctness holds: turns are idempotent via `providerMessageId` uniqueness — the backstop makes double-processing a no-op | **Safe by idempotent backstop** (documented); ordering across instances is not guaranteed and not required |
| 9 | D16 usage reservation (quota TOCTOU fix) | `src/lib/server/chat-engine.ts:372-395` (UsageRecord insert → settle → release) | No — DB rows | Concurrent turns across instances see each other's reservations | **Shared already** (this is D16 working as designed) |
| 10 | Memoized stateless clients | `src/lib/server/ai-provider.ts:98` (ZAI), `src/lib/server/billing.ts:13` (Stripe), `src/app/api/auth/login/route.ts:23` (dummy bcrypt hash) | Yes — lazy singletons | None: clients are stateless; the login memo is a constant hash for timing parity | **Non-item** |
| 11 | Build/FS caches | `.next` dev Turbopack cache (dev-only); standalone prod serves its own built artifact | Yes — per-node | None: each instance runs the same immutable artifact; the dev cache is a dev-only concern | **Non-item** (dev-only; D18 covers the dev-server memory law) |

Bucket check (issue requirement): rows 1–2 = owned by ISSUE-010 (closed 2026-11-16, D31);
row 3 = documented constraint (this issue); rows 4, 6 = documented
constraints/requirements (this issue); rows 5, 7–11 = verified safe / non-items.
No "unknown" cells.

## What this audit did NOT change

- `ratelimit*.ts` backends — ISSUE-010 owns them (rows 1–2 reference its outcome).
- `retention.ts` — verified safe; adding a cross-instance lock would be wrong.
- `ai-provider.ts` breaker semantics — document-only, per the issue.
- Schema — a turn-lease column belongs to ISSUE-014's migration work (D22 row 3),
  not a hot-path schema change here.
