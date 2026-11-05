# Wasil AI (واصل AI) — Arabic-first AI customer-support SaaS

Multitenant platform to build, train, and publish AI support agents: knowledge base (text/URL/FAQ/file RAG), website widget + WhatsApp channel, shared inbox with human takeover, leads & appointments capture, analytics, usage metering, Stripe billing, and a platform-ops console for Wasil staff.

## Stack

Next.js 16 (App Router) · TypeScript 5 · Tailwind CSS 4 + shadcn/ui (New York, Lucide icons) · Prisma + SQLite · Bun · TanStack Query (server state) + Zustand (client state) · In-memory rate limiting & caching by default (Redis strictly optional for multi-instance production) · z-ai-web-dev-sdk AI (streaming) · Stripe · Resend · Sentry (optional) · framer-motion · next-themes.

## Quick start
```bash
bun install
cp .env.example .env          # fill what you need; dev works with defaults
bun run db:push
bun run dev                   # http://localhost:3000
```

Demo accounts (only when `DEMO_MODE=true`, password `demo1234`):
`demo@wasil.ai` (owner) · `admin@wasil.ai` · `manager@wasil.ai` · `noura@wasil.ai` (agent) · `viewer@wasil.ai` · `platform@wasil.ai` (platform ops).

## Scripts
`dev` · `build` (standalone) · `start` · `lint` · `typecheck` · `db:push` · `db:generate` · `db:migrate` · `db:reset` (`postinstall` runs `prisma generate`).

## Project structure
```
src/
  app/                  # App Router: / (SPA shell), /chat/[publicId] public widget,
                        #   /help (Help Center), /legal, error/loading states, /api/*
  components/ui/        # shadcn/ui primitives (RTL-aware: logical ps-/pe-/start-/end-)
  components/app/       # Product views (dashboard views, auth panel, widget client)
  components/shared/    # Cross-view pieces (chat bubble, shared widgets)
  lib/i18n/             # Compile-time ar/en dictionaries — Arabic-first, t() falls back to ar
  lib/server/           # Auth/sessions, config (Zod-validated env), rate limiting,
                        #   RAG retrieval (TF-IDF in-process), billing, chat engine
  lib/                  # Client API helpers, plans, shared types, utils
prisma/schema.prisma    # SQLite schema (dev db at db/custom.db)
scripts/dev-watchdog.sh # Sandbox self-healing dev server (see Sandbox dev-ops)
mini-services/          # Optional side services (currently none active)
agent-ctx/              # Historical build-agent work notes
```

## Production deployment (Docker)
```bash
docker build -t wasil-ai .
docker run -p 3000:3000 --env-file .env.production -v wasil-data:/app/data wasil-ai
```
Required env: `DATABASE_URL` (persist on a volume), `AUTH_SECRET` (32+ random bytes), `APP_URL`.
Recommended: `REDIS_URL` (only for multi-instance rate limiting), `CRON_SECRET`, `SENTRY_DSN`, `STRIPE_*`, `RESEND_API_KEY`.
`DEMO_MODE` must be unset/false in production (demo login & seed endpoints 404). See `.env.example` for the full annotated variable list.

Set a load-balancer/uptime check on `GET /api/health` (DB probe, 200/503).

## Sandbox dev-ops (self-healing watchdog)
The sandbox runs with 4GB RAM; without limits the dev server's memory grows under activity until the kernel OOM-kills it at ~2.0GB anonymous (surfaced to users as "Internal Server Error" from the gateway). Two layers fix this:
1. **Root cause** — `next.config.ts` caps Turbopack's internal caches (`experimental.turbopackMemoryLimit: 1.5GB`, so it sheds caches instead of growing into the kill zone) and the dev script caps the V8 heap (`NODE_OPTIONS=--max-old-space-size=1024`, so GC runs under pressure).
2. **Backstop** — `scripts/dev-watchdog.sh` runs detached: 30s health checks, a guard on the server's **anonymous** memory (>1.75GB → controlled restart, well below the kernel's ~2.0GB kill line), 120s anti-thrash backoff, previous `dev.log` preserved as `dev.log.prev`, and hot routes pre-warmed after every restart (no cold-compile window).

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
