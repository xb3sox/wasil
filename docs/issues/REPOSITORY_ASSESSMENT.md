# REPOSITORY_ASSESSMENT.md — Wasil AI (wasil-ai@1.0.0)

Assessed: full discovery pass (D1 infra · D2 source · D3 quality digests, file:line evidence).
Refreshed 2026-11-06: ISSUE-031 landed (vitest suite, 138 tests) — testing domain updated.
Statuses: `IMPLEMENTED` (verified working) · `PARTIAL` (needs improvement) · `BROKEN` (does not work) · `MISSING` (absent) · `UNVERIFIED` (exists, unverified) · `N/A` (justified exclusion).

## Stack (verified)
Next.js 16.1.3 App Router (SPA-shell pattern, D2) · Bun 1.3 · TS5 · Tailwind4 + shadcn/new-york (48 ui components) · Prisma 6 + SQLite (21 models, `db push`, no migrations dir) · z-ai-web-dev-sdk (singleton, `ai-provider.ts:99`) with openai-compatible fallback + retry/backoff/circuit-breaker · zod 4 · TanStack Query 5 + Zustand 5 · Stripe SDK · Resend · @sentry/nextjs · redis client. ~62 deps, ~828 lock entries. 5 pages, 85 API route files, 86/225 client files.

## Domain assessment

| # | Domain | Status | Evidence & gaps |
|---|---|---|---|
| 1 | Repo governance & standards | PARTIAL | Strong ADR log (DECISIONS D1–D19); older history has bare-UUID commits (newer commits are conventional `test:`/`docs:`); runtime artifacts were tracked (`db/custom.db`, `upload/*`, pids) — **resolved 2026-11-06 (ISSUE-001: untracked + ignored + idempotent `db:seed`)**; historical notes archived under `docs/archive/`; no CONTRIBUTING/SECURITY.md/PR template. Issues 002–005, 036. |
| 2 | AI-agent instructions & workflows | PARTIAL | `docs/issues/` backlog exists (39 agent-ready issues + evidence docs, kept in sync with post-generation audits); no root AGENTS.md; DECISIONS.md carries sandbox memory law (D18b) only implicitly. Issues 006–008. |
| 3 | Architecture, modularity, design system | IMPLEMENTED | Single-route SPA shell (D2); server guard matrix mirrored client-side (`app-shell.tsx:64-78` ↔ `guard.ts:8-14`); 21-model Prisma layer orgId-indexed; shadcn/new-york + CSS-var tokens (`globals.css @theme`); next-themes dark mode. |
| 4 | Code quality, tooling & DX | PARTIAL | lint exit 0 but ~25 safety rules disabled (`eslint.config.mjs:10-44`: no-explicit-any, no-unused-vars, no-console, exhaustive-deps); `tsconfig.json:13 noImplicitAny:false` hollows `strict:true`; `:any` density is only 1 (realistic to tighten). Issues 032, 031. |
| 5 | Testing strategy & QA | PARTIAL | **ISSUE-031 landed:** vitest suite — 138 tests green (`bun run test`): tenant-isolation & security pins across 12 files, real auth chain (only env boundaries shimmed), throwaway SQLite via globalSetup. Remaining: CI wiring (004), cookie-session auth path, rate-limit 429 pin, browser E2E automation. |
| 6 | CI/CD, deployment & release | PARTIAL | `ci.yml` valid (`branches: [main]`), runs install→prisma→lint→typecheck→build; no cache/concurrency/artifacts/test job; Bun unpinned (`bun-version: latest`, no `engines`/`packageManager` fields — grep clean); no release workflow; older UUID commits make changelog generation hard. Issues 004, 005. |
| 7 | Security, secrets & supply-chain | IMPLEMENTED core / PARTIAL edges | Verified: scrypt passwords, SHA-256 token-at-rest + 90d cap (`auth.ts:17`), AES-256-GCM fields (`crypto.ts:65-74`), CSRF origin proof on every guard (`http.ts:21-37`), Stripe `constructEventAsync` (`billing/webhook:71`), WhatsApp HMAC `timingSafeEqual` fail-closed (`webhooks/whatsapp:107-119`), SSRF blocklist (`ingest.ts:227`), widget token hash-at-rest + CORS allowlist, `.auth-secret` 0600 (D19). Gaps: CSP `'unsafe-inline'` (no middleware.ts), localStorage bearer fallback (`auth.ts:143-157`), in-memory rate limiter split (`ratelimit.ts` vs Redis in `ratelimit-async.ts:135`, direct `REDIS_URL` read `:144`), no SECURITY.md/Dependabot, replay-tolerance untested. Issues 009–013. |
| 8 | Observability, logging, error handling | PARTIAL | Error boundaries (error/global-error/not-found), consistent `{code,message,details}` (`http.ts:43-45`), SSE error map 9 codes (`types.ts:448-459`), health probe with db check; console-only logging (30 `console.*`), zero request-ID correlation, Sentry wired but inert (no DSN, no source-map plan); **no per-view error boundary** — a crash in any SPA view unmounts the whole shell (`app-shell.tsx:725-740` mounts views directly; only root `error.tsx` exists). Issues 018–021, 037. |
| 9 | Documentation, API specs, onboarding | PARTIAL | README/DECISIONS/TASKS/CHANGELOG/.env.example present, indexed by a README docs map; `docs/archive/` holds frozen history; **no OpenAPI/API contract** for `/api/v1/messages` + widget endpoints (grep clean); server-side strings Arabic-hardcoded (`http.ts:130`, `guard.ts:75`) while client i18n is complete (15 paired dicts, 1,401 keys/lang — AR/EN parity verified programmatically, `onlyAr=[]`/`onlyEn=[]`). Issues 033, 026, 022-scope. |
| 10 | Infrastructure, containers, environment | PARTIAL | Dockerfile multi-stage bun/standalone works; **runs as root, no HEALTHCHECK, `prisma db push --accept-data-loss` on every boot** (`Dockerfile:31`); no SIGTERM/unhandledRejection handlers (grep 0); Caddyfile is sandbox gateway (N/A outside). Issue 034. |
| 11 | Database, integrity & migrations | PARTIAL | 21 models, orgId composite indexes (schema:113-114,227-228,383-386), 15 files use `$transaction`, idempotent single-flight retention sweep; SQLite + `db push --accept-data-loss` (no migrations), JSON-as-String (`json.ts`); **knowledge file upload BROKEN** — client posts multipart to the nonexistent `POST /api/knowledge/upload` (`src/lib/api.ts:319-333` → 404), so `ingest.ts:128 extractFromFile` (PDF/DOCX) is unreachable. Issues 014, 015, 017. |
| 12 | Performance & scalability | PARTIAL | Measured memory law (512MB turbopack/768MB heap, watchdog 1.72GB anon guard, D18b); quota metering Asia/Riyadh (`usage.ts:10`); 0 `next/image` (3 raw `<img>`), Google Fonts `<link>` (`layout.tsx:63`), 1 `next/dynamic`, minimal memoization; lexical TF-IDF RAG is a deliberate D3 choice. Issues 024, 035, 010. |
| 13 | Accessibility & UX consistency | PARTIAL | RTL logical props (0 physical pl/pr in app code), `lang/dir` server-rendered from cookie (`layout.tsx:59`); aria×440, role×55, sr-only×26 (occurrence counts); 57 `:focus-visible` in components but **no `:focus-visible` rule in `globals.css`** (only a global `outline-ring/50` on `*`, `globals.css:144`); 3 stock shadcn files keep physical pl/pr props (menubar, context-menu, command); axe/keyboard walkthrough never run. Issues 023, 037. |
| 14 | Reliability, backup & DR | PARTIAL | Watchdog v4.1 self-healing + load harness green (A_fail=0); AI retry/backoff/breaker (`ai-provider.ts:86-190`); **no backup/restore runbook, no DR targets, no signal handlers**. Issues 016, 034. |
| 15 | Privacy, compliance & governance | PARTIAL | Retention sweep (8 entity classes), JSON export, typed destructive delete, audit events; legal dialogs DRAFT; ZATCA/PSP/WhatsApp blocked externally (TASKS.md [B]×9). Issues 027–030, 029-PDPL. |
| 16 | Technical debt & improvements | PARTIAL | Tracked artifacts resolved (ISSUE-001); dead Tailwind v3 config deleted (2026-11-06 — `@theme` CSS-first is authoritative; 035 remainder = next/image + next/font); ratelimit module split, REDIS_URL bypass of config.ts (`ratelimit-async.ts:144`); dead frontend deps — `react-hook-form`/`@hookform/resolvers` + `ui/form.tsx` have zero app usages (grep clean), 22/48 shadcn components unused. Issues 035, 010, 032. |
| 17 | Integration & production readiness | PARTIAL | Payments sandbox-labeled, widget embed hardened, deploy path proven (standalone + D19 env bootstrap); live PSP/ZATCA/WhatsApp external; final gate missing. Issues 027–030, 036. |

