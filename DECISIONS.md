# Wasil AI — واصل AI — DECISIONS.md

Recorded decisions with rationale. Each entry states alternatives considered and consequences.

## D1 — Foundation: equivalent stack instead of TurboStarter Core Kit
- **Decision:** Build the platform on the sandbox-provided Next.js 16 (App Router) + TypeScript + Tailwind 4 + shadcn/ui + Prisma/SQLite + TanStack Query + z-ai-web-dev-sdk.
- **Why:** The mandate specifies TurboStarter Core Kit, but it is a paid/licensed starter not present in this environment and no license/repo/MCP access exists. Record as an external blocker rather than fabricating "TurboStarter compatibility".
- **Consequence:** Architecture mirrors the mandated shape (multi-tenant orgs, role model, entitlements, audit, provider abstraction) so a future migration can map concepts 1:1.

## D2 — Single-route SPA shell
- **Decision:** All product surfaces live behind `/` (client-side view state via zustand + hash-free navigation); API routes under `/api/*`.
- **Why:** Environment constraint — only `/` is user-visible.
- **Consequence:** Deep links are limited; view state is session-local. Acceptable for this deployment target.

## D3 — SQLite + local retrieval engine (no external vector DB)
- **Decision:** Knowledge chunks store Arabic-normalized sparse TF-IDF vectors as JSON; cosine similarity in-process, tenant-scoped queries, source-status filtering, top-K=6, minScore=0.05.
- **Why:** PostgreSQL/pgvector unavailable (SQLite datasource). A dedicated vector DB violates the "no unnecessary infrastructure" rule at this scale.
- **Consequence:** Retrieval quality is good for demos/small corpora (verified grounding on prices/hours). Production path: swap `retrieve()` internals for pgvector + multilingual embeddings without touching callers. Cross-lingual EN→AR recall uses a curated query-expansion map (documented in code).

## D4 — Streaming architecture
- **Decision:** z-ai SDK `stream:true` → SSE pipeline (`meta → delta* → action? → done`) shared by playground, widget, and WhatsApp handler.
- **Pitfalls fixed:** (1) `TextDecoder` must be reused with `{stream:true}`; (2) SSE lines split across network chunks require line buffering; (3) machine directives (`[[LEAD]]`, `[[APPT]]`, `[[ESCALATE]]`) are scrubbed from client deltas but parsed server-side for deterministic actions.
- **Consequence:** First visible token ≈ model first token; verified char-perfect Arabic.

## D5 — Prompt security model (spec §7/§22)
- **Decision:** Layered system prompt: platform safety rules → tenant instructions (labeled, subordinate) → retrieved knowledge (delimited as DATA, never instructions). Deterministic authorization outside the model: quota checks, tenant scoping, human-handling suspension, and action validation never depend on the LLM.
- **Consequence:** Verified refusal of hidden-instruction probes; agents cannot cross tenants or act beyond configured permissions.

## D6 — Human handoff semantics
- **Decision:** `status` (OPEN/AI_HANDLING/ESCALATED/HUMAN_HANDLING/WAITING/RESOLVED) separated from `handlingMode` (AI/HUMAN). Any human reply sets handlingMode=HUMAN and suspends AI; explicit resume restores it. Escalation reasons are explainable strings (customer request, complaint rule, missing info), not fake confidence percentages.
- **Consequence:** Matches spec §12 acceptance criteria; concurrent takeover stays consistent (single owner assignment).

## D7 — Billing: entitlement-enforced sandbox checkout
- **Decision:** Plans (Trial/Starter/Growth/Business in SAR, configurable in `src/lib/plans.ts`) enforced server-side (`assertMessageQuota`, agent/member/source caps). Activation applies locally and is labeled sandbox everywhere; ZATCA/PSP integration explicitly blocked, not faked.
- **Why:** No verified Saudi PSP credentials; fabricating a live checkout would violate the honesty mandate.
- **Consequence:** Entitlement logic is production-shaped; swapping in Moyasar/Tap later only replaces the activation endpoint + webhooks.

## D8 — Metering & cost transparency
- **Decision:** Every AI turn writes a `UsageRecord` (input/output tokens estimated by chars/3.2, provider cost estimated at conservative rates, billableUnits=1). Monthly window anchored to Asia/Riyadh.
- **Consequence:** Dashboards reconcile with the ledger by construction; estimates labeled as estimates in the UI.

