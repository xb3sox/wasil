# Wasil AI — واصل AI — DECISIONS.md

Recorded decisions with rationale. Each entry states alternatives considered and consequences.
New entries append D20+; superseded entries stay (see D18 → D18a/D18b extend-chain pattern).

## ADR index

| ID | Decision (one line) |
|---|---|
| D1 | Equivalent sandbox stack instead of TurboStarter Core Kit (external blocker, honest record) |
| D2 | Single-route SPA shell; all product surfaces behind `/` |
| D3 | SQLite + in-process TF-IDF retrieval (no external vector DB) |
| D4 | Streaming SSE pipeline shared by playground/widget/WhatsApp |
| D5 | Layered prompt security; deterministic authorization outside the model |
| D6 | Handoff semantics: `status` separated from `handlingMode` |
| D7 | Entitlement-enforced sandbox checkout; live PSP blocked, not faked |
| D8 | Usage metering: every AI turn writes a UsageRecord; Riyadh-anchored monthly window |
| D9 | WhatsApp: real webhook contract + sandbox simulator, no fake live mode |
| D10 | Idempotent demo data strategy (realistic seeded workspace) |
| D11 | i18n: compile-time Arabic-first dictionaries, logical CSS everywhere |
| D12 | File parsing: pdf-parse v2 / mammoth / SSRF-guarded URL fetcher |
| D13 | In-memory sliding-window rate limiting (Redis-swappable interface) |
| D14 | Widget capability tokens: hash-at-rest + echo-verify handshake |
| D15 | CSRF: same-origin proof inside the auth guard (all cookie routes) |
| D16 | Quota: reserve → settle → release |
| D17 | Widget thread multiplicity allowed (no unique constraint; handshake-bounded) |
| D18 | Sandbox memory law: Turbopack 512MB / heap 768MB / watchdog 1.72GB anon guard (+D18a tuning evidence, D18b incident addenda) |
| D19 | Production config gate: auto-generated AUTH_SECRET persisted beside DB; APP_URL only when email configured |
| D20 | Card scale: app = rounded-xl + SectionCard p-4; pricing/marketing/widget keep rounded-2xl p-6 (documented exception) |
| D21 | Orphan shadcn kit RETAINED (documented, tree-shaken); skeleton tint = neutral; chat share-page fixed-light chrome centralized |
| D22 | Backups = scheduled verified file-copy (VACUUM INTO + secret bundle + sha256 manifest); RPO 6 h / RTO ≈ 1 min (drilled) |
| D23 | Port 3000 serves the production standalone build; watchdog v5.0 owns publish coordination; HOSTNAME pinned to 0.0.0.0 |
| D24 | shadcn UI engineering system: Field grammar is the form standard; micro-affordances map to kit primitives; evidence-based non-adoptions owned |
| D25 | Internal registry: minimal generated artifact layer (D24 refined, not overturned); vendored blocks are the catalog |
| D26 | AI Engineering Constitution: precedence ladder, ten binding articles, automated boundary gates |
| D27 | Mission Control: repo-versioned delivery state, pure compute engine, reconcile-driven verification |
| D28 | Mission Control hardening: verification-stamp freshness law, three-condition release law, machine-checkable approvals |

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

