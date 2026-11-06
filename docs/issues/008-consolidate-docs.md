# 008 — Consolidate project docs into docs/ with ADR index

| | |
|---|---|
| **Epic** | EP2 — Agent experience (AI-collaborator readiness) |
| **Labels** | `docs` |
| **Priority** | P2 |
| **Estimate** | M |
| **Depends on** | — |

## Problem
The three project-history docs live at root: `PROGRESS.md` (52KB — 52,233 bytes),
`TASKS.md` (7.7KB), `DECISIONS.md` (17.3KB, D1–D19 ADR-style). Root is
cluttered, README offers no map, and new contributors (human or AI) can't tell
which doc is authoritative for what.

## Context
- DECISIONS.md is a living ADR log — D18→D18a→D18b shows the extend-chain
  pattern; it must keep growing as-is (issues 001–027 all cite it)
- PROGRESS.md is append-only history; TASKS.md holds slice planning (e.g.
  Slice H referenced by issue 027)
- Issue 006 (AGENTS.md) links to these docs; issue 027 cites TASKS.md Slice H —
  any move must not break those references
- Rule: prefer `git mv` + pointer stubs over rewriting — no information loss

## Acceptance criteria
- [ ] Chosen structure implemented: either `docs/decisions/`, `docs/tasks/`,
      `docs/progress/`, or docs stay at root with a `docs/` index file —
      decision recorded in the PR
- [ ] DECISIONS.md continues as a single ADR log with a numbered index at top
      (D1–D19 today; new entries append D20+)
- [ ] README gains a link map: README (what/how to run) · DECISIONS (why) ·
      TASKS (what's planned) · PROGRESS (what happened) · docs/issues (backlog)
- [ ] Zero information loss: files are moved with `git mv` (history follows)
      or left in place behind the index — no content rewrites
- [ ] All cross-references updated (issue files, AGENTS.md, agent contract
      paths) so no link points at a missing path

## Out of scope
- Summarizing/rewriting/truncating any doc's content
- Splitting DECISIONS.md into one file per ADR

## Verification
- `wc -c` before/after: byte counts preserved for moved files (± pointer stubs)
- `git log --follow --oneline -- docs/decisions.md` (or chosen path) shows history
- `grep -rn "TASKS.md\|DECISIONS.md\|PROGRESS.md" docs/ README.md AGENTS.md` —
  every reference resolves to an existing path
- `bun run lint && bun run typecheck` still clean (docs-only change)

## References
- `PROGRESS.md`, `TASKS.md`, `DECISIONS.md` (D1–D19), `README.md`,
  docs/issues/README.md, issue 006 (AGENTS.md), issue 027 (TASKS.md Slice H)
