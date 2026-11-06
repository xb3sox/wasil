# 002 — Adopt conventional commits + PR template + branch naming

| | |
|---|---|
| **Epic** | EP1 — Repo & process (GitHub-friendliness) |
| **Labels** | `docs` |
| **Priority** | P2 |
| **Estimate** | S |
| **Depends on** | — |

## Problem
Git history is full of UUID-named auto-commits — 52 of them
(`git log --oneline | grep -E '^[0-9a-f]{7} [0-9a-f]{8}-'`), e.g.
`b82bf56 fed30b8d-8451-4ecc-a270-899bae5b746e`. History is unreadable, changes
are unreviewable, and no changelog tooling can parse it (blocks issue 005).

## Context
- No `CONTRIBUTING.md`, no `.github/PULL_REQUEST_TEMPLATE.md` exist
- Real history already uses readable prefixes on good commits (`ops:`, `copy:`),
  so the team gravitates to conventional style — it just isn't written down
- Must stay lightweight: this is a solo/small-team repo, not an enterprise gate

## Acceptance criteria
- [ ] `CONTRIBUTING.md` (or `docs/contributing.md`) documents conventional
      commits (`feat|fix|ops|copy|docs|chore: ...`) with Arabic-friendly PR
      description rules — AR and EN both welcome, copy may be authored in Arabic
- [ ] `.github/PULL_REQUEST_TEMPLATE.md` added: What/Why, Screenshots (RTL-aware),
      checklist (lint, typecheck, issue checkbox update)
- [ ] Branch naming documented: `feat/`, `fix/`, `ops/` prefixes
- [ ] Optional: lightweight commitlint (config-only, no CI gate) — skip if it
      adds friction; the written convention is the requirement
- [ ] No over-engineering: no signed-commit policy, no squash-bot, no heavy bots

## Out of scope
- Rewriting/git-filtering existing history (UUID commits stay as history)
- Changelog generation (issue 005, depends on this one)

## Verification
- `ls CONTRIBUTING.md .github/PULL_REQUEST_TEMPLATE.md` → both exist
- New commits follow `type: summary` (spot-check `git log --oneline` after a week)
- Open a test PR: template renders with the AR/EN guidance visible

## References
- `git log --oneline` (UUID-commit evidence), README.md
- docs/issues/README.md — label/PR conventions context
