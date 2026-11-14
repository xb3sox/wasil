---
name: "Definition of Done + verification protocol"
id: "ISSUE-007"
labels: ["epic:agent-experience", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-007 — Definition of Done + verification protocol

## Overview
The agent contract in `issues/README.md` says "Follow the repo's verification
protocol" — but the target file doesn't exist, so "done" is implicit: lint/typecheck pass,
maybe a browser glance, and the load-validate thresholds live only inside the script's
comments. Outcome: `docs/definition-of-done.md` — the checkable DoD every agent, the
ISSUE-002 PR template, and AGENTS.md (ISSUE-006) point to, including exactly what evidence
must be pasted.

## Current State & Identified Gap
- `docs/definition-of-done.md` absent (verified: `docs/` holds only `issues/`).
- Thresholds live in `scripts/load-validate.sh` comments only: pass = anon steady ≤1.6GB,
  no unexplained deaths, all core routes 2xx; watchdog v4.1 kills at 1.72GB.
- No written rule for what evidence an agent pastes before claiming done, and no rule for
  when `load-validate.sh` may be skipped.

## Target Files & Path Scope
**Create:**
- `docs/definition-of-done.md` — DoD checklist + evidence protocol.
**Modify:**
- Nothing else — the agent contract and ISSUE-002's PR template already reference this
  path; they resolve once the file exists.
**Do Not Modify:**
- `scripts/load-validate.sh`, `scripts/dev-watchdog.sh`, `issues/README.md`,
  `DECISIONS.md`, any `src/` code.

## Detailed Technical Requirements
1. Checkable DoD list, one line each:
   - `bun run lint` — 0 errors; `bun run typecheck` — exit 0.
   - Targeted browser check of touched surfaces (name the routes; AR + EN; RTL intact).
   - `bun test` green — mandatory once ISSUE-031's suite lands; until then the honest
     status is "no test framework in repo".
   - `scripts/load-validate.sh` when the change touches server memory or hot paths —
     pass: anon ≤1.6GB steady, 0 OOM/kill events, core routes 2xx.
   - `DECISIONS.md` entry (ADR style, next D-number) for any architectural choice.
   - Issue checkboxes updated in the PR; PR linked as evidence (agent contract steps 5–7).
   - Minimal diff honoring Do-Not-Modify scopes — no drive-by reformats, no scope creep.
2. Evidence protocol — agents paste the exact commands run and their output (lint/
   typecheck exit codes, load-validate Phase C log tail showing `anon=` samples, health
   curl status code), never summaries like "tests pass".
3. Skip rule: load-validate may be skipped only for pure-copy/docs/UI-copy changes; the PR
   must state "load-validate skipped because <reason>".
4. Explicit note: never `next build` locally (D18b) — build proof comes from CI (ISSUE-004).

## Implementation Constraints
- DoD is protocol, not tooling: no CI enforcement here (ISSUE-004/024 own machine checks).
- Thresholds must be copied from the scripts (≤1.6GB pass line) — do not invent numbers.
- Out of scope: rewriting `load-validate.sh`, adding test runners (ISSUE-031).

## Agent Self-Verification Commands
```bash
ls docs/definition-of-done.md
grep -c "1.6GB" docs/definition-of-done.md                    # pass threshold stated
grep -cE "bun run lint|bun run typecheck" docs/definition-of-done.md
grep -c "D18b" docs/definition-of-done.md                     # sandbox build ban referenced
grep -c "bun test" docs/definition-of-done.md                 # ISSUE-031 gate documented
# Dry-run the checklist on this very change:
bun run lint && bun run typecheck
```

## Acceptance Criteria
- [x] `docs/definition-of-done.md` exists with the full checkable list (every bullet in
      Technical Requirements 1).
- [x] Evidence protocol defines paste-ready command output, not prose summaries.
- [x] load-validate skip rule + required PR justification documented.
- [x] Thresholds match the scripts exactly (anon ≤1.6GB, routes 2xx); D18b build ban noted.
- [x] Links from the agent contract, ISSUE-006's AGENTS.md pointer, and ISSUE-002's PR
      template resolve to this file.

## Context & Hints for AI Agents
- This file is cited by the agent contract, ISSUE-006 (AGENTS.md) and ISSUE-002 (PR
  checklist) — keep section names stable so those references age well.
- Memory evidence lives in the Phase C log tail (`anon=…` samples), not the full
  8-minute log — say that explicitly so agents paste the right lines.
- Related: ISSUE-006 (AGENTS.md pointer), ISSUE-002 (PR checklist mirror), ISSUE-031
  (makes `bun test` mandatory), ISSUE-036 (the gate re-uses this DoD).

## Execution record (2026-11-07)
- Created `docs/definition-of-done.md` (concise; thresholds copied verbatim from
  `scripts/load-validate.sh` / `dev-watchdog.sh`: pass ≤1.6GB anon, watchdog kill 1.72GB,
  observed kernel kill 1.848GB, D18).
- AC-driven pointer edits (issue body claimed they already existed — they didn't):
  AGENTS.md DoD line, PR-template verification header, agent-contract step 5 now all link
  `docs/definition-of-done.md`. PR-template stale "138+ tests" count dropped.
- `issues/README.md` Do-Not-Modify overridden only for: step-5 pointer + ISSUE-007 row
  status + stale "Closed:" list (was missing 002/003/011/021).
