---
name: "Conventional commits + PR template"
id: "ISSUE-002"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:medium"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

> Progress 2026-11-06: `.github/PULL_REQUEST_TEMPLATE.md` + `CONTRIBUTING.md` (commit types, AR/EN rule, branch naming) added; commitlint intentionally skipped. Remaining: optional commitlint decision.

# ISSUE-002 — Conventional commits + PR template

## Overview
17 of the last 20 commits are bare UUID subjects (e.g. `b82bf56 fed30b8d-…`), making
history unreadable, changes unreviewable, and changelog tooling impossible (blocks
ISSUE-005). Outcome: a written commit convention, a PR template, and branch naming —
documented, lightweight, no CI gates.

## Current State & Identified Gap
- `git log --oneline -20` → 17/20 UUID subjects; history is unusable for review or
  automated changelogs.
- 3 good commits prove the team already gravitates to `type: summary`:
  `7bc4a03 docs:`, `475f2ea copy:`, `0def3f4 ops:` — the convention just isn't written down.
- No `CONTRIBUTING.md`, no `.github/PULL_REQUEST_TEMPLATE.md` (verified: `.github/` holds
  only `workflows/ci.yml`).

## Target Files & Path Scope
**Create:**
- `CONTRIBUTING.md` — commit convention, branch naming, PR rules (AR/EN).
- `.github/PULL_REQUEST_TEMPLATE.md` — What/Why, screenshots, checklist.
**Modify:**
- Nothing else — the two files above are the entire diff.
**Do Not Modify:**
- `.github/workflows/**` (no commitlint CI job, no bots), anything under `src/`,
  `issues/**`, git history (never rewrite/filter UUID commits).

## Detailed Technical Requirements
1. `CONTRIBUTING.md` documents conventional commits `feat|fix|ops|copy|docs|chore: summary`
   — the prefixes already proven in good history plus the obvious standard ones.
2. Arabic-friendly rule: PR descriptions and `copy:`/`docs:` summaries may be authored in
   Arabic; AR and EN both welcome. State it explicitly so agents don't "normalize" it away.
3. Branch naming: `feat/…`, `fix/…`, `ops/…` prefixes, one example each.
4. PR template sections: What/Why · Screenshots (RTL-aware — ask for AR + EN shots on UI
   changes) · Checklist: `bun run lint` 0 errors, `bun run typecheck` clean, issue
   checkboxes updated, Do-Not-Modify scopes honored.
5. Optional: commitlint as config-only dependency — no CI gate, no git hooks. Skip it if
   it adds friction; the written convention is the requirement.

## Implementation Constraints
- Deliberately lightweight (solo/small-team repo): no signed-commit policy, no squash-bot,
  no heavy automation, no workflow changes, no over-engineering.
- Existing UUID commits stay as history — out of scope: any history rewrite.
- Changelog generation belongs to ISSUE-005 (it parses this convention).

## Agent Self-Verification Commands
```bash
ls CONTRIBUTING.md .github/PULL_REQUEST_TEMPLATE.md       # both exist
grep -cE "feat|fix|ops|copy|docs|chore" CONTRIBUTING.md   # convention stated
grep -c "bun run lint" .github/PULL_REQUEST_TEMPLATE.md
git log --oneline -5                                      # your commits follow type: summary
git diff --name-only                                      # only the 2 new files
bun run lint && bun run typecheck                         # docs-only, stays clean
```

## Acceptance Criteria
- [x] `CONTRIBUTING.md` exists with commit types, AR/EN rule, and branch naming.
- [x] `.github/PULL_REQUEST_TEMPLATE.md` exists; renders on a new PR with AR/EN guidance.
- [x] Optional commitlint is config-only or skipped; no CI gate added.
- [x] `git diff --name-only` shows only the two new files.
- [x] All commits made for this issue follow `type: summary`.

## Context & Hints for AI Agents
- The PR-template checklist mirrors the agent contract (`issues/README.md` steps 5–7)
  and ISSUE-007's DoD — keep wording consistent, don't invent new gates.
- Keep both files ~1 screen each; long CONTRIBUTING files go unread.
- Related: ISSUE-005 (changelog parses `type:` prefixes — blocked on this), ISSUE-003
  (same `.github/` area, different files — parallel-safe).


## Execution record (closed 2026-11-06)
- Self-verification re-run today: both files exist; commit convention stated in
  CONTRIBUTING.md; PR template carries the bun-run-lint checklist; recent commits all
  follow `type: summary`. No code touched.
- commitlint decision: **skipped permanently** — the written convention is the requirement
  (lightweight solo-repo posture, per Implementation Constraints). Nothing pending.

