# T-1 — ISSUE-010 Unify rate limiting; Redis adapter via config — work record

## Outcome: COMPLETE (all work items; Redis live leg honestly UNVERIFIED — no Redis binary in sandbox)

## Design decision for the sync path (the one judgment call)

`ratelimit-async.ts` is now THE unified store module (owns the shared in-memory
sliding window AND the Redis INCR+TTL adapter + breaker); `ratelimit.ts` is a
sync facade: `rateLimit()` delegates to the shared `memoryRateLimit`, and
`rateLimitAsync` is a genuine re-export (issue sanity check: both `typeof ===
"function"` from `ratelimit.ts`). **The sync pair deliberately stays in-memory
even when REDIS_URL is set**: a Redis fixed window needs an awaited INCR
round-trip; 20+ call sites hold the sync signature and the issue forbids
forcing them async or accepting sync-over-Redis latency/failure-posture
changes. Direction chosen for the helper extraction: async file holds the
store, sync file imports from it — one-directional dependency, no import
cycle, and the async file "remains the single adapter implementation" per the
issue's modify list. The previously duplicated memory windows are merged into
ONE bounded Map (MAX_BUCKETS 5000, opportunistic sweep — D18 law) shared by
both entry points; individual key behavior unchanged (live buckets never
swept). Zero behavior change when REDIS_URL unset: same keys, limits, windows,
429 shapes; sandbox .env has no REDIS_URL (default posture unchanged).

## What changed (files)

- `src/lib/server/ratelimit-async.ts` — reads REDIS_URL from `./config` only
  (direct `process.env.REDIS_URL` at :145 deleted); docstring rewritten as the
  single-source KEY REGISTRY (36 rows, below) + sync-path rationale;
  `memoryRateLimit` exported for the facade; `__memoryStoreSize()` diagnostics
  probe added (used by the sweep-cap test). Redis adapter internals untouched
  (rl: prefix, INCR, TTL re-arm on ttl<0, 2s connect timeout, 30s breaker,
  bounded reconnect strategy, throttled warnings).
- `src/lib/server/ratelimit.ts` — sync facade; `rateLimit` → shared
  `memoryRateLimit`; re-exports `rateLimitAsync`; docstring points at the
  registry; `clientIp`/F-05 TRUST_PROXY model byte-identical.
- `tests/unit/ratelimit-store.test.ts` — NEW, 8 tests (see Tests).
- `docs/decisions/DECISIONS.md` — D31 entry appended.
- `.env.example` — REDIS_URL note now states the final behavior (async →
  Redis; sync stays in-memory; unset = single-instance memory).
- NO call-site edits (grep re-verified all 22 sync + 9 async import sites keep
  their exact limits/windows/keys); guard.ts/usage.ts/watchdog/load-validate
  untouched; no new runtime deps; strict TS, no `any`.

## Key registry

Held in the `ratelimit-async.ts` module docstring (single source; ratelimit.ts
references it). 36 rows covering EVERY verified prefix — the issue list plus
four more found by grep over all call sites: `suggest:` `summarize:`
`sessrev:` `sesslist:`. Format: prefix | limit | identity | hits/window |
entry(sync|async). Identities derived from the actual key templates (clientIp,
userId, orgId, connection id, raw email, Riyadh dayKey); no numbers guessed.
Note documents the intentional `verify:` reuse (resend-verification per-userId
3/60min async vs email-verify per-IP 10/60s sync — identities never collide).

## Tests (8, all green)

`tests/unit/ratelimit-store.test.ts` — config module mocked per existing test
patterns (config.ts is a module-level zod parse; the hoisted mock namespace is
the exact seam the unification establishes — the unit under test only sees
config exports, never process.env): (a) entry pair + genuine re-export
identity (`rl.rateLimitAsync === rla.rateLimitAsync`); (b) selection derives
from config.REDIS_URL — redis stub `createClient` throws if touched when unset
(sync AND async), sync never touches redis even when set (D31 trade-off pin);
(c) memory 429 after exhaustion + recovery after the window (sync and async);
(d) Redis leg via stub: `rl:` prefix INCR, TTL re-arm via EXPIRE when ttl<0,
over-limit retryAfterSec from TTL, singleton connect; (e) dead Redis → memory
fallback resolves (no rejection), breaker prevents reconnect storm within 30s;
(f) bounded-Map sweep caps the shared store at 5000 and keeps live buckets
(existing sweep semantics pinned: threshold compares against the CURRENT
call's window); (g) F-05 TRUST_PROXY degradation (gateway headers vs shared
"local" bucket).

