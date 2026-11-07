---
name: "<short bug title>"
id: "ISSUE-NNN"            # next free ID — see issues/README.md master index
labels: ["epic:<slug>", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-NNN — <title>

## Overview
One paragraph: symptom, user/system impact, outcome when fixed.

## Current State & Identified Gap
Facts with `file:line` evidence. No speculation.

## Target Files & Path Scope
- Create: —
- Modify: —
- Do Not Modify: —

## Detailed Technical Requirements
Numbered, testable requirements.

## Agent Self-Verification Commands
- `bun run test` · `bun run lint` · `bun run typecheck`
- (feature-specific checks, e.g. targeted curl/browser step)

## Acceptance Criteria
- [ ] …

## Context & Hints for AI Agents
Gotchas, related ADRs (`DECISIONS.md` D-IDs), prior attempts, parallel-work conflicts.
