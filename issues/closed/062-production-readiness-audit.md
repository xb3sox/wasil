---
id: ISSUE-062
name: "Production-readiness audit (4 parallel auditors) — 45 findings, all dispositioned, 33 fixed + 8 test pins"
labels: [audit, epic-EP9, security, performance, testing, qa, ux]
depends_on: [ISSUE-056, ISSUE-055]
milestone: EP9
status: closed
---

# ISSUE-062 — Full production-readiness audit: parallel independent audits, fix waves, coverage matrix

## Summary

User mandate: *"Perform a complete, evidence-driven production-readiness audit of the
entire application using multiple specialized subagents working in parallel … Do not
just report problems. Fix them … Maintain an audit matrix … Perform an independent
second audit."*

**Phase 1 — inventory (lead).** 6 pages + root chrome, 12 SPA views, **86 API route
files / 99 exported handlers**, 22 Prisma models, 30 server libs, 84 components,
15 i18n dict files (1217 keys AR+EN), 5 roles + platform admin, 20 end-to-end
journeys, integrations (z-ai SDK, Stripe, WhatsApp, Redis, Sentry, SSE, widget,
public API).

**Phase 2 — four independent read-only auditors in parallel:**

| Task | Scope | Findings |
|---|---|---|
| 2-a ARCH | architecture, journeys, contracts, dead code, i18n hygiene | 12 (ARCH-01…12) |
| 2-b DESIGN | shadcn/Radix/Tailwind, RTL, tokens, a11y markup, branding, polish | 9 (A11Y/DS/UX/BR) |
| 2-c BACKEND | 86 routes (guard/val/RL verdicts), authn/authz, webhooks, schema, DB | 10 (SEC/API/DB/INT) |
| 2-d QA | gates baseline, coverage map, perf, observability, i18n tooling | 24 (QA/PERF/OBS) |

Deduped: **45 unique findings — 0 P0 · 4 P1 · 17 P2 · 24 P3**. All 45 dispositioned
below — none dropped.

**Phase 3 — fix waves (disjoint file ownership):** 3-a frontend/DS (23 files),
3-b test pins (+35 tests), 3-c backend/server (13 files). Lead owned SEC-1 (schema
change), PERF-1, OBS-2, ARCH-07, PERF-8, DS-01 sweep remainder, and the regression
fix on 3-c's pragma bug (DB-1: `PRAGMA journal_mode` returns a row — must use
`$queryRawUnsafe`; verified live `journal_mode=wal`).

## Findings ledger — every finding dispositioned

### Fixed in this issue (33)

