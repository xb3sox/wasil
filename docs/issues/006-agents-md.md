# 006 — AGENTS.md — AI-collaborator onboarding guide

| | |
|---|---|
| **Epic** | EP2 — Agent experience (AI-collaborator readiness) |
| **Labels** | `docs` |
| **Priority** | P1 |
| **Estimate** | S |
| **Depends on** | — |

## Problem
No root `AGENTS.md` exists — AI collaborators must rediscover the stack, the
memory constraints, and the sandbox kill-switch rules from DECISIONS.md and
shell scripts every session. The most expensive lesson (never run `next build`
next to the dev server — kernel OOM, D18b) is buried in a 17KB ADR file.

## Context
- Memory facts to encode: `next.config.ts` `experimental.turbopackMemoryLimit`
  = 536870912 (512MB); `dev` script runs `NODE_OPTIONS=--max-old-space-size=768`;
  watchdog `scripts/dev-watchdog.sh` v4.1 guards at 1.72GB anon (steady ~1.35GB,
  45s restart-grace) — DECISIONS D18/D18a/D18b
- Real paths for the map: `src/app` (`page.tsx`, `chat/`, `help/`, `legal/`,
  `api/*` — auth, billing, chat, conversations, knowledge, health, widget, v1);
  `src/components/{app,marketing,shared,ui}`; `src/lib/server/*` (`auth.ts`,
  `chat-engine.ts`, `ai.ts`, `billing.ts`, `knowledge.ts`, `rag.ts`, `demo.ts`);
  `src/lib/i18n/dicts/` (16 namespaced dictionaries)
- i18n contract: DECISIONS D11 — compile-time TS dictionaries, Arabic-first
  (`t(key)` falls back to Arabic), RTL via logical CSS properties

## Acceptance criteria
- [ ] Root `AGENTS.md` with sections: stack summary; commands (`bun run
      dev/lint/typecheck/db:push`); sandbox constraints; key path map; i18n rules
- [ ] Sandbox constraints state verbatim-style: NEVER run `next build` (or heavy
      processes) next to the dev server — kernel OOM, DECISIONS D18b; memory
      caps 512MB turbopack / 768MB old-space; watchdog v4.1 1.72GB anon guard
- [ ] i18n rules: never rename dictionary keys; AR + EN kept in sync; logical
      CSS properties everywhere (RTL)
- [ ] Points to the verification protocol in `docs/issues/007` for DoD checks
- [ ] Every path referenced in the map exists (no invented files)

## Out of scope
- Repeating DECISIONS.md content — link to it, don't duplicate ADR text
- docs/ consolidation (issue 008)

## Verification
- `ls AGENTS.md`; every path in the map resolves
  (`test -d src/components/app && test -f src/lib/server/chat-engine.ts` …)
- `grep -c "D18b" AGENTS.md` ≥ 1 — the build ban is stated

## References
- DECISIONS.md D11, D18, D18a, D18b · `next.config.ts` · `scripts/dev-watchdog.sh`
- `docs/issues/007-definition-of-done.md`, docs/issues/README.md (agent contract)
