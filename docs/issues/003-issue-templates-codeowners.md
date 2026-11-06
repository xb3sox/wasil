# 003 — Issue templates, label set, CODEOWNERS

| | |
|---|---|
| **Epic** | EP1 — Repo & process (GitHub-friendliness) |
| **Labels** | `docs` |
| **Priority** | P2 |
| **Estimate** | S |
| **Depends on** | — |

## Problem
`.github/` contains only `workflows/ci.yml` — no issue templates, no CODEOWNERS.
External reports arrive unstructured, and the project's own backlog
(`docs/issues/README.md`, issues 001–030) has no GitHub-native entry point.

## Context
- Label taxonomy is already defined in `docs/issues/README.md`:
  `security` `hardening` `ci` `docs` `infra` `quality` `billing` `blocked`
- Priorities: `P0`–`P3`; epics `EP1`–`EP7` — templates should nudge filers
  toward the same vocabulary so GitHub labels mirror the file backlog
- Repo has no `origin` remote yet — CODEOWNERS handle must be a placeholder
  until the remote lands

## Acceptance criteria
- [ ] `.github/ISSUE_TEMPLATE/bug_report.yml` — expected behavior, repro steps,
      logs (`dev.log`, `server.log`, watchdog log), area/labels dropdown
- [ ] `.github/ISSUE_TEMPLATE/feature_request.yml` — problem statement,
      proposed solution, epic suggestion (EP1–EP7)
- [ ] `.github/ISSUE_TEMPLATE/config.yml` — `contact_links` entry pointing to
      `docs/issues/README.md` as the planning backlog
- [ ] Label set matches the README taxonomy exactly (the 8 labels above,
      plus `P0`–`P3` if used by templates)
- [ ] `CODEOWNERS` with `@owner` entries for `src/` and `docs/`
      (replace with the real handle when the GitHub remote is created)

## Out of scope
- Filing all 30 backlog issues as GitHub issues (separate mechanical task)
- CI enforcement of labels on PRs

## Verification
- `ls .github/ISSUE_TEMPLATE/` → 3 YAML files; `ls .github/CODEOWNERS`
- YAML parses: `bun -e "const y=require('js-yaml');…"` or paste into GitHub UI
- Labels on GitHub match `docs/issues/README.md` line "Labels" 1:1

## References
- `docs/issues/README.md` (Conventions + Index), `.github/workflows/ci.yml`
