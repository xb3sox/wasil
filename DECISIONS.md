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

## D18 — Sandbox self-healing dev-server watchdog (memory-guard + pre-warm)
- **Decision:** `scripts/dev-watchdog.sh` runs detached alongside `bun run dev`: 30s health check of port 3000; proactive restart when `next-server` RSS exceeds 1.85GB; previous `dev.log` preserved as `dev.log.prev`; hot routes (`/`, widget, config/auth APIs) pre-warmed after every restart.
- **Why:** The sandbox exposes only 4GB RAM and the kernel OOM-kills the dev server when a recompile spike coincides with other memory-heavy processes (observed twice; dmesg kills at ~1.59GB with Chrome also resident and ~1.99GB with Chrome closed). Idle RSS is flat (~1.63GB); under sustained activity RSS grows past the 1.8GB plateau into the kernel's kill zone within ~20 minutes. The guard therefore sits at 1.85GB — *between* the warm plateau and the observed kill line — trading a controlled ~15s pre-warmed restart (roughly every 15–25 min of heavy use) for random deaths that surfaced to users as a gateway "Internal Server Error" with no recovery path.
- **Alternatives considered:** production build (`bun run build`/`start`) — disallowed in this sandbox (dev server on 3000 only); lowering the V8 heap cap (`--max-old-space-size`) — Turbopack's growth is largely native memory, so the cap adds a new crash mode without fixing the driver; a 2.3GB guard (first attempt) — sits *above* the kernel's ~1.99GB kill line, so the kernel always won the race (superseded by the 1.85GB guard); rate-limit Map eviction — already bounded in code (opportunistic cleanup at 5000 keys), not the growth driver.
- **Consequence:** Random OOM deaths become controlled restarts with zero cold-compile window for users (kill test: recovered in ~16s, `GET /` warm at 0.04s). Restart forensics retained in `dev.log.prev`. Guard limit and pre-warm route list are plain shell constants — adjust if the app's warm RSS profile changes.
