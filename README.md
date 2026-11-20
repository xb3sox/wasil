# Wasil AI (واصل AI) — Arabic-first AI customer-support SaaS

Multitenant platform to build, train, and publish AI support agents: knowledge base (text/URL/FAQ/file RAG), website widget + WhatsApp channel, shared inbox with human takeover, leads & appointments capture, analytics, usage metering, Stripe billing, and a platform-ops console for Wasil staff.

## Stack

Next.js 16 (App Router) · TypeScript 5 · Tailwind CSS 4 + shadcn/ui (radix-nova preset, Lucide icons) · Prisma + SQLite · Bun · TanStack Query (server state) + Zustand (client state) · In-memory rate limiting & caching by default (Redis strictly optional for multi-instance production) · z-ai-web-dev-sdk AI (streaming) · Stripe · Resend · Sentry (optional) · framer-motion · next-themes.

## Quick start
```bash
bun install
cp .env.example .env          # fill what you need; dev works with defaults
bun run db:push
bun run db:seed               # idempotent demo workspace (org, agents, knowledge, inbox data)
bun run dev                   # http://localhost:3000
```

Demo accounts (only when `DEMO_MODE=true`, password `demo1234`):
`demo@wasil.ai` (owner) · `workspace-admin@wasil.ai` · `manager@wasil.ai` · `noura@wasil.ai` (agent) · `viewer@wasil.ai` · `platform@wasil.ai` (platform ops).

## Scripts
`dev` · `build` (standalone) · `start` · `lint` · `typecheck` · `test` · `verify` (lint+typecheck+test) · `i18n:check` · `perf:budget` · `mission:reconcile` · `tracker:verify` · `registry:build` · `db:push` · `db:generate` · `db:migrate` · `db:seed` · `db:reset` (`postinstall` runs `prisma generate`).

## Tests
```bash
bun run test     # vitest regression suite — no server needed
```
Unit tests are pure; integration tests invoke route handlers as direct function calls against a throwaway SQLite DB (`db/test-vitest.db`, pushed by `prisma db push` in globalSetup, deleted on teardown — `next/headers`/`after()` are shimmed at the module boundary, AI SDK is stubbed). Run via `bun run test` — NOT bun's built-in `bun test` runner. CI runs lint + typecheck + tests + build on every push/PR.

## Documentation
| Doc | Purpose |
|---|---|
| `AGENTS.md` | **AI-agent entry point** — stack, commands, sandbox law, conventions (shared standard; `CLAUDE.md` points to it) |
| `docs/constitution.md` | Binding engineering constitution — precedence ladder, approval gates, ten articles |
| `docs/decisions/DECISIONS.md` | Decision log (ADR-style, indexed D1–D38; `docs/decisions/` is canonical) |
| `docs/TASKS.md` | Product-scope checklist (slices, verified status, external blockers) |
| `docs/CHANGELOG.md` | Changelog (Keep-a-Changelog style) + standing verification results |
| `docs/marketing-honesty.md` | Binding marketing honesty law — claim table (WhatsApp/payments/ZATCA/PDPL/testimonials/stats) + standing rules |
| `docs/api/` | Published API contract — `public-v1.yaml` + `widget.yaml` (OpenAPI) |
| `docs/definition-of-done.md` · `docs/traceability-matrix.md` · `docs/readiness-checklist.md` | DoD protocol · philosophy→control mapping · production go/no-go gate |
| `docs/security-threat-model.md` · `docs/security-endpoint-audit.md` | Security trust boundaries · external-payload route triage |
| `docs/a11y-audit.md` · `docs/perf-baseline.md` · `docs/embedding.md` · `docs/observability/` | Accessibility evidence · JS budgets & baseline · widget embed policy · Sentry/uptime contracts |
| `issues/` | Local markdown issue tracker + production-readiness roadmap (`open/`·`in-progress/`·`closed/`, waves, agent contract — see `issues/README.md`) |
| `docs/runbooks/` | Production runbooks — 6 scenarios (server-down, memory-pressure, gateway-5xx, db-locked-migration, rollback, backup-restore) |
| `docs/archive/` | Frozen history: session log, build notes, early assessment/matrix snapshots |
| `.env.example` | Annotated env variable list |

## Community & governance
`LICENSE` (proprietary) · `CONTRIBUTING.md` (setup + workflow) · `SECURITY.md` (disclosure policy) · `.github/CODEOWNERS` · `.github/PULL_REQUEST_TEMPLATE.md` · `.github/ISSUE_TEMPLATE/` (bug & feature forms) · `.github/dependabot.yml` · `.github/workflows/ci.yml`.

