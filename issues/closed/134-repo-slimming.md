---
name: "Repo slimming — audit evidence policy"
id: "ISSUE-134"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:medium"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-134 — Repo slimming: audit evidence policy

## Overview

QA screenshot waves had doubled repo weight (28MB of process captures tracked in
git). Outcome: bulk captures untracked and gitignored; curated evidence stays
tracked; no app code touched.

## Execution record (closed at commit 409ff40, before this file existed)

- `git rm --cached` 156 loose `audit/*.png` + `audit/inspiration/` (160 index
  deletions, ~28MB) — files kept on the QA machine, `/audit/*.png` +
  `/audit/inspiration/` gitignored with an explanatory policy comment.
- Curated evidence stays tracked: `audit/final-qa/`, `audit/issue-128/`,
  `audit/mission-110/` (39 files).
- D28's screenshot-commit exemption superseded: bulk captures are simply not
  tracked anymore.
- Tracked-size result: 40MB → 10.9MB (-73%); local `git gc --prune=now`
  72MB → 47MB; zero disk file loss.
- CHANGELOG `[Unreleased]` entry shipped with the commit. This tracker file is
  the retroactive record (verifier law: next-free = max-used + 1).

## Status

CLOSED — verified (SHA-level remote parity after force-push of full history).