## Verification (exact outputs)

- `bun run lint` → exit 0, **0 errors, 20 warnings — all pre-existing, none in
  touched files** (grep over lint output for ratelimit/config: no matches).
- `bun run typecheck` → exit 0 (`tsc --noEmit`, no output).
- `bun run test` → **38 files passed | 1 skipped; 362 tests passed | 2 todo**,
  0 failures (12.9s). New file: 8/8.
- `rg -n "process.env.REDIS_URL" src/` → **0 matches** (stricter than the
  expected "exactly one site": config.ts consumes the whole `process.env`
  object via `envSchema.safeParse(process.env)` at config.ts:43 and exports
  REDIS_URL at :118 — there is no literal `process.env.REDIS_URL` anywhere;
  the pre-change single match was the deleted ratelimit-async.ts:145).
- Issue sanity check `bun -e 'import("./src/lib/server/ratelimit.ts")'` →
  `function function` (run with `--conditions react-server`: bare `bun -e`
  resolves the `server-only` package to its client trap for ANY server module,
  pre-change included — environment quirk, not a code defect).
- 429 proof (`login:` bucket, 10/5min, memory backend): 30× POST /api/auth/login
  with `{}` → **10× 400 then 20× 429**. Note: the task template predicted
  "401s then 429s" — actual first phase is 400 because `{}` fails the
  email/password zod schema BEFORE the credential check; the transcript still
  proves the limiter (exactly the configured 10 requests admitted, then hard
  429s). Running :3000 serves the pre-change production artifact (D23; rebuild
  banned) — valid evidence because the change is behavior-neutral with
  REDIS_URL unset, and this artifact is what the AC transcript exercises.
- Redis availability: `which redis-server redis-cli` → both not found;
  PING probe → NO_REDIS. **Redis leg: UNVERIFIED live** (exact blocker: no
  Redis binary/daemon in this sandbox). Adapter pinned via node-redis stub;
  pre-deploy smoke test on any Redis host: `REDIS_URL=redis://…` restart-free
  scratch process → same 429; `redis-cli --scan --pattern 'rl:*'`.
- `scripts/load-validate.sh` — READ first: needs only :3000 (no build, no
  external services beyond the runtime AI provider) → RAN to completion
  (~8.5 min). Results: **Phase A 0 failures** (12/12 routes 2xx incl.
  demo-login), **Phase B 0 failures** (4/4 real AI widget turns → 200,
  3.3–5.2KB SSE bodies), Phase C 9 samples over 8 min: anon ranged
  1393–2445MB with **3 watchdog RSS-guard restarts** (health/home stayed 200
  through every restart; steady-state after each restart ~1.7GB, best sample
  1393MB). Script verdict: `VALIDATION COMPLETE: A_fail=0 B_fail=0`. Honest
  caveat: the "anon steady ≤1.6GB" pass line was exceeded at t+0..t+2 (~2.4GB)
  and t+6..t+7 (~2.3GB) — this is the PRE-EXISTING artifact's memory profile
  under load (:3000 serves the pre-change standalone build, D23; rebuild is
  banned), not this change — the restarts are the watchdog's designed action,
  and no unexplained process death occurred.

## Not completed / honest residuals

- Live-Redis verification impossible in-sandbox (no binary, cannot install —
  no new runtime deps/daemons per D18); recorded UNVERIFIED in D31 with the
  exact blocker and the smoke-test recipe.
- `__memoryStoreSize()` is a new (tiny) export on the unified module —
  diagnostics/test probe; not part of the limiter contract, documented as such.

## Adjacent risks (report-only)

1. `verify:` prefix is shared by two policies (per-userId resend 3/60min
   async; per-IP email-verify 10/60s sync). Keys never collide today
   (userId vs IP formats), but a future "verify:<something>" that can be both
   would need a sub-prefix; registry row documents this.
2. With REDIS_URL set, sync limiters remain per-instance (documented D31
   trade-off). A cluster deployment that adds instances gets cluster-shared
   async auth limiters but still per-instance sync widget/dashboard limiters —
   acceptable incremental posture; flipping sync call sites to async later is
   mechanical per issue hint.