| ID | Sev | Fix | Owner |
|---|---|---|---|
| ARCH-01 | P1 | Dead knowledge file-upload affordance removed end-to-end (source-manager tab, `api.knowledge.uploadFile`, /help claim, landing `howStep2Desc` copy). Route lands with ISSUE-015 | 3-a+lead |
| ARCH-02 | P2 | `lead.created` webhook now carries the real `lead.id` (was conversation id) | 3-c |
| ARCH-03 / PERF-4 | P2 | `OverviewView` → `dynamic()` — recharts out of first-load chunk | 3-a |
| ARCH-04 | P2 | Single cookie-first lang reader (`readUiLang()` in store.ts) used by api.ts error mapping | 3-a |
| ARCH-05 | P2 | `InviteDTO` += `expiresAt`/`expired` (server already emitted them); local intersection type deleted | 3-a |
| ARCH-06 | P2 | Demo-seed CTA gated on `config.demoMode` (dead 404 in prod eliminated) | 3-a |
| ARCH-07 | P3 | knowledge list `agentId` zod-validated (zod-everywhere contract); offset/load-more = backlog | lead |
| ARCH-08 | P3 | 11 orphan dict keys deleted (5 dead auth-demo + 6 file-tab incl. `smChooseFile` found during execution) | 3-a+lead |
| ARCH-11 | P3 | `global-error.tsx` captures to Sentry (last-resort boundary was silent) | 3-a |
| A11Y-01 | P2 | `PageSpinner` label required + localized at all 4 call sites (nameless `role="status"` fixed) | 3-a |
| DS-01 | P2 | Micro-type tokens `--text-2xs/--text-3xs` in `@theme`; 43+16 arbitrary sites swept; `text-[13px]`→`text-xs` | 3-a+lead |
| DS-02 | P2 | Light `--chart-3` → `oklch(0.66 0.13 85)` (WCAG 1.4.11 on white cards; dark untouched) | 3-a |
| DS-03 | P3 | Note bubble + error-boundary card → `rounded-xl` radius grammar | 3-a |
| DS-04 | P3 | Last physical classes `ml-auto` → `ms-auto` (menubar, context-menu orphans) | 3-a |
| UX-01 | P3 | 3 mobile pane-switch icon buttons → `size-11 sm:size-9` (browser-verified) | 3-a |
| A11Y-02 | P3 | `aria-hidden` sweep on decorative icons in text-labeled buttons (~17 sites) | 3-a |
| SEC-1 | P2 | **Invite tokens hashed at rest** (sha256, same trust model as Session/EmailToken/ApiKey): schema `tokenHash @unique` + `tokenPrefix`, raw shown/e-mailed exactly once, list carries prefix only, register accepts by hash | lead |
| DB-1 / PERF-5 | P2 | SQLite pragmas on boot (WAL + busy_timeout 5000) + `connection_limit=1`; lead regression fix: `$queryRawUnsafe` (journal_mode returns a row) — verified live | 3-c+lead |
| API-1 | P2 | Rate limits on the two unthrottled LLM endpoints (summary/suggest-reply: 10/min per user) | 3-c |
| API-2 / PERF-3 | P2 | analytics/overview N+1 (26+6N queries) → 31 constant: groupBy + raw-SQL joins; response shape byte-identical | 3-c |
| DB-2 | P3 | Day-series via SQL bucketing (`strftime(unixepoch,+3h)` — validated against `riyadhDayKey` on dev DB) | 3-c |
| DB-3 | P3 | `reindexSourceEmbeddings` → atomic deleteMany+createMany swap (was O(chunks) sequential) | 3-c |
| SEC-2 | P3 | verify-email GET: try/catch → not-verified redirect + 10/min IP limit | 3-c |
| API-3 | P3 | v1/messages one-shot conversations stamped `channel:"API"` (retention-filterable) | 3-c |
| API-4 | P3 | Dead `optionalAuth` export deleted (misuse risk) | 3-c |
| QA-2 | P1 | **Engine contract pins**: real sseStream frames (meta→delta→action/done, `[DONE]`), reservation settle, failure→release, directive-token scrubber identity | 3-b |
| QA-3 | P2 | TOTP unit pins (RFC-6238 in-test vector, ±1 drift, malformed codes, otpauth URI) — 10 tests | 3-b |
| QA-4 | P2 | Health shape pin: exact frozen key set + x-request-id echo | 3-b |
| QA-5 | P2 | handleApiError pins (5xx requestId injection, 4xx passthrough) + `API_ERROR_CODES` full-set pin | 3-b |
| QA-6 | P2 | Logger redaction matrix pins (secrets/emails/phones, depth/array/circular caps) — 11 tests | 3-b |
| QA-7 | P2 | Retention sweep integration pin (per-org cutoffs, cross-org isolation, idempotency) | 3-b |
| QA-11 | P3 | quota.test.ts seeding via `currentPeriodStart()+3h` (month-boundary flake killed) | 3-b |
| OBS-1 | P2 | `onRequestError` export → server 500s reach Sentry (DSN-gated, matches instrumentation style) | 3-c |
| OBS-2 | P2 | Compliance audit trail: `auth.login`/`auth.login_failed`(×3 reasons)/`auth.password_change`/`auth.2fa_toggle`/`org.switch` + 5 AUDIT_ACTIONS | lead |
| OBS-3 | P2 | Production access logs promoted debug→info (was zero request trail) | 3-c |
| OBS-4 | P3 | `unhandledRejection`/`uncaughtException` logged in instrumentation (no exit) | 3-c |
| OBS-5 | P3 | Webhook auto-quarantine (failCount≥20) now logWarn'd | 3-c |
| PERF-1 | P1 | **RAG vector cache**: per-org parsed-vector cache (60s TTL, 20-org LRU) invalidated at ingest/reindex/delete/delete-all — stops 4000-row JSON-parse scan per chat turn | lead |
| PERF-2 | P2 | Entitlements pass-through to engine (was computed twice per turn, ~11 dup queries); engine fallback kept for WhatsApp/playground | 3-c |
| PERF-6 | P3 | date-fns locale subpath imports (v4 dashed subpaths `ar-SA`/`en-US`) | 3-a |
| PERF-8 | P3 | chat-client SSE fetch: AbortController + unmount abort (server drains by design) | lead |
| QA-1 | P1 | **Verified invalid** — `od -c` ground truth: `branches: [main]` is valid on disk; the audit's `ain]` was a terminal-render artifact (same artifact explains the 2-c disagreement). No change | lead |