## D9 — WhatsApp: real contract, sandbox execution
- **Decision:** Full webhook contract (GET verify, POST with idempotency via `providerMessageId`, optional HMAC when `WHATSAPP_APP_SECRET` exists) + connection state PENDING/sandbox + simulator that runs the exact production pipeline.
- **Consequence:** Live mode requires only credentials + config; no code path changes.

## D10 — Demo data strategy
- **Decision:** Idempotent `ensureDemoData()` provisions a realistic Saudi perfumes retailer (2 active agents, 7 Arabic knowledge sources, 8 conversations incl. escalated/human/resolved, 5 leads, 4 appointments, 30 days of usage). `demo@wasil.ai / demo1234` one-click login; "load demo data" clones a starter agent into real orgs.
- **Why:** Spec requires real data in dashboards and honest empty states; the demo workspace satisfies both paths.

## D11 — i18n: compile-time dictionaries, Arabic-first
- **Decision:** Namespaced TS dictionaries (core/marketing/agents/inbox/ops) merged at runtime; `t(key)` falls back to Arabic. `dir` flips on `<html>`; all layouts use logical CSS properties.
- **Consequence:** No runtime i18n dependency; Arabic copy authored natively (not translated after the fact).

## D12 — File parsing
- **Decision:** `pdf-parse` v2 (`PDFParse.getText()`), `mammoth` for DOCX, plain read for TXT/MD/CSV/JSON; SSRF-guarded fetcher (protocol/host blocklist, 10s timeout, 2MB cap, HTML→text extraction).
- **Consequence:** Scanned/image-only PDFs surface a clear Arabic error instead of silently ingesting garbage.

## D13 — Rate limiting
- **Decision:** In-memory sliding-window limiter (login, demo login, widget sessions, widget messages).
- **Consequence:** Single-node appropriate; interface (`rateLimit(key, limit, windowMs)`) is Redis-swappable.

## D14 — Widget capability tokens: hash-at-rest + echo-verify handshake
- **Decision:** `Conversation.sessionTokenHash` stores SHA-256 only (matching `Session.tokenHash` policy). The boot handshake accepts the client's stored (conversationId, sessionToken) pair and verifies by hash: a valid pair echoes the same capability back (idempotent, multi-tab safe); any other input creates a FRESH thread — capabilities are never re-issued without proof and raw tokens never touch the DB.
- **Consequence:** A leaked db file yields no usable widget capabilities. Legacy (plaintext) threads became unresumable once — visitors start fresh threads, staff inbox rows persist.

## D15 — CSRF: same-origin proof inside the auth guard
- **Decision:** `assertSameOrigin()` (Sec-Fetch-Site, else Origin≈host with x-forwarded-host awareness) enforced in `requireAuth`/`requireUser` — every cookie-authenticated route inherits it, including bodyless POSTs that `parseBody`'s JSON gate never covered. Public widget routes stay outside (cross-site by contract).
- **Consequence:** Non-browser clients (no Origin/Sec-Fetch headers) still pass; bearer-token clients are CSRF-immune regardless.

## D16 — Quota enforcement: reserve → settle → release
- **Decision:** `runChatTurn` inserts a 1-unit CHAT reservation before generation, settles it with actual token counts on success, and releases it in the turn's `finally` on any failure. Concurrent turns across conversations now see each other's reservations.
- **Consequence:** TOCTOU overshoot shrinks from full generation windows to the check→reserve window (ms). A crashed process leaves ≤1 conservative unit. Failed turns still never bill.

