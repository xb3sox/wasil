---
name: "AGENTS.md onboarding for autonomous agents"
id: "ISSUE-006"
labels: ["epic:agent-experience", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-006 — CLOSED 2026-11-06 (commit 648cd03 + follow-up). AGENTS.md: 71 lines; all paths verified.

# ISSUE-006 — AGENTS.md onboarding for autonomous agents

## Overview
No root `AGENTS.md` exists — AI collaborators must rediscover the stack, the sandbox
memory law, and the kill-switch rules from a 17KB ADR file and shell scripts every
session. The most expensive lesson (never `next build` beside the dev server — kernel OOM,
D18b) is buried. Outcome: one root file an agent reads first, before touching anything.

## Current State & Identified Gap
- No `AGENTS.md` at repo root (verified); DECISIONS.md carries the memory law only
  implicitly (D18→D18a→D18b chain).
- Verified facts to encode: `next.config.ts:61` `turbopackMemoryLimit: 536870912` (512MB);
  `dev` script sets `NODE_OPTIONS=--max-old-space-size=768`; `scripts/dev-watchdog.sh`
  v4.1 guards at 1.72GB anon (`RSS_LIMIT_KB` default 1803366; steady ~1.4GB).
- `scripts/load-validate.sh` exists but its pass line (anon ≤1.6GB steady, routes 2xx) is
  only discoverable inside the script's comments.

## Target Files & Path Scope
**Create:**
- `AGENTS.md` (repo root) — the single agent-onboarding file.
**Modify:**
- Nothing else — this is a one-file issue.
**Do Not Modify:**
- `DECISIONS.md` (link, don't duplicate ADR prose), `next.config.ts`, `package.json`,
  `scripts/**`, `issues/**`, anything under `src/`, `prisma/schema.prisma`.

## Detailed Technical Requirements
1. Stack summary (≤10 lines): Next.js 16 App Router single-route SPA shell (D2), Bun 1.3,
   TS5, Tailwind4 + shadcn/new-york, Prisma 6 + SQLite (`db push`), z-ai-web-dev-sdk,
   TanStack Query 5 + Zustand 5.
2. Commands with one-line "when to use": `bun run dev`, `bun run lint`, `bun run
   typecheck`, `bun run db:push`, `bun run db:seed` (lands with ISSUE-001),
   `scripts/load-validate.sh` (memory/hot-path changes).
3. Sandbox memory law, stated imperatively: NEVER run `next build` (or any heavy process)
   beside the dev server — kernel OOM, DECISIONS D18b; caps 512MB turbopack / 768MB
   old-space; watchdog v4.1 kills at 1.72GB anon. Build verification happens in CI
   (ISSUE-004), never locally.
4. Key path map — verify every path before writing it: `src/app` (SPA shell +
   `api/*`: auth, billing, conversations, knowledge, health, widget, v1, webhooks, …),
   `src/components/{app,marketing,shared,ui}`, `src/lib/server/*` with one-line roles
   (`auth.ts`, `guard.ts`, `chat-engine.ts`, `ai.ts`, `ai-provider.ts`, `billing.ts`,
   `knowledge.ts`, `rag.ts`, `demo.ts`, `usage.ts`), `src/lib/i18n/dicts/` (15 paired
   dicts), `prisma/schema.prisma` (21 models), `public/widget.js`.
5. i18n rules: never rename dictionary keys; AR + EN kept in sync; RTL via logical CSS
   properties (ps/pe/ms/me — never pl/pr).
6. Escalation-marker warning: `[[ESCALATE(:REASON)]]` and sibling directives matched by
   `DIRECTIVE_TOKEN_RE` (`src/lib/server/chat-engine.ts:107`) are functional contract
   strings — do not reword them.
7. Pointer to the DoD/verification protocol: `issues/007-definition-of-done.md`.

## Implementation Constraints
- Link DECISIONS.md entries (D2, D3, D11, D18/D18a/D18b, D19) — never paste ADR prose.
- Keep the whole file ≤ ~120 lines: fully readable in one agent context window.
- Out of scope: docs/ consolidation (ISSUE-008), DoD content itself (ISSUE-007).

## Agent Self-Verification Commands
```bash
ls AGENTS.md
grep -c "D18b" AGENTS.md                          # ≥1 — build ban stated
grep -c "ESCALATE" AGENTS.md                      # contract warning present
test -d src/components/app && test -f src/lib/server/chat-engine.ts \
  && test -f public/widget.js && test -f prisma/schema.prisma && echo PATHS-OK
ls src/lib/i18n/dicts/ | wc -l                    # 15
bun run lint && bun run typecheck                 # docs-only, stays clean
```

## Acceptance Criteria
- [x] Root `AGENTS.md` with stack summary, commands, sandbox memory law, path map, i18n
      rules, escalation warning, DoD pointer.
- [x] Build ban stated with the D18b citation; memory caps + watchdog numbers verbatim.
- [x] Every path in the map resolves (`test -f` checks); dict count = 15.
- [x] `[[ESCALATE]]` contract warning present, citing `chat-engine.ts:107`.
- [x] No DECISIONS.md prose duplicated; file ≤ ~120 lines.

## Context & Hints for AI Agents
- Front-load the memory law and verification commands — stack facts can be terse. This
  file is the first thing future agents read; drift in the path map kills trust, so run
  the `test -f` checks for every path you write.
- The server guard matrix (`guard.ts` ↔ `app-shell.tsx`) and CSRF proof (D15) are
  do-not-regress invariants worth one line each in the path map.
- Related: ISSUE-007 (DoD it points to), ISSUE-001 (`db:seed` command), ISSUE-008
  (where the docs live after consolidation).