## Project structure
```
src/
  app/                  # App Router: / (SSR landing + signed-in app shell),
                        #   /chat/[publicId] public widget,
                        #   /help (Help Center), /legal, error/loading states, /api/*
  components/ui/        # shadcn/ui primitives (RTL-aware: logical ps-/pe-/start-/end-)
  components/app/       # Product views (dashboard views, auth panel, widget client)
  components/shared/    # Cross-view pieces (chat bubble, shared widgets)
  lib/i18n/             # Compile-time ar/en dictionaries — Arabic-first, t() falls back to ar
  lib/server/           # Auth/sessions, config (Zod-validated env), rate limiting,
                        #   RAG retrieval (BM25/IDF in-process, D36), billing, chat engine
  lib/                  # Client API helpers, plans, shared types, utils
prisma/schema.prisma    # SQLite schema (dev db at db/custom.db)
scripts/               # dev-watchdog.sh (sandbox self-healing), serve-production.sh,
                       #   load-validate.sh, seed.ts (db:seed), backup/restore,
                       #   i18n/perf/tracker/mission registry tooling
docs/                  # constitution · decisions/ (ADRs) · TASKS · CHANGELOG ·
                        #   runbooks/ · observability/ · api/ · archive/ (frozen)
```

## Production deployment (Docker)
```bash
docker build -t wasil-ai .
docker run -p 3000:3000 --env-file .env.production -v wasil-data:/app/data wasil-ai
```
Required env: `DATABASE_URL` (persist on a volume). `AUTH_SECRET` is **auto-generated and persisted beside the database** (`<db dir>/.auth-secret`, mode 0600) when unset — set it explicitly (32+ random bytes) to control rotation. `APP_URL` is only enforced when outbound email is configured (`RESEND_API_KEY` set); `auth.baseUrl()` otherwise falls back to the request origin.
Recommended: `REDIS_URL` (only for multi-instance rate limiting), `CRON_SECRET`, `SENTRY_DSN`, `STRIPE_*`, `RESEND_API_KEY`.
`DEMO_MODE` must be unset/false in production (demo login & seed endpoints 404). See `.env.example` for the full annotated variable list.

Set a load-balancer/uptime check on `GET /api/health` (DB probe, 200/503).

**Go/no-go:** before any deploy, re-run the readiness gate —
`docs/readiness-checklist.md` (ISSUE-036; machine state: `mission/state.json`
via `/api/mission`).

## Sandbox dev-ops (self-healing watchdog)
The 4GB sandbox kernel OOM-kills the dev server when memory grows past ~1.85GB, so two measured defenses hold the line (full rationale, tuning evidence and incident log: `docs/decisions/DECISIONS.md` D18/D18a/D18b):
1. **Root cause** — `next.config.ts` caps Turbopack caches at 512MB (`turbopackMemoryLimit`; `:3000` serves the prebuilt standalone artifact via `scripts/serve-production.sh`, so no V8 heap cap is needed).
2. **Backstop** — `scripts/dev-watchdog.sh` polls health + anonymous memory every 15s (guard 1.72GB, 45s post-restart grace, 120s backoff, rotates to `dev.log.1`, pre-warms hot routes → ~16s recovery).

**Law: never run `next build` while the dev server is up** — a co-resident build caused two kernel OOM kills (D18b). Validation harness: `scripts/load-validate.sh` (12 routes + real Arabic AI turns + 8min sampling).

Start once per sandbox boot (log: `dev-watchdog.log`):
```bash
setsid -f bash -c 'exec scripts/dev-watchdog.sh'
```

## Background jobs
The retention sweeper runs in-process (boot + every 6h). In multi-instance setups, keep exactly one instance with the sweeper or call `POST /api/cron/retention` (Bearer `CRON_SECRET`) from external cron instead.

## Stripe setup
1. Create products/prices for STARTER/GROWTH/BUSINESS.
2. Env: `STRIPE_SECRET_KEY`, `STRIPE_PRICE_STARTER|GROWTH|BUSINESS`, `STRIPE_WEBHOOK_SECRET`.
3. Webhook endpoint: `https://<your-domain>/api/billing/webhook` — events: `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`.
Without Stripe env the app falls back to sandbox plan activation (non-prod only).

## WhatsApp Cloud API (prepared, enable anytime)
1. Meta app → WhatsApp product; copy phone-number ID + WABA ID.
2. In-app: Channels → WhatsApp → enter credentials (verify token auto-generated, stored encrypted).
3. Meta webhook config: callback URL `https://<your-domain>/api/webhooks/whatsapp`, verify token = the generated one; subscribe to `messages` field.
4. Set `WHATSAPP_APP_SECRET` to validate `X-Hub-Signature-256` (strongly recommended).

## Security notes
- Sessions: opaque tokens, only SHA-256 stored; sliding refresh; sensitive events (password/2FA) invalidate other sessions.
- Secrets at rest (TOTP seeds, webhook secrets, WhatsApp verify tokens) are AES-256-GCM encrypted, keyed from `AUTH_SECRET` — rotating `AUTH_SECRET` requires a re-encrypt migration (decrypt with old key → write with new).
- RBAC: VIEWER < SUPPORT_AGENT < AGENT_MANAGER < ADMIN < OWNER; platform staff are a separate flag.
- All mutations pass same-origin checks + Zod validation; 2FA (TOTP) available per user.
