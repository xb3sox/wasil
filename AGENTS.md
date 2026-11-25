# AGENTS.md — Wasil AI (واصل AI)

Shared guidance for every AI coding agent (and human) in this repo. **Read this file
first**, then `README.md` (quick start, workflow, releases) and `docs/README.md` (docs
map — single index). One source of truth per topic: why →
`docs/DECISIONS.md` · binding law & precedence → `docs/CONSTITUTION.md` ·
product scope (v1 record, frozen) → `docs/archive/TASKS.md` · what changed →
root `CHANGELOG.md` · work items → `issues/`.

## Stack (do not swap without an ADR)

- Next.js 16 App Router + TypeScript 5 · **Bun** (never npm/yarn) · Tailwind 4 CSS-first
  (`@theme` in `src/app/globals.css` — no tailwind.config) · shadcn/ui (radix-nova
  preset) ·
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
| Verify all | `bun run verify` — lint + typecheck + test (~35s, 530 tests); the pre-commit gate |
| Fresh DB | `bun run db:push && bun run db:seed` |
| Load/memory check | `scripts/load-validate.sh` (dev server must be up) |

## Constitution & precedence (docs/CONSTITUTION.md — binding)

Conflicts resolve by precedence: (1) sandbox/platform/security laws (D18–D23, guard
matrix, CSP) → (2) explicit user requirements & approvals → (3) project invariants
(`issues/README.md` invariants, ADRs D1–D40) → (4) `docs/CONSTITUTION.md` articles →
(5) scoped instructions (this file's sections, issue scopes) → (6) general agent
preferences. Never silently weaken security, user requirements, or working
functionality — `[[ESCALATE]]` unresolved conflicts. Approval gates (build, destructive
data ops, security-sensitive changes, new dependencies): `docs/CONSTITUTION.md` §4.
One-time per clone: `git config core.hooksPath .githooks` — enables the pre-commit
`bun run verify` gate (escape hatch + rollback: `.githooks/README.md`).

## ⛔ Sandbox law (DECISIONS D18 → D23 — non-negotiable)

- :3000 is the user-visible surface: the **watchdog-supervised dev server**
  (`bun run dev`; tail `dev.log`). **Never run `bun run build` in this sandbox** —
  an uncoordinated co-resident build OOM-killed the kernel twice (D18b); the
  coordinated publish flow (D23) is platform-triggered only, never agent-run.
- Keep diffs small; commit often; if memory climbs, read the `dev-watchdog.log` /
  `dev.log` tails first.

## Conventions

- Conventional commits: `feat|fix|docs|test|chore|refactor|perf|ci: <subject>`.
- Reuse shadcn/ui primitives in `src/components/ui/` — never hand-roll.
- API routes follow existing patterns: JSON helpers in `src/lib/server/http.ts` /
  `json.ts`, auth via `src/lib/server/auth.ts` (tenant guard on every data route).
- Do not touch: `.zscripts/` (platform infra), `db/custom.db`, `upload/` (runtime).
- **Byte-truth rule (ISSUE-129):** ANSI-aware terminal rendering can consume
  `[m`-class sequences inside file content — YAML `branches: [main]` displays
  as `ain]`. Before diagnosing "corrupted" content, verify bytes with
  `grep -c`, `od -c`, or the file reader (phantom-bug precedent: ISSUE-004's
  branch-filter "fix", corrected by ISSUE-129).
- `docs/archive/` is frozen history — never edit it.
- i18n: 18 dict modules in `src/lib/i18n/dicts/` — new user-facing strings go in BOTH
  `ar` + `en`; `t()` falls back to Arabic.
- Server guard matrix (`src/lib/server/guard.ts` ↔ `src/components/app/app-shell.tsx`)
  and CSRF proof (D15) are do-not-regress invariants.
- Chat directive tokens (`[[LEAD]]` `[[APPT]]` `[[ESCALATE]]`) are parsed by
  `src/lib/server/directives.ts:3` (`DIRECTIVE_TOKEN_RE`) — never rename the tokens
  or scrub them from persisted rows; they drive the human-handoff contract.

## UI engineering (shadcn — read the skill first)

- Before any UI task, consult the installed **shadcn skill**; for kit components, run
  `bunx --bun shadcn@latest docs <component>` before first use in a task.
- Search order (D24): `src/components/shared/ui-bits.tsx` families → installed kit
  (`src/components/ui/`) → registry (`bunx --bun shadcn@latest search`) → justified
  custom. Never hand-roll Alert/Badge/Empty/Skeleton/Spinner/Separator/Progress.
- **Registry blocks — inspect before installing** (ISSUE-078/080/082): always
  `search` + `view` the source before adopting. Reject (and report, don't bypass):
  paywalled items, hardcoded-EN copy (breaks RTL/i18n), dark-locked or brand-off
  palettes, and one-effect-fits-nothing new dependencies. Vendored blocks must:
  import from existing deps (framer-motion, not motion/react), take color from
  tokens (`color-mix(in oklab, var(--primary) …)`, no hardcoded rgba/hex), carry a
  provenance header comment, be `aria-hidden` decorations, and degrade to nothing
  under `prefers-reduced-motion` (CSS blanket in globals.css **plus** a React
  `useReducedMotion` gate — belt and suspenders).
- **Motion law (ISSUE-082):** ONE authored motion moment per surface (the hero owns
  the spotlight); every decorative animation must survive its mask/composite CSS —
  when a decorative effect renders browser-fragile, remove it rather than repair it
  (the pricing plan's ring + badge already carry the emphasis).
- **Internal registry (D25):** `registry/dist/*.json` are GENERATED from live source
  by `bun run registry:build` — never edit dist by hand; edit the component, rerun
  the build. Catalog policy: only self-contained, provenance-carrying blocks
  reusable outside this repo. (The vendored marquee + shimmer-button entries were
  RETIRED with the flat-surface mandate — the catalog is currently empty.)
  Consume anywhere with the stock CLI:
  `bunx --bun shadcn@latest add registry/dist/wasil-<name>.json` (no server needed).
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
  dark, mobile width) against :3000** — a green build alone is not evidence the UI
  works. For UI edits, also run the impeccable detector
  (`skills/impeccable/scripts/impeccable detect --json <changed files>`) once per task.

## Reporting (every task, no exceptions)

- End every task with a **super short, clear report**: table of what changed + status,
  one-line verification results, one-line next step. No walls of text.
- **Chat style (standing default — this and every future session):** talk ultra short,
  clear, simple, concise — short bullets/tables, plain words, and **use emojis** in
  replies. Lead with status (✅/⚠️/❌). No long prose unless explicitly asked.

## Work items (local issue tracker)

- One file per issue in `issues/open|in-progress|closed/` — schema, workflow and sync
  rules: `issues/README.md`. IDs are stable; the **next free ID** lives in
  `issues/README.md` only (single source — never duplicate the number here).
- Pick from `issues/open/`, respect `depends_on` and the issue's *Do Not Modify* scope.
- Definition of Done for any change: `bun run verify` (lint + typecheck + test) green
  → issue checkboxes updated → CHANGELOG entry → conventional commit. Full protocol:
  `issues/README.md` (Agent contract).
- **[[ESCALATE]] when blocked**: failing checks you cannot explain, scope conflicts,
  or anything outside the issue's *Do Not Modify* boundary — stop and report instead
  of improvising (same spirit as the chat-engine handoff contract above).
- **Mission Control** (`mission/state.json`, ISSUE-098/D27 + 099/D28): when your task changes
  product-delivery reality (issue closed/reopened, gate status, new evidence), update
  the owning milestone + evidence there, then `bun run mission:reconcile`. After CODE
  changes, re-establish verification freshness with
  `bun run mission:reconcile --with-tests` — the verification stamp (`product.commit`)
  advances ONLY on a green suite (D28); a stamp behind HEAD is reported as drift in
  `/api/mission` and becomes the next-best action. Release is machine-gated: green
  gates + zero open production blockers + a recorded human `release` approval in
  `approvals[]` (constitution §4). Protocol: `issues/README.md` §Mission Control.

## Where to look

| Need | File |
|---|---|
| Human setup, workflow & releases | `README.md` (folded from `CONTRIBUTING.md`, ISSUE-132) |
| Why X is the way it is | `docs/DECISIONS.md` (ADR D1–D40, indexed) |
| Product scope (v1 record, frozen) | `docs/archive/TASKS.md` (live work items → `issues/`) |
| Changelog / status | root `CHANGELOG.md` (digests in `issues/closed/**`) |
| Roadmap, waves, agent contract | `issues/README.md` |
| History (frozen) | `docs/archive/` |