## D18 — Sandbox self-healing dev server: memory caps + watchdog (v4.1, final)
- **Decision:** Two-layer defense against 4GB-sandbox kernel OOM kills. (1) Root cause: `next.config.ts` `experimental.turbopackMemoryLimit: 536870912` (512MB — Turbopack sheds caches instead of growing toward the kill zone) and dev-script V8 heap cap `NODE_OPTIONS=--max-old-space-size=768`. (2) Backstop: `scripts/dev-watchdog.sh` v4.1 — health check + guard on **anonymous** memory via `smaps_rollup` (the metric the OOM-killer acts on; total RSS overcounts evictable file-backed pages) at **1.72GB sampled every 15s**, **45s grace on the guard after our own restart** (pre-warm compile bursts transiently graze it), 120s anti-thrash backoff, previous `dev.log` preserved as `dev.log.prev`, hot routes pre-warmed after restart (~16s recovery).
- **Kill-line model:** kernel OOM fires on *total* host pressure and moves — dmesg recorded kills at anon 1.848–1.99GB under varying co-residency (solo ceiling ≥2.11GB). The guard sits below the lowest observed kill; the real defense against co-residents is the sandbox law: **never run `next build` beside the dev server** (D18b incident).
- **Alternatives considered:** production build — disallowed here; swap — no root/k8s; persistent FS caching — already on (`experimental.turbopackFileSystemCacheForDev` defaults true); `turbopackMemoryLimit` is an eviction target, not a hard cap — transient spikes above it are expected and are exactly what the watchdog backstops.
- **Consequence (measured):** zero kernel kills since the caps landed; steady anon ~1.35–1.57GB (~370MB guard margin); worst user-visible case is one controlled ~16s pre-warmed restart after pathological bursts. Validation harness: `scripts/load-validate.sh` — 12 routes + real Arabic AI turns + 8min sampling → 0 failed requests, 0 kernel kills.

## D18a — Tuning evidence (extends D18)
- The final values were measured, not placeholders: 1.5GB Turbopack rode the guard; 768MB still let a 12-route compile burst (+350MB/~50s) graze it; 512MB + 768MB heap gives burst ceiling 1.66GB / steady 1.43–1.57GB. Guard ladder: 2.3GB total-RSS (above kill line) → 1.85GB total-RSS (false-fired on file-backed pages) → 1.75GB anon (tripped at 1.664GB during normal browsing) → 1.72GB anon @15s.
- Leak audit (negative): 4 AI chat turns = +60MB anon, flatlined — chat bursts are lazy-release transients, not leaks; rate-limit Maps self-clean; AI client memoized.

## D18b — Incident addenda (extends D18)
- **Co-resident build incident (2026-11-06):** a rogue `next build` (1.77GB) co-resident with the dev server dropped next-server's kill line to ~1.85GB anon — kernel killed it, gateway "Internal Server Error". Codifies the law above.
- **Thrash loop fixed (v4.1):** the post-restart pre-warm burst itself re-tripped the guard 15s later, looping restarts under stress; the 45s grace (D18) eliminated the last loop vector.
- **Edge-runtime guard:** `instrumentation.ts` `register()` runs in both runtimes — its node-only import is gated by `NEXT_RUNTIME !== "nodejs"`; dev.log is now 100% warning-free.

## D19 — Production config gate: auto-generated AUTH_SECRET, conditional APP_URL
- **Decision:** `resolveAuthSecret()` in `config.ts` — in production with no `AUTH_SECRET` (or <16 chars), generate 32 random bytes and persist them to `<dirname(DATABASE_URL)>/.auth-secret` (mode 0600), reusing the file on subsequent boots; read-only FS degrades to an ephemeral per-boot secret. Build phase (`NEXT_PHASE=phase-production-build`) never generates (a build-time secret would be baked into the artifact and shared across deployments). `assertProductionConfig()` now requires `APP_URL` **only when `RESEND_API_KEY` is set**; `AUTH_SECRET` is no longer a boot gate (it can no longer be empty).
- **Why:** the platform's one-click deploy runs the standalone `server.js` with only `DATABASE_URL` set (and standalone does not load `.env` files — proven by running the built artifact locally: identical 500). The old unconditional gate crashed instrumentation at boot → gateway "Internal Server Error" on every request of the deployed site. Reproducing with the two env vars set made the same artifact serve 200s — env was the sole blocker. The deploy surface has no env-config UI, so "set env vars" was not actionable; and the pre-gate behavior (empty secret) silently disabled field encryption — auto-generation is strictly safer than both alternatives.
- **Consumers audited:** sessions never used AUTH_SECRET (random tokens, SHA-256-at-rest); `crypto.ts` field encryption now gets a real key in production; `auth.baseUrl()` already falls back to the request origin; Stripe's APP_URL need is gated behind `isStripeConfigured()`.
- **Consequence:** deployments boot with zero env setup beyond `DATABASE_URL`; operators set `AUTH_SECRET`/`APP_URL` explicitly when they want rotation control or email. The live deployed instance still needs one **redeploy** to pick up the fix (the running artifact predates it).

