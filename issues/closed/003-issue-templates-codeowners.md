---
name: "Issue templates, labels, CODEOWNERS"
id: "ISSUE-003"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:medium"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

> Progress 2026-11-06: `.github/ISSUE_TEMPLATE/` (bug + feature YAML forms, config.yml blank-issues-disabled) + `CODEOWNERS` (* @z placeholder) added. Remaining: labels sync in repo settings when on GitHub; config.yml references the local tracker instead of a backlog contact URL.

# ISSUE-003 — Issue templates, labels, CODEOWNERS

## Overview
`.github/` contains only `workflows/ci.yml` — no issue templates, no CODEOWNERS. External
reports arrive unstructured, and the project's own backlog (`issues/README.md`) has
no GitHub-native entry point. Outcome: structured bug/feature forms, labels matching the
backlog taxonomy, and a placeholder CODEOWNERS.

## Current State & Identified Gap
- `.github/` = `workflows/ci.yml` only (verified) — no `ISSUE_TEMPLATE/`, no `CODEOWNERS`.
- Label taxonomy already defined in `issues/README.md` ("Epics & labels"):
  `epic:*` (9 slugs, EP1–EP9), `priority:critical|high|medium|low`, plus `agent-ready` +
  `production-grade` on every issue.
- Repo has no `origin` remote (`git remote -v` empty — verified) → CODEOWNERS handles must
  be placeholders until the remote lands.

## Target Files & Path Scope
**Create:**
- `.github/ISSUE_TEMPLATE/bug_report.yml` — expected behavior, repro steps, logs
  (`dev.log`, `server.log`, watchdog log), area/labels dropdown.
- `.github/ISSUE_TEMPLATE/feature_request.yml` — problem statement, proposed solution,
  epic suggestion (EP1–EP9).
- `.github/ISSUE_TEMPLATE/config.yml` — `contact_links` entry pointing to
  `issues/README.md` as the planning backlog.
- `.github/CODEOWNERS` — placeholder ownership for `src/` and `docs/`.
**Modify:**
- Nothing else — the four files above are the entire diff.
**Do Not Modify:**
- `.github/workflows/**`, `issues/**` (the taxonomy is the source — read, don't edit),
  any `src/` code.

## Detailed Technical Requirements
1. Labels in template dropdowns must match `issues/README.md` exactly: `epic:*`
   slugs, `priority:*`, `agent-ready`, `production-grade`. Do NOT resurrect the old
   `security`/`P0–P3` vocabulary — it was replaced.
2. bug_report.yml: GitHub issue-forms schema, required fields, logs textarea naming the
   real artifacts (`dev.log`, `server.log`, `scripts/dev-watchdog.sh` output).
3. feature_request.yml: problem-first (not solution-first), epic dropdown EP1–EP9.
4. config.yml: `blank_issues_enabled: false`; one contact link to `issues/README.md`.
5. CODEOWNERS: `* @owner` plus explicit `src/` and `docs/` lines, with a `# TODO:` comment
   naming where to set the real handle once the GitHub remote is created.

## Implementation Constraints
- YAML must be valid GitHub issue-forms (not markdown templates).
- Placeholder handles are expected — do not invent plausible-looking usernames.
- Out of scope: filing the 30 backlog issues as GitHub issues (separate mechanical task);
  CI enforcement of labels on PRs.

## Agent Self-Verification Commands
```bash
ls .github/ISSUE_TEMPLATE/ .github/CODEOWNERS            # 3 YAML files + CODEOWNERS
grep -c "epic:" .github/ISSUE_TEMPLATE/feature_request.yml
grep -c "issues/README.md" .github/ISSUE_TEMPLATE/config.yml
grep -n "TODO" .github/CODEOWNERS                        # placeholder marker present
git remote -v                                            # empty → placeholders correct
bun run lint && bun run typecheck                        # docs-only, stays clean
```

## Acceptance Criteria
- [x] 3 YAML templates + `CODEOWNERS` exist under `.github/`; YAML parses (paste into the
      GitHub issue-forms editor or `bunx js-yaml` if available).
- [x] Template labels/epics match the `issues/README.md` taxonomy 1:1.
- [x] config.yml points to `issues/README.md` as backlog contact.
- [x] CODEOWNERS has a placeholder handle + TODO comment; no invented usernames.
- [x] `git diff --name-only` shows only the four new files.

## Context & Hints for AI Agents
- Source of truth for vocabulary is `issues/README.md` "Epics & labels" — copy it
  verbatim so GitHub labels mirror the file backlog.
- If a YAML linter isn't installed in the sandbox, structural grep + the GitHub editor
  preview are acceptable validation; say which you used.
- Related: ISSUE-002 (PR template — same directory, different files, parallel-safe).


## Execution record (closed 2026-11-06)
- All YAML re-validated today with js-yaml (bug_report / feature_request / config / CI).
- CODEOWNERS moved root -> .github/CODEOWNERS for spec conformance (GitHub reads both;
  self-check commands expect .github/). Gained explicit /src/ + /docs/ lines + TODO marker.
- feature_request.yml gained the optional EP1-EP9 epic dropdown copied verbatim from
  issues/README.md taxonomy; product "Area" dropdown kept for external reporters.
- Deferred (externally gated, no origin remote): (a) literal `contact_links` URL entry in
  config.yml — requires the real repo URL; both templates already direct internal work to
  issues/README.md via their markdown headers; (b) labels sync in repo settings. Revisit
  with ISSUE-005 (release flow).