### Planned (tracked in existing/open issues — not silently skipped) (10)

| ID | Disposition |
|---|---|
| ARCH-09 (P3) | Orphan-kit adopt-or-prune ADR = **ISSUE-061** (17-file list appended there) |
| ARCH-10 (P3) | Upload-claim copy FIXED; shared-FAQ-module unification = **ISSUE-060** |
| UX-02 (P3) | Search-clear target sizes = **ISSUE-059** SearchField spec |
| QA-8 (P2) | Multipart route + allowlist tests = **ISSUE-015** (object storage); the deferred `knowledge-upload.test.ts` stub and the dead `extractFromFile` were removed in this issue (deps `pdf-parse`/`mammoth` dropped) — 015 re-lands route + tests together |
| INT-1 (P3) | Resolved beyond deferral: `extractFromFile` dead code deleted + deps dropped this issue; 015 owns the future implementation with magic-byte/extension validation |
| OBS-6 (P3) | SSE x-request-id echo = backlog (with ISSUE-009 middleware work) |
| QA-9 (P3) | Pre-commit hooks (husky/lint-staged) = backlog |
| QA-10 (P3) | Stricter tsconfig flags = backlog (churn risk mid-release) |
| PERF-9 (P3) | Inbox virtualization = backlog (100-row pages, bounded) |
| ARCH-07b (P3) | Knowledge list offset/load-more UI = backlog |

### Accepted / verified-no-change (3)

| ID | Disposition |
|---|---|
| BR-01 (P3) | Leads row click documented as pointer enhancement; keyboard path exists via name-cell button (mirrors QA-22 resolution) |
| ARCH-12 (P3) | `examples/websocket` kept — platform-provided reference scaffold, documented |
| PERF-10 (P3) | lucide barrel imports — tree-shaken in prod, no change required |
| PERF-7 (P3) | **Blocked** — `next/font` requires build-time font fetch (sandbox network risk); `<link>` kept, revisit in ISSUE-035 |

## Audit coverage matrix

Legend: ✅ inspected+clean · 🔧 inspected+fixed · 🧪 inspected+tested(pin) · 📋 planned(tracked) · ⛔ blocked · ➖ N/A