## D20 — Card scale: app = rounded-xl + SectionCard p-4; pricing/marketing = rounded-2xl p-6 (documented exception)
- **Decision (ISSUE-060 / DS-08):** in-app cards use `rounded-xl` with SectionCard's `p-4` content rhythm; the pricing plans (billing-view), marketing/landing surfaces, the widget share page (fixed-light), and root error/loading chrome keep `rounded-2xl p-6` as the documented marketing/hero exception. The inbox three-pane frame joined the app scale (`rounded-xl`). Login card padding normalized to `p-6` (sm:p-7 unchanged).
- **Why:** two radius/padding grammars inside the app shell read as different products; one scale inside the app, one outside it, is the industry-standard split (dashboard vs landing).
- **Enforcement:** SectionCard and StatCard own the scale; IconChip/SearchField/FilterChips (ISSUE-059) own their families. New app cards copy SectionCard; deviations need an ADR line here.

## D21 — Orphan kit: adopt-or-prune → RETAIN (documented), skeleton tint = neutral, chrome exception owned
- **Decision (ISSUE-061 / DS-18/19, QA-10/22/23):**
  1. **Orphan kit (17 files + `use-mobile.ts`) RETAINED.** Zero-consumer shadcn primitives — aspect-ratio, breadcrumb, command, context-menu, drawer, field, hover-card, input-group, input-otp, item, kbd, menubar, navigation-menu, resizable, sidebar, slider, toggle — stay installed: they are the registry-standard library, tree-shaken out of production builds (no runtime cost), and 5 of them are named adoption targets of roadmap items B2 (⌘K command palette), B4 (Breadcrumb/HoverCard), B5 (sidebar migration) while `field`/`input-group` await the next form-polish pass. Pruning would churn the repo and fight the next adopter; each file carries its upstream provenance. Re-census on every kit refresh (ISSUE-040 cadence).
  2. **Skeleton tint = `bg-muted` (neutral).** Placeholders are neutral surfaces, not brand accents — tinted skeletons competed with real brand elements (StatusBadge, primary buttons). Matches the registry direction; one-line change, documented here.
  3. **Chat share-page fixed-light chrome (DS-13)** is centralized in the `CHROME` constant inside `chat-client.tsx` (one auditable object; merchant `config.color` stays inline by design).
  4. **Button variants:** all kit variants verified consumed (default/destructive/outline/secondary/ghost/link/success/warning) — nothing to prune. `.text-balance` verified single-definition in globals.css (the duplicate was already swept).
- **Consequence:** the fixed-light surfaces (share page, widget) stay one documented exception; orphan surface is tracked rather than silent; touch targets follow `size-11 sm:size-9` on icon buttons (QA-10), retiring ad-hoc size-7 outside decorative chips.

## D22 — Backup strategy: scheduled verified file-copy (VACUUM INTO + secret bundle + sha256 manifest), RPO 6 h / RTO ≈ 1 min
- **Decision (ISSUE-016):** backups are `scripts/backup.sh` bundles under gitignored `backups/` — a consistent SQLite snapshot via `VACUUM INTO` (through `bun:sqlite`; no sqlite3 CLI, no daemons, no root — D18), the secret bundle (`.env` + `.auth-secret` when present, 0600), and a sha256 manifest; retention keeps the newest 7. Restore (`scripts/restore.sh`) verifies the manifest, refuses the live DB path, and lands DB + secrets on scratch targets; promotion = stop, swap, start. Cron every 6 h claims **RPO 6 h**; the 2026-11-12 drill measured **restore 9 ms + boot-to-health 3 s** (**RTO ≈ 1 min** with human steps). Litestream is the documented upgrade path when the RPO must drop to seconds — it needs a resident process, forbidden here.
- **Why:** a hot-WAL raw copy is corrupt-by-construction and litestream violates the no-daemon sandbox law, so a snapshot-producing read-only command is the first fully viable option; the DB alone is worthless without its key material (D19 silent-decryption-break), so the secret bundle is mandatory in every restore — the drill proves secret byte-identity via the manifest.
- **Consequence:** `backups/` carries secrets — encrypted/off-box storage required beyond the sandbox; expected data-loss window = up to the backup cadence (the retention sweeper keeps deleting, restores are NOT point-in-time); ISSUE-014 (Postgres) and ISSUE-015 (object storage) change the tooling surface — the runbook version-points at them.

