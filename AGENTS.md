# AGENTS.md

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root — prefer `apps/web/node_modules/next/dist/docs/` or the workspace hoist) before writing any Next.js code. Heed deprecation notices.

This block is written for Next.js 16.4. Verify patterns against bundled docs when upgrading.

<!-- END:nextjs-agent-rules -->

Guide for AI agents working on the Wasil monorepo.

## Communication style

- Always talk ultra-short, clear, concise, and simple.
- Use emojis to make updates easy to scan.
- Bullet points over paragraphs; zero filler.

## Agent rules

**DO:**

- Read existing files before editing; understand imports and structure first
- Keep diffs minimal and scoped to the request
- Use `pnpm --filter <pkg>` for package-specific commands
- Use `pnpm with-env` for commands needing environment variables
- Add dependencies via `pnpm add -F <pkg>` in the appropriate package
- Follow existing code style, naming, and file layout
- Use explicit types; prefer `interface` over `type` for objects
- Use Zod for validation
- Check `packages/*` for shared helpers before duplicating logic
- Import from package entry points (`@workspace/ui-web`, not deep paths)

**DON'T:**

- Commit, push, or modify git state unless explicitly asked
- Run destructive commands (`reset --hard`, force-push) without permission
- Invent ad-hoc scripts; use repo commands from the table below
- Reformat unrelated code or make drive-by changes
- Delete or rewrite unrelated code
- Use `any` or unsafe type casts
- Use enums (prefer maps/objects)
- Use classes (prefer functions)

## Where to look first

| Task              | Start here                                          |
| ----------------- | --------------------------------------------------- |
| Auth logic        | `packages/auth/` → then app-specific usage          |
| API endpoints     | `packages/api/src/modules/`                         |
| Database schema   | `packages/db/src/schema/`                           |
| UI components     | `packages/ui/web/`                                  |
| Billing           | `packages/billing/{shared,web}/`                    |
| Feature flags     | `packages/flags/` → `flags-web` / `flags-extension` |
| Translations      | `packages/i18n/src/translations/`                   |
| Email templates   | `packages/email/src/templates/`                     |
| Web pages         | `apps/web/src/app/[locale]/`                        |
| Extension entries | `apps/extension/src/app/`                           |

## Project structure

```
apps/
  web/         Next.js App Router (src/app/[locale]/{(marketing),auth,dashboard,admin})
  extension/   WXT + React (src/app/{background,content,popup,options,sidepanel,...})

packages/
  api/         @workspace/api       Hono modules (admin,ai,auth,billing,organization,storage)
  auth/        @workspace/auth      Better Auth server + clients (src/client/web.ts)
  billing/     @workspace/billing   Shared + web (Stripe,LemonSqueezy,Polar,Moyasar)
  flags/       @workspace/flags     OpenFeature helpers + flags-web / flags-extension
  cms/         @workspace/cms       MDX content (blog, legal)
  db/          @workspace/db        Drizzle schema, migrations, scripts
  email/       @workspace/email     React Email templates + providers
  i18n/        @workspace/i18n      Translations + server/client utils
  shared/      @workspace/shared    Constants, schema, logger, hooks, utils
  storage/     @workspace/storage   S3 storage providers
  analytics/   @workspace/analytics[-web|-extension]
  monitoring/  @workspace/monitoring[-web|-extension]
  ui/          @workspace/ui[-web]

tooling/       oxfmt, oxlint, typescript, vitest, github, scripts
```

## Commands

| Task               | Command                                                    |
| ------------------ | ---------------------------------------------------------- |
| Install deps       | `pnpm install`                                             |
| Dev (all/specific) | `pnpm dev` / `pnpm --filter <app> dev`                     |
| Build              | `pnpm build` / `pnpm --filter <app> build`                 |
| Extension build    | `pnpm --filter extension build:chrome` / `build:firefox`   |
| Lint/Format        | `pnpm lint` / `pnpm format`                                |
| Fix lint/format    | `pnpm lint:fix` / `pnpm format:fix`                        |
| Test               | `pnpm test`                                                |
| Clean              | `pnpm clean`                                               |
| Services           | `pnpm services:setup` / `services:start` / `services:stop` |
| DB migrate         | `pnpm with-env pnpm -F @workspace/db db:migrate`           |
| DB generate        | `pnpm with-env pnpm -F @workspace/db db:generate`          |
| DB studio          | `pnpm with-env pnpm -F @workspace/db db:studio`            |

Environment: copy the committed templates (the real files are gitignored): `cp .env.example .env` and `cp apps/web/.env.example apps/web/.env.local` (PowerShell: `Copy-Item`). Docker Compose reads the root `.env` too.

Local stack (`docker-compose.yml`, project `wasil`): Postgres+pgvector (`POSTGRES_PORT`, default 54329), RustFS S3 (`S3_PORT` 19000, console `S3_CONSOLE_PORT` 19001, bucket `wasil-local` created by the one-shot `s3-init`), Mailpit (SMTP `MAILPIT_SMTP_PORT` 11025, inbox `MAILPIT_WEB_PORT` 18025). Defaults avoid 5432/1025/8025/9000; see README "Getting started". `pnpm services:setup` = start (waits for health, creates bucket) + migrate + seed. Do not run `docker compose down` while others use the shared DB container.

## Code conventions

- TypeScript: functional, declarative; no classes
- Naming: `isLoading`, `hasError`, `handleClick`
- File layout: exported component → subcomponents → helpers → types
- Error handling: guard clauses, early returns
- JSX: declarative, minimal curly braces
- Commits: Conventional Commits

## App-specific

**Web:** RSC by default; `use client` only when needed; `Suspense` for client components; `nuqs` for URL state; `@workspace/ui-web`. Next.js 16.4: `proxy.ts` (not middleware); error boundaries use `retry` (not `reset`); TypeScript 7 via project-local `tsc`; locale via `next/root-params` (`~/lib/i18n`).

**Extension:** background for long tasks; content scripts for DOM; WXT messaging; `@workspace/ui-web`

## Troubleshooting

| Issue            | Fix                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------- |
| Version mismatch | Check `package.json#packageManager`                                                      |
| Services refused | `pnpm services:start`, verify Docker running; port taken: set another `*_PORT` in `.env` |
| Env not loaded   | Copy `.env.example` to `.env` at root; use `pnpm with-env`                               |
| Module issues    | `pnpm clean && pnpm install`                                                             |
