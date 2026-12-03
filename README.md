# Wasil

Arabic-first customer AI operations platform (monorepo: Next.js web app, API, DB, worker).

Product and architecture docs: [PRD.md](./PRD.md), [ARCHITECTURE.md](./ARCHITECTURE.md), [CONTRIBUTING.md](./CONTRIBUTING.md), [TESTING.md](./TESTING.md). Agent guide: [AGENTS.md](./AGENTS.md).

## Getting started

Prerequisites: Node 24 (`.nvmrc`), pnpm 12 (`corepack enable`), Docker (Docker Desktop on Windows/macOS).

```bash
pnpm install

# 1. Env files are copied from the committed templates (the real files are gitignored).
cp .env.example .env
cp apps/web/.env.example apps/web/.env.local
#    PowerShell: Copy-Item .env.example .env; Copy-Item apps/web/.env.example apps/web/.env.local

# 2. Start Postgres (pgvector), S3 storage and Mailpit, create the S3 bucket, migrate and seed the DB.
pnpm services:setup

# 3. Run the app (http://localhost:3000).
pnpm dev
```

Optional, dev only: `pnpm with-env pnpm -F @workspace/db db:seed:demo` fills the seeded workspace with an Arabic demo business (agents, conversations, leads, appointments, analytics data) for screenshots and videos. It is idempotent and refuses to run in production.

The commands are identical in Git Bash, PowerShell, macOS and Linux. Docker Compose reads the root `.env`, so one file configures both the containers and the app.

Billing uses Moyasar, and the app refuses to start without its keys. Before `pnpm dev`, uncomment and fill `MOYASAR_SECRET_KEY` (the `sk_test_...` key of a Moyasar test account) and `MOYASAR_WEBHOOK_SECRET` (any value of 16+ characters) in the root `.env`. Never put live keys in a local file.

### What `pnpm services:*` does

| Script                 | Effect                                                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `pnpm services:start`  | Starts `db`, `mailpit`, `s3` and waits until each is healthy, then runs the one-shot `s3-init` (bucket + CORS, idempotent). |
| `pnpm services:setup`  | `services:start`, then DB migrations and seed.                                                                              |
| `pnpm services:status` | `docker compose ps`.                                                                                                        |
| `pnpm services:logs`   | Follows container logs.                                                                                                     |
| `pnpm services:stop`   | `docker compose down`: containers are removed, the data volumes `wasil_postgres_data` and `wasil_s3_data` are kept.         |

### Ports

Defaults avoid the common 5432 / 1025 / 8025 / 9000 so they do not collide with other local services. Change any of them in the root `.env` (and keep the matching URL variable in step). `apps/web/.env.local` repeats the `NODEMAILER_*` and `S3_*` values, so change them there too if you run `pnpm --filter web test:e2e` or the web app directly.

| Service                 | Host port default | Variable            | Keep in step with             |
| ----------------------- | ----------------- | ------------------- | ----------------------------- |
| Postgres                | `54329`           | `POSTGRES_PORT`     | port in `DATABASE_URL`        |
| S3 API (RustFS)         | `19000`           | `S3_PORT`           | port in `S3_ENDPOINT`         |
| S3 web console          | `19001`           | `S3_CONSOLE_PORT`   | -                             |
| Mailpit SMTP            | `11025`           | `MAILPIT_SMTP_PORT` | `NODEMAILER_PORT`             |
| Mailpit inbox (web/API) | `18025`           | `MAILPIT_WEB_PORT`  | `MAILPIT_URL` for e2e, if set |

Local credentials are throwaway dev values from the templates (database and user `wasil`, S3 bucket `wasil-local`). The Mailpit inbox is at http://localhost:18025.

### Coming from the old `turbostarter` stack

The compose project is now `wasil`, so containers and volumes are named `wasil-*` / `wasil_*`. Volumes of an older checkout (`turbostarter_postgres_data`, `turbostarter_s3_data`) are not reused: the new stack starts empty. Dev data is disposable (`pnpm services:setup` migrates and seeds again); to keep a database, dump it from the old container before stopping it and restore it into the new one.

### Troubleshooting

- A port is already allocated: set another one in `.env`, re-run `pnpm services:start`, and update the matching URL.
- Env not loaded in a script: prefix it with `pnpm with-env`.
- Re-create the bucket or re-apply its CORS policy: `docker compose run --rm s3-init`.