## Strengths worth preserving (do-not-regress list)
- CSRF proof enforced inside every `requireAuth/requireUser/requirePlatformAdmin` (`guard.ts:61-98`) — never add routes that bypass guard.
- Webhook HMAC verification fail-closed (`webhooks/whatsapp:16-19,107-119`) — keep fail-closed semantics.
- Org scoping: orgId resolved server-side from session only (`guard.ts:65-71`) — never trust client orgId.
- SSE pipeline disconnect-safe with localized error frames (`chat-engine.ts:698-729`).
- Escalation markers `[[ESCALATE(:REASON)]]` (`chat-engine.ts:107`) are functional contract strings — do not reword.
- Memory law: never run `next build` beside the dev server in the sandbox (D18b); verification commands must respect it.
- Regression suite must stay green: `bun run test` (138 tests) — extend pins when changing auth/tenancy/quota/SSRF/webhook behavior.
- i18n dict discipline: keys never renamed, AR+EN in sync (`src/lib/i18n/dicts/`).

## Explicit exclusions (N/A, justified)
- **Native mobile shells** — no toolchain/store accounts in environment (TASKS [B]); responsive web covers mobile.
- **Microservices split / k8s / service mesh** — single standalone-node deployment is the proven path (D2, Dockerfile); Caddyfile is sandbox-local.
- **tRPC/GraphQL** — 85 REST routes with zod `parseBody` + guard are consistent; contract work goes to OpenAPI doc (issue 033), not a protocol migration.
- **Vector DB / embedding service** — TF-IDF retrieval with Arabic normalization + citations satisfies grounding (D3); revisit only on measured recall failure.
- **Redis as hard dependency** — adapter path already exists (`ratelimit-async.ts`); default stays single-instance in-memory.
- **Server i18n framework** — server messages Arabic-first is product intent; English parity handled where user-facing (issue 022 scope note).
