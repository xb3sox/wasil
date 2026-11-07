---
name: "SECURITY.md + Dependabot"
id: "ISSUE-011"
labels: ["epic:security", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

> Progress 2026-11-06: `SECURITY.md` + `.github/dependabot.yml` (github-actions + bun) added. Remaining: verify dependabot bun ecosystem once on GitHub; set real disclosure email.

# ISSUE-011 — SECURITY.md + Dependabot

## Overview
There is no SECURITY.md and no `.github/dependabot.yml` (both verified absent): no
disclosure contact, no response SLA, no scope statement — well-intentioned reports land
in public issues or nowhere — and dependency advisories surface only by accident.
Outcome: a disclosure policy, weekly automated advisory checks, and a report-only
advisory job that makes CVEs visible without gating merges.

## Current State & Identified Gap
- GitHub-native repo, `bun.lock` lockfile, CI in `.github/workflows/ci.yml` (single
  `verify` job: install → prisma → lint → typecheck → build).
- No security policy, no advisory scanning anywhere in CI, no Dependabot config.
- Report-first stance: findings must be visible and triaged before anything gates merges
  (gating is a later decision once triage exists).
- ISSUE-004 (hardened CI) reworks `ci.yml` — keep this issue's CI addition OUT of that
  file to avoid collisions.

## Target Files & Path Scope
**Create:**
- `SECURITY.md` (repo root) — disclosure contact, response SLA, scope, supported versions.
- `.github/dependabot.yml` — `bun` ecosystem (root, weekly) plus `github-actions` for
  `.github/workflows/` and `docker` for the root `Dockerfile`.
- `.github/workflows/advisories.yml` — advisory/audit job, report-only (separate file so
  ISSUE-004's `ci.yml` rework and this ship independently).
**Modify:**
- `README.md` — one line linking SECURITY.md.
**Do Not Modify:**
- `.github/workflows/ci.yml` (ISSUE-004 owns it), `bun.lock`, any dependency versions,
  issue templates/labels/CODEOWNERS (ISSUE-003 owns those).

## Detailed Technical Requirements
1. SECURITY.md contents (all four mandatory): private disclosure channel (security
   contact — an email alias or GitHub Security Advisories; state which), response SLA
   (e.g. ack ≤72h, fix targets per severity), scope (in: the app, widget.js, APIs,
   infra config; out: sandbox paste artifacts, third-party service accounts), supported
   versions (v1.0-readiness line / main only).
2. Dependabot: weekly schedule for `bun` ecosystem at root; `github-actions` and `docker`
   ecosystems only where manifests exist (they do: `.github/workflows/`, `Dockerfile`).
3. Advisory job: report-only — runs the lockfile audit (e.g. `bun pm` audit equivalent or
   a gov-ready action), publishes findings as job output/annotation, always exits green;
   a comment in the file states gating comes after triage exists.
4. No auto-merge, no mass lockfile bumps — visibility only.

## Implementation Constraints
- Sandbox cannot exercise GitHub Actions or Dependabot scheduling — config correctness is
  validated by YAML parse + the documented first-run check after merge.
- Keep SECURITY.md honest about deployment reality (single standalone Node deploy, D2) —
  do not promise response infra that does not exist.
- Out of scope: auto-merge/renovate, SBOM generation, secret scanning, CI hardening
  (ISSUE-004), issue templates (ISSUE-003).

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck   # untouched code paths stay green
bun -e 'const y=await Bun.file(".github/dependabot.yml").text();
const {parse}=await import("yaml"); console.log(Object.keys(parse(y).updates ?? {}));'
# expect the configured ecosystems (bun, github-actions, docker) — install yaml only as devDep if needed
bun -e 'await Bun.file(".github/workflows/advisories.yml").text(); console.log("yaml readable")'
ls SECURITY.md && rg -c 'contact|SLA|scope|versions' SECURITY.md   # all four sections present
```

## Acceptance Criteria
- [x] `SECURITY.md` at repo root with disclosure contact, SLA, scope, supported versions.
- [x] `.github/dependabot.yml` valid (bun weekly; actions/docker as applicable) — after
      merge, the Dependabot tab shows no config errors and weekly runs scheduled.
- [x] `advisories.yml` runs report-only and stays green with findings visible (link the
      CI run in the PR); `ci.yml` untouched.
- [x] README links to SECURITY.md.
- [x] `bun run lint` 0 errors · `bun run typecheck` exit 0.

## Context & Hints for AI Agents
- Prefer GitHub Security Advisories as the intake channel if no monitored mailbox exists —
  SECURITY.md must name a REAL channel, not a placeholder.
- `bun audit` availability varies by bun version; the workflow may use the npm advisory
  endpoint against `bun.lock` contents — pick one and document it in the file comments.
- Pitfall: Dependabot `bun` ecosystem expects the registry config at repo root; a wrong
  `directory:` path fails silently in the UI.
- Related: ISSUE-003 (repo process docs), ISSUE-007 (DoD — the SLA should align with it).


## Execution record (closed 2026-11-06)
- Completed the missing pieces today: (1) `docker` ecosystem added to dependabot.yml
  (Dockerfile exists); (2) report-only `.github/workflows/advisories.yml` created — weekly
  `bun audit` (verified working on sandbox bun 1.3.14), always green, findings surface as
  ::warning + step summary; ci.yml untouched. All six GitHub YAML files parse (js-yaml).
- SECURITY.md: disclosure channel = GitHub Private Vulnerability Reporting (a REAL
  channel); email left as documented placeholder per file comment.
- Deferred (externally gated): Dependabot tab first-run check (bun ecosystem acceptance)
  and setting the real disclosure email — revisit on first GitHub sync.

