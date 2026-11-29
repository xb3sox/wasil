---
name: "Production readiness gate (final validation)"
id: "ISSUE-036"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:critical"]
depends_on: ["ISSUE-004", "ISSUE-009", "ISSUE-011", "ISSUE-012", "ISSUE-013", "ISSUE-014", "ISSUE-016", "ISSUE-021", "ISSUE-025", "ISSUE-031", "ISSUE-032", "ISSUE-033", "ISSUE-034"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-036 — Production readiness gate (final validation)

## Overview
The final gate of this backlog. It validates nothing new — it **aggregates and
re-runs** the verification evidence of every upstream issue and renders one
go/no-go checklist with linked proof. It is deliberately explicit: **completing
this backlog does NOT equal production-ready** — external blockers (PSP, ZATCA,
WhatsApp, legal sign-offs) may legitimately keep the gate red, and that outcome
must be visible, not hidden. Runs last (wave 5).

## Current State & Identified Gap
- 2026-11-17: gate artifact created (`docs/READINESS_CHECKLIST.md`, now `docs/QUALITY_BASELINE.md` §6 — ISSUE-131) — verdict
  **NO-GO** (BLK-1 platform deploy hop critical; PSP/ZATCA/PDPL/WhatsApp live,
  Postgres staging, object storage blocked externally; CI observation +
  container-level verification unknowable in sandbox). Every
  sandbox-resolvable item is green with linked evidence.
- No readiness checklist or gate exists; readiness claims live scattered across
  docs/archive/TASKS.md (frozen v1 record) + root CHANGELOG prose. DECISIONS.md (D1-D19) holds the ADR log that the
  gate cross-checks. Verified verification stack available to the gate:
  `bun run lint`, `bun run typecheck`, `bun run test` (landed),
  `scripts/load-validate.sh`, curl E2E rounds, health probe — plus CI build
  (ISSUE-004; local builds banned in sandbox per D18b).

## Target Files & Path Scope
**Create:**
- `docs/QUALITY_BASELINE.md` §6 — the living gate surface (consolidated from this issue's checklist by ISSUE-131; maintained going forward)
  (checkbox table with evidence links, maintained going forward).
**Modify:**
- `README.md` — link the checklist from the deployment section.
- `issues/` checkboxes in this file as items complete.
**Do Not Modify:**
- Any production source, scripts (`dev-watchdog.sh`, `load-validate.sh`), CI
  workflows (fixes belong in their own issues), other issues' scope.

## Detailed Technical Requirements
The gate surface (`docs/QUALITY_BASELINE.md` §6) must contain, each with evidence
links (PR URLs, command output, CI run links):
1. **CI green incl. build** — ISSUE-004's workflow passing on main (build runs
   in CI only, never locally — D18b).
2. **Test suite green** — `bun test` (ISSUE-031 suite) in CI and locally.
3. **Load-validate green** — `scripts/load-validate.sh`: anonymous RSS ≤1.6GB,
   0 OOM, A_fail=0 (per the memory law D18/D18b).
4. **Security checklist** — ISSUE-012 webhook audit table complete; ISSUE-013
   decisions recorded; CSP `strict-dynamic` active in a prod-sim run (ISSUE-009/
   025); secrets/`.env.example` audit clean (ISSUE-011); guard/CSRF posture
   intact (do-not-regress list).
5. **Backups drill evidence** — ISSUE-016 restore drill output.
6. **Runbooks exist** — ISSUE-021's six playbooks in `docs/RUNBOOKS.md`
   (single file, merged ISSUE-132).
7. **API contract published** — ISSUE-033 `docs/api/` linked from README.
8. **External-blocker status table** — ISSUE-027-030 each marked `blocked` or
   `ready` with the exact missing prerequisite (credentials/approval/legal).
9. **DECISIONS entries** — every architectural change in this backlog has an
   ADR (D-series) in `DECISIONS.md`.
10. **Type/lint strictness** — ISSUE-032 stages landed; container hardening
    evidence (ISSUE-034) from CI or documented local docker run.

## Implementation Constraints
- Docs/process issue: no code changes; if re-running the stack exposes a
  regression, file and fix via the owning issue first, then re-gate.
- Never mark an item green without linked evidence — an unchecked box is a
  valid, honest gate outcome.
- Out of scope: unblocking external prerequisites, new features, re-running
  other issues' implementations.
- Sandbox rules: no `next build` locally (D18b) — build evidence comes from CI.

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck && bun test
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/health   # 200
bash scripts/load-validate.sh   # per its own output contract (memory/A_fail)
ls docs/QUALITY_BASELINE.md docs/api/ && git grep -c "\[ \]" docs/QUALITY_BASELINE.md
grep -n "D1[0-9]\|D[1-9]" DECISIONS.md | tail -5   # ADR log current
```

## Acceptance Criteria
- [x] Gate surface exists with all 10 sections and evidence (`docs/QUALITY_BASELINE.md` §6 — consolidated from READINESS_CHECKLIST by ISSUE-131)
      links or explicit red status per item. (2026-11-17: all 10 sections;
      verdict NO-GO with named blockers — honest red outcome.)
- [ ] CI run (ISSUE-004) green incl. build on the gating commit.
      *2026-11-29 diagnosis (token-authenticated API): workflows trigger on
      every push, but EVERY CI job dies at runner start — "recent account
      payments have failed or your spending limit needs to be increased."
      34/34 CI runs failed, zero steps executed; the 15 green runs are
      Dependabot's GitHub-hosted jobs (free tier), proving it is account
      billing, not the workflow. CI has NEVER been green on this repo. Owner
      action: GitHub Settings → Billing & plans → fix payment / raise limit
      → re-run latest CI on main; merge draft PR #15 first to cut spend.*
- [x] `bun test` + load-validate green with output pasted.
      *verify exit 0 (371 passed / 2 todo) pasted in checklist §2 + EV-15-2;
      load-validate last green 1.35–1.57GB (D18a, EV-17-1) + perf:budget
      159.0/190 + 1083.7/1150 (EV-17-2/EV-21-1).*
- [x] External-blocker table filled for 027-030 (blocked/ready + reason).
      *Checklist §8 — all blocked, exact prerequisites named, plus 014/015/094.*
- [x] README links the checklist; this issue's status = gate verdict (go or
      no-go with named blockers) — stated honestly, not aspirationally.
      *README §Production deployment links it; verdict: **NO-GO** — BLK-1
      critical + six external prerequisites + GATE-07 live-DSN drill.*

## Context & Hints for AI Agents
- This issue's PR is the gate report itself: paste every verification output
  into the PR description, linked per checklist row.
- A no-go verdict with precise blockers is a SUCCESSFUL completion of this
  issue; a false go is a failure. Checklist is the single source future gates
  re-run — keep it regenerable from this issue's text.
- Related: everything. Directly aggregates 004, 009, 011, 012, 013, 014, 016,
  021, 025, 031, 032, 033, 034; read `docs/archive/REPOSITORY_ASSESSMENT.md` do-not-regress
  list before judging item 4.

## Execution record (2026-11-28 re-gate @ 9b4afd6)

- **Verify stack re-run:** lint 0 errors · typecheck exit 0 · suite 693
  passed / 2 todo (63 files) · `/api/health` 200 · mission reconcile 0
  warnings (12 commit pins in lineage).
- **State reconciled:** MS-25 → implemented (EV-25-1 pins bead278: sqlite leg
  verified, pg legs executed-in-CI) · BLK-5 → resolved (ISSUE-015/D42 closed;
  s3 provisioning = deploy-time config) · BLK-7 re-scoped (path shipped D41,
  staging proof pending) · BLK-4 re-scoped: GitHub Actions allowance
  exhausted — CI exists but cannot run · MS-31 remainingWork corrected
  (GATE-05 already pass; GATE-06/11 fail + GATE-07/09 unverified are the real
  gate states).
- **§8 external-blocker table updated:** 027/014/015 now closed with their
  live legs honest red; 028 prereqs (014, 027) clear — legal review remains.
- **Verdict unchanged: NO-GO** (BLK-1 critical + live PSP/WhatsApp/ZATCA/PDPL
  legs + GATE-07 live-DSN drill + CI allowance + container verification).
  Sandbox-resolvable items all green — recorded in QUALITY_BASELINE.md §6
  re-run block.