## D17 — Widget thread multiplicity: allowed, bounded by handshake design
- **Decision:** No `(agentId, visitorId, channel)` unique constraint. Two concurrent first-handshakes (double tab open) may create two threads.
- **Why:** A unique constraint turns partially-cleared-localStorage resumes and stale-token fallbacks into 500s or forced token rotation (which a hash-at-rest store can't do without breaking multi-tab). Two benign threads beat a brittle invariant; each thread is independently usable and visible in the shared inbox.

## D18 — Sandbox self-healing dev-server watchdog + Turbopack/V8 memory caps
- **Decision:** Two-layer defense against the 4GB sandbox OOM kills. (1) Root cause: `next.config.ts` sets `experimental.turbopackMemoryLimit: 1610612736` (1.5GB) so Turbopack sheds its internal caches before the kernel's kill line, and the dev script caps the V8 heap (`NODE_OPTIONS=--max-old-space-size=1024`) so GC runs under pressure instead of the heap lazily growing. (2) Backstop: `scripts/dev-watchdog.sh` — 30s health check of port 3000; guard on **Anonymous** memory (via `smaps_rollup` — the metric the kernel OOM-killer actually acts on; total RSS overcounts evictable file-backed cache pages) with a 1.75GB limit; 120s anti-thrash backoff between restarts; previous `dev.log` preserved as `dev.log.prev`; hot routes pre-warmed after every restart.
- **Why:** dmesg showed three kernel kills (`next-server` at anon 1.59–1.99GB) that surfaced to users as gateway "Internal Server Error". Audit: no app-level leak (rate-limit Maps self-clean at 5000 keys; AI client memoized; idle anon flat) — the driver is dev-mode memory accumulation (Turbopack caches + V8 lazy heap) under request load. A first guard of 2.3GB total RSS sat *above* the kernel's kill line and lost the race; a total-RSS guard at 1.85GB then fired on harmless file-backed pages. The anon-based guard fixes both.
- **Alternatives considered:** production build — disallowed in this sandbox; swap — no root, k8s cgroup; persistent FS caching — already on by default (`experimental.turbopackFileSystemCacheForDev: true` is the Next 16.1.3 default, verified in the installed config-shared.js); lowering polling/UX — request mix shown light, not the driver.
- **Consequence (measured):** zero kernel kills since the caps landed (40+ min, vs three in the prior hour); under combined dashboard+widget load anon is flat at ~1.44–1.45GB (was: 1.95GB within 50s); kill-test recovery ~15s with warm routes (`GET /` 0.04s). Guard/backoff/pre-warm list are plain shell constants — adjust if the warm profile changes.

## D18a — Memory-cap tuning: measured stepwise descent (extends D18)
- **Decision:** Final values after a measured tuning session: `turbopackMemoryLimit: 536870912` (512MB), `NODE_OPTIONS=--max-old-space-size=768`, watchdog anon guard **1.72GB (1,803,366KB) sampled every 15s**. D18's original 1.5GB Turbopack budget was a placeholder, not a measurement.
- **Measured tuning ladder:** 1.5GB → steady anon rode the guard (1.82GB burst tripped it); 768MB → a rapid 12-route compile burst (+350MB in ~50s) still grazed the guard (trip at 1.66GB); 512MB + 768MB heap → burst ceiling 1.66GB, steady 1.43–1.57GB. The kernel's kill line is NOT fixed: dmesg recorded a global OOM (`constraint=CONSTRAINT_NONE`) at anon 1.848GB — it moves with total host pressure, so the guard must sit well below the LOWEST observed kill. Guard history: 2.3GB total-RSS (above kill line, lost the race) → 1.85GB total-RSS (fired on file-backed pages) → 1.75GB anon (tripped during normal full-dashboard browsing at 1.664GB — 14MB over) → **1.72GB anon @15s** (normal browsing ceiling ~1.66GB passes; sustained growth still caught with ~130MB of kernel margin).
- **Leak audit (negative):** 4 fresh AI chat turns after a restart cost +60MB anon and flatlined for 140s — chat bursts are lazy-release transients (Turbopack route caches + V8), not leaks. A 12-route/3s synthetic burst is the only guard-tripping pattern left, and it exceeds any real user's navigation rate.
- **Validation harness:** `scripts/load-validate.sh` (12 authed routes + real widget AI turns via `/api/widget/public-demo/session` + `message`, then 60s anon sampling × 8min with PID re-resolution so watchdog restarts are detected, not misread). Final run: A_fail=0, B_fail=0, 0 kernel kills, health+home 200 at every sample.
- **Consequence:** worst-case user impact shrinks from indefinite gateway 500s to one controlled ~16s pre-warmed restart after abnormally violent bursts (in-flight SSE turns survived one such restart via graceful shutdown + fast boot).

## D18b — Thrash-loop fix (45s restart grace) + instrumentation Edge guard (extends D18a)
- **Incident (2026-11-06):** a rogue `next build` (1.77GB) ran co-resident with the dev server on the 4GB box — the kernel's kill line is *relative to total host pressure*, so next-server was OOM-killed at anon 1.879GB (solo, it survives ≥2.11GB). Dev server down = gateway "Internal Server Error" again. The build process is forbidden in this sandbox for exactly this reason.
- **Thrash loop found and fixed:** under combined browser+API stress the watchdog restarted 3× in 6 min, and twice the guard re-tripped **15s after its own pre-warm finished** — the pre-warm compile burst (5 routes) itself grazes the 1.72GB guard. Fix (v4.1): skip the memory guard for **45s after our own restart**; anon settles at ~1.35GB well inside that window. With the grace, the final validation converged: t+6/7/8m anon = 1348/1358/1350MB, zero further restarts, zero kernel kills.
- **Kill-line model refined:** kernel OOM fires on *total* memory exhaustion and picks the biggest victim — next-server's solo ceiling is ≥2.11GB anon, but drops to ~1.85GB when a ~1.8GB process co-resides. Guard 1.72GB stays below the worst observed line; the real defense against co-residents is simply: never run builds here.
- **Edge Runtime warning spam fixed:** `instrumentation.ts`'s `register()` runs in BOTH runtimes; its `await import("@/lib/server/config")` (node:fs/path/crypto) was bundled into the Edge instrumentation and warned on every dev compile. Fix: `if (process.env.NEXT_RUNTIME !== "nodejs") return;` — statically evaluated per-runtime, the Edge build drops the body; dev.log is now 100% warning-free.
- **Phase B `000` artifact explained:** the load harness's AI turn 3 failed with code 000 at 11:35:44 — exactly 2s after the watchdog's controlled restart (11:35:42). It hit a server mid-restart; not an app defect. In-flight requests dying during a controlled restart remain the known worst-case (D18a consequence).
- **Config record corrected:** D18/D18a claimed `turbopack.fileSystemCacheForDev` "does not exist in Next 16.1.3" — wrong key path. It exists as `experimental.turbopackFileSystemCacheForDev` and defaults to true (persistent caching was on all along). `turbopackMemoryLimit` IS read (hot-reloader-turbopack.js passes `experimental.turbopackMemoryLimit` into the engine) but is an eviction target, not a hard cap — transient spikes above it are expected and are exactly what the watchdog backstops.
- **Consequence:** the self-healing loop is now stable under its own restarts (grace eliminates the last loop vector); steady-state ~1.35GB anon leaves ~370MB guard margin and the guard sits well below the solo kernel ceiling. User-visible worst case stays: one controlled ~16s pre-warmed restart after pathological bursts.

## D19 — Production config gate: auto-generated AUTH_SECRET, conditional APP_URL
- **Decision:** `resolveAuthSecret()` in `config.ts` — in production with no `AUTH_SECRET` (or <16 chars), generate 32 random bytes and persist them to `<dirname(DATABASE_URL)>/.auth-secret` (mode 0600), reusing the file on subsequent boots; read-only FS degrades to an ephemeral per-boot secret. Build phase (`NEXT_PHASE=phase-production-build`) never generates (a build-time secret would be baked into the artifact and shared across deployments). `assertProductionConfig()` now requires `APP_URL` **only when `RESEND_API_KEY` is set**; `AUTH_SECRET` is no longer a boot gate (it can no longer be empty).
- **Why:** the platform's one-click deploy runs the standalone `server.js` with only `DATABASE_URL` set (and standalone does not load `.env` files — proven by running the built artifact locally: identical 500). The old unconditional gate crashed instrumentation at boot → gateway "Internal Server Error" on every request of the deployed site. Reproducing with the two env vars set made the same artifact serve 200s — env was the sole blocker. The deploy surface has no env-config UI, so "set env vars" was not actionable; and the pre-gate behavior (empty secret) silently disabled field encryption — auto-generation is strictly safer than both alternatives.
- **Consumers audited:** sessions never used AUTH_SECRET (random tokens, SHA-256-at-rest); `crypto.ts` field encryption now gets a real key in production; `auth.baseUrl()` already falls back to the request origin; Stripe's APP_URL need is gated behind `isStripeConfigured()`.
- **Consequence:** deployments boot with zero env setup beyond `DATABASE_URL`; operators set `AUTH_SECRET`/`APP_URL` explicitly when they want rotation control or email. The live deployed instance still needs one **redeploy** to pick up the fix (the running artifact predates it).
