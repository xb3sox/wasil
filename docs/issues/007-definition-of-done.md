# 007 — Definition of Done + verification protocol

| | |
|---|---|
| **Epic** | EP2 — Agent experience (AI-collaborator readiness) |
| **Labels** | `docs` `quality` |
| **Priority** | P1 |
| **Estimate** | S |
| **Depends on** | — |

## Problem
The agent contract in `docs/issues/README.md` already says "Follow the repo's
verification protocol (issue 007)" — but that file doesn't exist. "Done" is
currently implicit: lint/typecheck pass, maybe a browser glance, and the
load-validate thresholds (anon ≤1.6GB) live only inside the script's comments.

## Context
- `scripts/load-validate.sh` defines the pass line: "anon steady ≤1.6GB, no
  unexplained deaths, all core routes 2xx" — watchdog v4.1 guards at 1.72GB
- DECISIONS.md is the ADR log (D1–D19) where architectural choices are recorded
- Target: `docs/definition-of-done.md`, referenced by the agent contract,
  issue 006 (AGENTS.md), and the PR template from issue 002

## Acceptance criteria
- [ ] `docs/definition-of-done.md` created with a checkable list:
  - [ ] `bun run lint` — 0 errors
  - [ ] `bun run typecheck` — clean
  - [ ] Targeted browser check of touched surfaces (which routes, AR + EN, RTL)
  - [ ] `scripts/load-validate.sh` run when the change touches server memory or
        hot paths — pass: anon ≤1.6GB steady, no OOM, core routes 2xx
  - [ ] DECISIONS.md entry added for any architectural choice (ADR style, next
        D-number)
  - [ ] Issue checkboxes updated; PR linked (per agent contract step 5)
  - [ ] No unrelated churn (no drive-by reformats, no scope creep)
- [ ] Documented rule: skip load-validate only for pure-copy/docs/UI-copy
      changes; say so in the PR when skipping
- [ ] `docs/issues/README.md` agent-contract link target resolves to this file

## Out of scope
- Automating DoD enforcement in CI (issues 004/024 cover the machine-checkable parts)
- Rewriting load-validate.sh itself

## Verification
- `ls docs/definition-of-done.md`
- The link `docs/issues/007-definition-of-done.md` from the agent contract opens
- Run the checklist on a real change: lint/typecheck output + load-validate log
  showing `anon=…` under 1600MB in Phase C samples

## References
- `docs/issues/README.md` (agent contract), `scripts/load-validate.sh`,
  `scripts/dev-watchdog.sh`, DECISIONS.md D18b