## D23 — Port 3000 serves the production standalone build; watchdog v5.0 owns publish coordination
- **Decision (ISSUE-071):** the sandbox's :3000 is served by the production standalone artifact (`scripts/serve-production.sh`, wired into package.json `dev` so the platform's `dev.sh` boot lands on it), not the Turbopack dev server — dev remains available as a manual sidecar and as the automatic fallback when no artifact exists. The watchdog (v5.0) supervises :3000, and during a platform publish (`.zscripts/build.sh`) it detects the build early (processes OR a fresh `/tmp/build_fullstack_*` dir without a tarball), stops `next dev` donors, keeps the production server up, checkpoints the WAL, and swaps :3000 to the fresh artifact after success. The `build` script pins the artifact's bind address to `0.0.0.0` (Next standalone otherwise binds `process.env.HOSTNAME`, which container runtimes always set — the gateway's localhost upstream and the FC health check both fail).
- **Why:** evidence 2026-11-12 — dev baseline anon hit ~1.8GB at boot (above the v4.2 guard → restart flapping), the publish build OOM-died a third time despite the v4.2 stand-down (RSS-guard restart raced the build's mkdir), and the HOSTNAME bind bug alone fails every FC deploy even with a good tarball. Production serving idles at 174MB (−90%), which gives publish builds permanent memory headroom and makes local preview serving identical in artifact class to the deployed runtime.
- **Consequence:** code changes are visible on :3000 only after a rebuild (`bun run build` with nothing else running, or via the post-publish swap) — iterate with a dev sidecar on another port when HMR is needed; a failed build leaves the old artifact serving (never exec from mid-build files); the post-success swap restarts :3000 (~7s dark window); a stale artifact between edits is possible by design — browser verification must target :3000 production. The public link (wasil.space-z.ai) serves from the platform FC deployment, so activating it still requires one user-initiated publish — which now succeeds end-to-end.

## D24 — shadcn UI engineering system: Field grammar is the form standard; micro-affordances map to kit primitives; evidence-based non-adoptions owned
- **Decision (ISSUE-072):**
  1. **Forms use the Field kit** (`FieldGroup`/`Field`/`FieldLabel`/`FieldDescription`/`FieldError`): `data-invalid` on the Field pairs with `aria-invalid` on the control; `FieldError` owns `role="alert"` and the `aria-describedby` id contract; new forms must use it, existing forms migrate opportunistically (pilot: leads add-lead dialog — the D21-named "next form-polish pass").
  2. **Micro-affordance mapping:** labeled dividers → `FieldSeparator`; popover/inline empties → shared `EmptyState`; inline meters → `Progress` (`indicatorClassName` tones); all spinners → `ui/spinner` (localized-label contract); conditional dot/variant classes → `cn()`.
  3. **Count chips inside `<button>` stay `<span>`** — the kit Badge renders a `<div>` and `<button>` accepts phrasing content only; HTML validity outranks primitive dogma.
  4. **Non-adoptions, evidenced:** `data-icon` deferred (the installed button kit implements `[&_svg:not([class*='size-'])]:size-4` sizing, not data-icon CSS — adoption churns 100+ call sites with zero visual benefit; re-evaluate at the ISSUE-040 kit-refresh cadence); RHF+zod client layer not added (manual validation + per-field focus contract is uniform and working; two dependencies unjustified); sidebar migration (B5) stays D21-ordered (working RTL-correct chrome vs high-risk rewrite); **no internal registry project** — the shared `ui-bits` families over the installed kit already fill that role (re-evaluate only if a second app/monorepo appears).
- **Why:** the 2026-11-13 mission audit found near-zero duplication and exceptional convention adherence (0 physical direction classes, semantic tokens only, 33/33 dialogs titled) — the highest-value work was activating the installed-but-idle Field kit and freezing the grammar for future agents, not adding components (registry search confirmed no `@shadcn` items beyond the installed kit).
- **Consequence:** AGENTS.md carries the permanent "UI engineering (shadcn)" section (skill-first workflow, search order, Field grammar, styling laws, browser-on-:3000 gates); FieldSeparator/EmptyState/Progress/Spinner are the only sanctioned shapes for their jobs; the Field kit leaves the D21 orphan list on the next census.

## D25 — Internal registry: minimal generated artifact layer (D24 refined, not overturned); vendored blocks are the catalog
- **Decision (ISSUE-083):** D24's "no internal registry project" stands for the component grammar (ui-bits families + installed kit remain the source of components — no served registry, no namespace config, no CI). What changes: the repo now carries hand-adapted vendored blocks (@magicui marquee + animated-grid-pattern — provenance headers, framer-motion import swap, RTL contracts, reduced-motion double guards, corrupted-upstream-JSON fixes), and that adaptation labor is now captured by a **minimal generator**: `registry/build.ts` reads the live source files and emits `registry/dist/wasil-<name>.json` (shadcn registry-item schema, inline `content`); `bun run registry:build` regenerates; dist is never hand-edited.
- **Why (CLI experiments, 2026-11-13):** local registry items with `path`-only files resolve against the **consumer cwd** — self-referential inside the repo, and the CLI *silently* reports "No files updated" on missing paths (a trap). Items with inline `content` work offline from any consumer with the stock CLI (`bunx shadcn add <file>.json`): files land, `registryDependencies: ["utils"]` auto-installs the cn util, declared npm deps (framer-motion) install — verified end-to-end in a throwaway project for both catalog items. The generator pattern (single source = component file; dist = build artifact) makes drift impossible by construction; hand-inlined JSONs were rejected for exactly that drift risk (the upstream @magicui registry JSON corruption that forced vendoring in ISSUE-078 is the cautionary precedent).
- **Consequence:** AGENTS.md carries the registry workflow + catalog policy (self-contained, provenance-carrying, reusable-outside-repo blocks only); catalog starts at two items; full-registry triggers stay D24's (second app/monorepo) plus "catalog ≥ 4 items" — until then, no server, no publish step, zero runtime footprint. Consumers of `wasil-marquee` must read its `docs` field (RTL `reverse` contract is consumer-owned).

## D26 — AI Engineering Constitution: precedence ladder, ten binding articles, automated boundary gates

- **Decision (ISSUE-097):** adopt `docs/constitution.md` as binding law for agents (and humans): a 6-level precedence ladder (platform/security → user approvals → project invariants → constitution → scoped instructions → general preferences), the DISCOVER→…→DELIVER workflow with risk-based verification tiers, ten articles (A1 context, A2 workflows, A3 code standards, A4 architecture boundaries, A5 security, A6 data, A7 testing, A8 observability, A9 UI/a11y, A10 evaluation/approval), a human-approval matrix, an honest DORA measurement contract, and an amendment protocol (issue → ADR → verify → CHANGELOG). The constitution *references* existing authority files instead of restating them (AGENTS.md stays the concise entry point; no duplication). AGENTS.md gains a short precedence section, the `bun run verify` command (lint + typecheck + test, ~30s), and loses its duplicated "next free ID" line (drifted to ISSUE-087 while the tracker said 097 — single source = `issues/README.md`).
- **Automated enforcement (instructions alone are not controls):** (1) `verify` script wired as the one-command DoD floor; (2) `.githooks/pre-commit` + `git config core.hooksPath .githooks` runs it on every commit (`--no-verify` escape documented, gate-weakening requires ADR); (3) two ESLint boundary gates enabled at **error** level after a verified-clean baseline — Gate 1: `no-restricted-imports` forbids `z-ai-web-dev-sdk` everywhere except `src/lib/server/**` + `tests/**` (was documentation-only; single compliant import site `ai-provider.ts`); Gate 2: `no-restricted-syntax` bans `http(s)://…localhost|127.0.0.1|0.0.0.0|:port` string literals in browser-reachable code (gateway law; server contexts exempt — D19 fallbacks in `config.ts`/`auth.ts` are legitimate absolute-URL builders). Both gates scope-tested against the baseline before enabling.
- **Why:** the repo already carried strong governance (AGENTS.md, DoD, agent contract, 300-test regression suite, 25 ADRs) but nothing defined conflict precedence, approval boundaries, or failure-recovery — and two documented laws (SDK server-only, gateway relative-URL) had zero machine enforcement, i.e. they relied on every future agent reading and obeying prose. Task mandate: "prefer automated controls over instructions alone."
- **Consequence:** committed evidence chain (matrix: `docs/traceability-matrix.md`); hook is local git config — every fresh clone must run the one-line install (`.githooks/README.md`); lint errors will now fail commits that violate the boundary laws (intended); measurement honesty codified (no fabricated metrics). Rollback: `git config --unset core.hooksPath` + revert the three files — all changes are additive config/docs.

## D27 — Mission Control: repo-versioned delivery state, pure compute engine, reconcile-driven verification

- **Decision (ISSUE-098):** product-delivery state lives in `mission/state.json` (repo-versioned JSON, zod-validated, atomic writes — deliberately NOT a Prisma model: engineering state is not tenant data, and git gives history + reviewability for free). A closed status vocabulary (verified / implemented / in-progress / blocked / not-started / unknown / n-a) plus a pure compute engine (`src/lib/mission/compute.ts`, pinned by 25 unit tests) derives FOUR independent dimensions — delivery, verification, production-readiness (mandatory gates, release requires ALL pass + zero `blocksProduction` blockers), evidence confidence (fresh passing evidence only; unparsable timestamps count stale) — never one merged percentage, and unknown never counts as passed. Verification is independent of the building agent: `bun run mission:reconcile` cross-checks tracker refs (master index = truth; folder duplicates flagged), proves evidence commit pins exist (`git cat-file`), and with `--with-tests` runs the suite — on failure `demoteOnRegression()` reopens verified→implemented and fails GATE-03 (previously verified functionality breaking can never keep reporting verified). Visualization is a floating widget + Sheet side panel in the console shell (Task 7-a subagent, law-contracted), reading GET `/api/mission` (requireUser, 15s TTL cache, computed server-side — the client never owns status math); the state file ships into the standalone artifact via `outputFileTracingIncludes`.
- **Why:** the user mandated a control center that answers WHERE/BLOCKED/REMAINS/NEXT in five seconds from independently verified facts — and the audit showed the repo already had the raw material (97 tracker issues, 300-test suite, 26 ADRs) but zero persistent synthesis, no precedence between implemented vs verified, and no gate law. A file (not DB) keeps the state reviewable in PRs, versioned with the code the evidence pins, and immune to "which environment am I in" ambiguity; the API computes rather than serving stored percentages so staleness cannot hide.
- **Consequence:** baseline verdict is honest and harsh — readiness 50%, release blocked (BLK-1 platform deploy hop critical; GATE-05/07/09 unverified; GATE-06/11 fail); next-best action is user-triggered publish on the clean tree. Agents must update state at issue closure (issues/README §Mission Control protocol); reconcile flags drift but never silently rewrites status (demotion only via the explicit regression pass). Known debt surfaced, not hidden: 10 tracker folder duplications flagged for a dedicated cleanup issue. Localized display names for areas/gates live in the i18n dict keyed by id (data stays canonical English; unknown ids fall back gracefully).

## D28 — Mission Control hardening: verification-stamp freshness law, three-condition release law, machine-checkable approvals

- **Decision (ISSUE-099):** amend D27 with two enforced laws. (1) **Verification-stamp law**: `product.commit` is the last HEAD where the full suite re-verified green — `mission:reconcile --with-tests` advances it, and ONLY on a green pass (a plain reconcile or a bookkeeping commit can never fake freshness). `/api/mission` injects git HEAD and reports stamp→HEAD drift; the drift becomes the high-severity next-best action ("re-run `bun run mission:reconcile --with-tests`"). A **bookkeeping-only exemption** (path-scoped: `mission/`, `issues/`, `docs/`, `AGENTS.md`, the mission workflow) suppresses the banner when nothing but delivery bookkeeping changed — bookkeeping cannot invalidate code verification; any `src/`/`tests/`/config change restores it. Reconcile also upgrades evidence pin checks from existence (`cat-file -e`) to **lineage** (`merge-base --is-ancestor`) so history rewrites invalidate claims. Periodic reconciliation is wired as a scheduled CI workflow (Mon/Thu + dispatch) in addition to the agent contract. (2) **Release law**: `readyForRelease` requires ALL THREE — every mandatory gate passing (unverified counts as failing), ZERO open `blocksProduction` blockers, and a recorded human release approval in `state.approvals[]` (closed vocabulary subject/decision/by/at; the latest release-subject decision wins, so a later rejection vetoes an earlier approval). Each condition is surfaced individually (`releaseChecks`) so the panel shows WHY release is blocked instead of one opaque verdict. Blockers gain per-blocker `history[]` (from/to/by/at/note). API responses carry `Cache-Control: no-store`. Widget truth fixed: VERIFIED % (not raw delivery), critical-count chip, current-activity segment, `aria-expanded/haspopup/controls`, no refetch flicker; panel gains a product-overview section (status tallies + evidence health + drift banner), three release-check rows, localized evidence result/environment, `dir="auto"` on user content, ≥44px close target, shared `status.ts` maps.
- **Why:** the post-delivery audit found D27's honesty claims partially procedural — "zero production blockers" and "human approval required" existed in prose but not in compute code, evidence freshness was age-only (code changes silently kept claiming verified-by-earlier-code), and reconciliation depended on agent memory with no periodic trigger. A control center whose laws are not machine-enforced is a dashboard with opinions.
- **Consequence:** the widget now answers the five mandated data points exactly; the release verdict is computed, not asserted (baseline stays honestly BLOCKED: 5/10 gates, 4 production blockers, no approval — `approvals[]` seeded empty). The stamp/badge bookkeeping-commit lag is classified as non-drift by path scope, so the protocol "commit → reconcile --with-tests → pin stamp chore commit" converges without a permanent banner. Residual (honest): the exemption trusts path scope, not commit-message parsing; git absence (standalone artifact) reports no drift rather than a fake "fresh"; CI schedules only run where CI actually executes.

## D29 — Tailwind v4 CSS-first only (tailwind.config.ts deleted) + fonts self-hosted via next/font

- **Decision (ISSUE-035):** (1) `tailwind.config.ts` is deleted and the `tailwindcss-animate` dependency removed from package.json. Evidence of inertness: `globals.css` uses the TW4 CSS-first pipeline (`@import "tailwindcss"` + `@theme inline`, no `@config` directive — the config was never read by the build; its `content` globs pointed at non-existent root dirs). The animation utilities come from `tw-animate-css` (imported in globals.css), not from the dead plugin. Discovery: `animate-accordion-up/down` had NO TW4 theme entries — the accordion animation silently no-oped under TW4 while the unread config was assumed to provide it; the keyframes + `--animate-accordion-up/down` were restored into `@theme inline` (Radix height variables), verified in the browser (help FAQ + mission panel accordions).
- (2) The Google Fonts `<link>` (render-blocking, the repo's single `no-page-custom-font` lint warning) is replaced by `next/font/google` — `IBM_Plex_Sans_Arabic` (300–700, arabic+latin subsets) + `Inter` (400–700, latin), self-hosted, hashed immutable assets, zero third-party font requests; the families' CSS variables mount on `<html>` and feed the unchanged `--font-wasil` brand stack (order preserved: Plex primary/Arabic, Inter Latin fallback).
- **Why:** dead config invites false assumptions (this issue's status correction documents the config resurrecting out of a snapshot restore and importing a package nothing reads); render-blocking third-party font CSS is pure waste and the one lint warning blocking a clean `0 warnings` claim.
- **Consequence:** Tailwind hygiene = one source of truth (globals.css); any future `@config` reintroduction needs a new ADR. Font self-hosting removes the last googleapis reference (HTML grep evidence in the issue record); `next/font` downloads at build/dev-compile — in sandboxes without registry→fonts.gstatic access the build must run where the network exists (cross-ref ISSUE-004 CI path).