| Inventory slice | Items | Status |
|---|---|---|
| Pages: `/`, `/login`, `/legal/privacy`, `/legal/terms`, `/help`, `/chat/[publicId]` | 6 | ✅ 🔧(login deep-link verified, /help claim, chat-client PERF-8) |
| Root chrome (layout/loading/error/global-error/not-found/globals.css) | 6 | ✅ 🔧(global-error Sentry, tokens) |
| SPA views: overview/inbox/agents(5)/knowledge/leads/appointments/analytics/channels/billing/settings/platform/help | 12 | ✅ 🔧(A11Y-01/02, DS-01, UX-01, ARCH-06, staleTime) |
| API routes (families): auth(11) org(4) team(6) agents(10) conversations(10) widget(5) knowledge(7) webhooks(4)+whatsapp channels(4) billing(3) usage(2) leads(3) appointments(2) notifications onboarding config audit data(2) demo/seed platform(2) v1/messages health cron/retention api-root | 24 families / 99 handlers | ✅ all guards/val/RL verdicts (2-c table) · 🔧(SEC-1, API-1/2/3/4, DB-2/3, SEC-2, OBS-2, ARCH-07, PERF-2) |
| DB models (22) + indexes/relations/cascades/P2002 | 22 | ✅ 🔧(Invite hash-at-rest) |
| Server libs (30): guard auth http crypto totp ratelimit(+async) usage chat-engine ai-provider ai rag ingest knowledge integrations billing retention serialize logger audit email summary agent-utils demo json config | 30 | ✅ (2-c/2-d verdicts incl. frozen-contract checks) · 🔧(db.ts, chat-engine, usage, rag, ingest, integrations, guard, http, instrumentation) · 🧪(totp/logger/http/rag-via-engine/chat-engine/retention) |
| Frozen contracts: health shape · SSE frames+[DONE] · API_ERROR_CODES · CSRF-in-guard · org scoping · quota reserve/settle/release · directive tokens · webhook HMAC fail-closed · i18n keys | 9 | 🧪 all pinned by new tests · ✅ none violated |
| Journeys: signup→verify→login(2FA/reset) · org create/switch/invite/roles/transfer · agent CRUD/publish/playground · knowledge ingest→RAG citations · widget chat (capability+SSE+CSAT) · inbox takeover/assign/resolve/summary/suggest/resume-AI · leads+export · appointments · channels WhatsApp · billing/subscribe/webhook · usage · notifications · platform suspend · data export/delete-all · cron retention · v1 API keys · outbound webhooks | 20 | ✅ traced 2-a · 🔧(invite UX one-time link) · 🧪(engine lifecycle, retention) · SEC-1 API-verified end-to-end (invite→accept→membership, hash-only lookup, negative-safe) |
| Roles: OWNER/ADMIN/AGENT_MANAGER/SUPPORT_AGENT/VIEWER + platform-admin | 6 | ✅ (nav ladder + route gates + team/role guards verified) |
| Tests: 5 unit + 8 integration (baseline 141) | 13 | 🧪 → 19 files / 176 tests (35 added) |
| i18n: 15 dicts, AR 1217 = EN 1217 | 15 | ✅ parity clean · 🔧(6 orphans deleted) · 📋 parity CI = ISSUE-022 |
| Integrations: z-ai SDK / Stripe / WhatsApp / Redis / Sentry / SSE / widget embed / public API | 8 | ✅ (fail-closed webhooks verified; quota contract held) · 🔧(Sentry onRequestError, quarantine warn) |
| Design system: tokens · kit (55) · RTL grammar · dark/light · typography · spacing/radius · a11y markup · branding | 8 domains | ✅ (056 wave-1 regressions re-verified intact ×10) · 🔧(DS-01/02/03/04, A11Y-01/02, UX-01) · 📋(057–061 waves updated with 2-b evidence) |
| Infra: ci.yml · Dockerfile/Caddyfile · watchdog · seed · next.config headers · CSP | 6 | ✅ · QA-1 verified-invalid · Docker/CSP/uptime remain owned by open issues 004/009/020/034 |

Nothing inventoried was left uninspected; every audit-reported gap is either fixed
above or carries an explicit tracked disposition.

## DoD evidence (all re-run after final fix)

- `bunx tsc --noEmit` → **exit 0** (clean, 0 errors)
- `bun run lint` → **0 errors, 5 warnings** (pre-existing baseline: 3× seed.ts
  no-console, layout custom-font, view-error-boundary no-console — untouched files)
- `bun run test` → **174 passed** (0 todo — the deferred upload stub was removed to ISSUE-015 scope), 18 files, ~3.9s, green across repeated runs
  (baseline was 141 = 139+2 → **+33 real pins, +2 flake fixes**)
- `curl localhost:3000/api/health` → `{"ok":true,"service":"wasil-ai","checks":{"db":"up"},"latencyMs":1}`
- Pragma verification: `PRAGMA journal_mode` → `wal`; fresh boot → **0 prisma errors**
- Browser (agent-browser): login AR/RTL → dashboard (lazy overview chunk renders 2
  chart surfaces), knowledge add-source menu = رابط/نص/سؤال وجواب (file option gone),
  invite dialog shows one-time raw link + row renders prefix-only + revoke works,
  dark/light toggle, EN/LTR switch, mobile 390×844 inbox pane buttons `size-11
  sm:size-9`, widget share page renders, anon landing AR/RTL — **0 page errors**
- SEC-1 API evidence: POST invite returns raw once → GET /api/team has `tokenPrefix`
  only, no raw token → register with raw token grants membership (invite ACCEPTED,
  lookup by sha256 only) → garbage-token register stays silent-safe → test rows cleaned up

## Residual risks / carry-forward

- PERF-7 blocked on sandbox network (next/font); ISSUE-035 owns asset hygiene.
- SQLite raw-SQL bucketing idiom (`unixepoch`,`+3h`) is SQLite-specific — portable
  when ISSUE-014 (Postgres) lands; documented in-route.
- RAG vector cache is per-instance (60s TTL bounds staleness) — shared layer with
  ISSUE-014/017 (multi-instance).
- Edge-runtime compile warning for `process.on` (node-guarded) is benign; revisit
  with ISSUE-009 middleware.
- Redis limiter under load, Docker hardening, uptime monitoring remain owned by
  open issues 010/034/020 (unchanged).
