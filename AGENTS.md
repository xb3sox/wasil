# AGENTS.md — Wasil AI (واصل AI)

Shared guidance for every AI coding agent (and human) in this repo. **Read this file
first**, then `README.md` (docs map). One source of truth per topic: why →
`docs/decisions/DECISIONS.md` · product scope → `docs/TASKS.md` · what changed →
`docs/CHANGELOG.md` · work items → `issues/`.

## Stack (do not swap without an ADR)

- Next.js 16 App Router + TypeScript 5 · **Bun** (never npm/yarn) · Tailwind 4 CSS-first
  (`@theme` in `src/app/globals.css` — no tailwind.config) · shadcn/ui (New York) ·
  Prisma 6 + SQLite (`db/custom.db`; URLs resolve relative to `prisma/`) ·
  Zustand + TanStack Query · z-ai-web-dev-sdk (**server-side only** — never import in
  client code). Arabic-first: every user-facing string goes through `src/lib/i18n/`
  (ar + en dicts).

## Commands

| Task | Command |
|---|---|
| Dev server | `bun run dev` (port 3000; tail `dev.log` for errors) |
| Tests | `bun run test` — vitest regression suite. **Never `bun test`** (wrong runner) |
| Lint / types | `bun run lint` · `bun run typecheck` |
| Fresh DB | `bun run db:push && bun run db:seed` |
| Load/memory check | `scripts/load-validate.sh` (dev server must be up) |

## ⛔ Sandbox memory law (DECISIONS D18 → D23 — non-negotiable)

- :3000 serves the **production standalone build** (`scripts/serve-production.sh`, D23)
  — code changes are visible on :3000 only after a coordinated rebuild.
- **Builds only via the watchdog-coordinated flow** (`bun run build` alone or
  `bash .zscripts/build.sh` — watchdog v5 detects the build, checkpoints the WAL,
  swaps :3000 to the fresh artifact post-build). Never hand-run build steps against a
  live :3000 outside this flow; an uncoordinated co-resident build OOM-killed the
  kernel twice (D18b).
- Keep diffs small; commit often; if memory climbs, read the `dev-watchdog.log` /
  `dev.log` tails first.

## Conventions

- Conventional commits: `feat|fix|docs|test|chore|refactor|perf|ci: <subject>`.
- Reuse shadcn/ui primitives in `src/components/ui/` — never hand-roll.
- API routes follow existing patterns: JSON helpers in `src/lib/server/http.ts` /
  `json.ts`, auth via `src/lib/server/auth.ts` (tenant guard on every data route).
- Do not touch: `.zscripts/` (platform infra), `db/custom.db`, `upload/` (runtime).
- `docs/archive/` is frozen history — never edit it.
- i18n: 15 dict modules in `src/lib/i18n/dicts/` — new user-facing strings go in BOTH
  `ar` + `en`; `t()` falls back to Arabic.
- Server guard matrix (`src/lib/server/guard.ts` ↔ `src/components/app/app-shell.tsx`)
  and CSRF proof (D15) are do-not-regress invariants.
- Chat directive tokens (`[[LEAD]]` `[[APPT]]` `[[ESCALATE]]`) are parsed by
  `src/lib/server/chat-engine.ts:107` (`DIRECTIVE_TOKEN_RE`) — never rename the tokens
  or scrub them from persisted rows; they drive the human-handoff contract.

## UI engineering (shadcn — read the skill first)

- Before any UI task, consult the installed **shadcn skill**; for kit components, run
  `bunx --bun shadcn@latest docs <component>` before first use in a task.
- Search order (D24): `src/components/shared/ui-bits.tsx` families → installed kit
  (`src/components/ui/`) → registry (`bunx --bun shadcn@latest search`) → justified
  custom. Never hand-roll Alert/Badge/Empty/Skeleton/Spinner/Separator/Progress.
- **Forms use the Field grammar** (D24): `FieldGroup`/`Field`/`FieldLabel`/
  `FieldError` — `data-invalid` on the Field pairs with `aria-invalid` on the
  control; `FieldError` owns `role="alert"` + the `aria-describedby` id. New forms
  must use it; existing forms migrate opportunistically.
- Styling laws (ISSUE-045): flex `gap-*` (never `space-y-*`), `size-*` for squares,
  semantic tokens only (no raw palette colors / no `dark:` color overrides;
  documented exceptions: share page D21-3), **logical properties only** (ps/pe/ms/me
  — physical pl/pr/ml/mr breaks RTL), `cn()` for conditional classes.
- Count chips inside `<button>` stay `<span>` — kit Badge renders a `<div>` (invalid
  phrasing content). `data-icon` is deferred (D24) until the kit refresh implements
  its CSS; `Button` auto-sizes svg icons via `[&_svg:not([class*='size-'])]:size-4`
  — never put `size-*` on an icon inside `Button` (ISSUE-075).
- Tinted label chips use `Badge variant="soft"` (`bg-primary/10 text-primary`,
  ISSUE-075) — do not hand-roll `bg-primary/10` chip spans in new code.
- UI change gates: typecheck + lint + tests **+ browser E2E (AR-RTL and EN, light +
  dark, mobile width) against :3000 after the coordinated rebuild** (D23) — a green
  build alone is not evidence the UI works.

## Reporting (every task, no exceptions)

- End every task with a **super short, clear report**: table of what changed + status,
  one-line verification results, one-line next step. No walls of text.

## Work items (local issue tracker)

- One file per issue in `issues/open|in-progress|closed/` — schema, workflow and sync
  rules: `issues/README.md`. IDs are stable; **next free ID: ISSUE-077**.
- Pick from `issues/open/`, respect `depends_on` and the issue's *Do Not Modify* scope.
- Definition of Done for any change: `bun run test` + `bun run lint` +
  `bun run typecheck` green → issue checkboxes updated → CHANGELOG entry → conventional
  commit. Full protocol: `issues/README.md` (Agent contract).
- **[[ESCALATE]] when blocked**: failing checks you cannot explain, scope conflicts,
  or anything outside the issue's *Do Not Modify* boundary — stop and report instead
  of improvising (same spirit as the chat-engine handoff contract above).

## Where to look

| Need | File |
|---|---|
| Human setup & quick start | `README.md` · `CONTRIBUTING.md` |
| Why X is the way it is | `docs/decisions/DECISIONS.md` (ADR D1–D24, indexed) |
| Product scope / milestones | `docs/TASKS.md` |
| Changelog / status | `docs/CHANGELOG.md` |
| Roadmap, waves, agent contract | `issues/README.md` |
| History (frozen) | `docs/archive/` |