3. The bounded sweep compares against the CURRENT call's window (pre-existing
   semantics, now pinned by test): many small-window buckets are only swept by
   a small-window call after the 5000 threshold is crossed. Memory stays
   bounded in practice (sweep runs on every crossing) but a hostile mix of
   distinct windows could hold up to ~5000×(distinct windows) keys transiently.
   No action taken — behavior preservation was the constraint.
4. config.REDIS_URL is parsed once at boot (module-level zod parse) — changing
   REDIS_URL requires a process restart (same as every other config var; the
   old code also effectively bound at first Redis use).

---

# RE-VERIFICATION PASS (T-1, second run, 2026-11-16 ~03:15-03:32 UTC)

Independent re-verification of every artifact and command in this record —
NOT assumed from the prior run. Implementation state found complete and
correct on disk (no edits required this pass). All outcomes reconfirmed.

## Re-verified outputs (exact)

- `bun run lint` → **0 errors, 20 warnings** (identical to prior run; grep of
  lint output for `ratelimit|server/config` → **no matches** — no warnings in
  touched files).
- `bun run typecheck` → exit 0 (`tsc --noEmit`, silent).
- `bun run test` → **38 files passed | 1 skipped (39); 362 tests passed |
  2 todo (364), 0 failures** (6.63s). Includes `tests/unit/ratelimit-store.test.ts` 8/8.
- `rg -n "process.env.REDIS_URL" src/` → **0 matches** (config.ts consumes the
  whole `process.env` via `envSchema.safeParse(process.env)` at config.ts:43
  and exports `REDIS_URL` at :118 — no literal read anywhere else).
- Key registry row count re-counted: **36 rows** in the ratelimit-async.ts docstring.
- Issue sanity check: `bun --conditions react-server -e 'import("./src/lib/server/ratelimit.ts")…typeof'`
  → **`function function`** (bare `bun -e` still needs the react-server
  condition: `server-only` resolves to its client trap otherwise — env quirk).
- Redis availability re-probe: `which redis-server redis-cli` → both not
  found; PING probe → **NO_REDIS**. Redis leg remains **UNVERIFIED live**
  (blocker unchanged: no Redis binary/daemon in sandbox, cannot install).
- **429 proof re-run — now on CURRENT SOURCE.** :3000 currently runs legacy
  `next dev` (no `.next/standalone/server.js` exists anymore), so the
  transcript below exercises the unified modules directly via Turbopack dev,
  strengthening the prior run's evidence (which hit the then-standing
  standalone artifact): 30× POST /api/auth/login `{}` → **10× 400 then 20× 429**
  (`login:<ip>` limit 10/5min via the unified async pair; 400 = body zod
  rejects `{}` before the credential check — 401 never appears for empty body).
- `scripts/load-validate.sh` re-run to completion (~8.5 min): **Phase A
  0 failures** (12/12 routes 2xx incl. demo-login), **Phase B 0 failures**
  (4/4 real AI widget turns → 200, 2.5–5.0KB bodies), Phase C 9 samples/8 min:
  **3 watchdog RSS-guard restarts** (5460→6082→6326→6681) with health AND home
  200 through every restart; anon ranged 101–2251MB (best 101MB right after a
  restart; steady ~1.8–2.25GB — the "≤1.6GB steady" pass line still exceeded at
  several samples; same pre-existing memory profile as the prior run's caveat,
  now in legacy-dev mode whose boot baseline is documented ~1.8GB in the
  watchdog v5 notes). Verdict: **`VALIDATION COMPLETE: A_fail=0 B_fail=0`**.
- Infra note (not caused by this change): :3000 died twice during this session
  (RSS guard; observed 03:17/03:19/03:22 watchdog log entries) and the watchdog
  recovered it each time within ~2 min; all probes above were taken against
  the recovered server.

## Conclusion

ISSUE-010 state: **COMPLETE, re-verified end-to-end**. Nothing modified in this
pass — zero diffs to src/, tests/, docs/, .env.example. Downstream consumers
(ISSUE-017 audit) can rely on the contracts pinned in
`tests/unit/ratelimit-store.test.ts` and the D31 decision record.
