---
name: "Documentation audit & streamline — essential core files only"
id: "ISSUE-114"
labels: ["epic:housekeeping", "agent-ready", "production-grade", "priority:medium"]
depends_on: []
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-114 — Audit and streamline all documentation

> **Status: CLOSED** — user directive: "Audit and streamline all documentation,
> keeping only essential core files. Ensure clarity, conciseness, and compliance
> with best practices. Coordinate with agents to resolve all issues… maintain a
> clean, well-structured repo." Two parallel read-only auditors (content
> classification + cross-reference map) preceded any change; every move was
> verified against the reference map (tracker, mission, CI, code comments).

## Problem

Post-ISSUE-113 the repo carried ~200 markdown files + 34MB of QA screenshots:
byte-identical duplicates at `issues/` root, closed-issue one-off reports still
in the live `docs/` surface, ISSUE-104 research specs parked at repo root,
stale agent working notes, and 99 top-level `audit/*.png` with zero
references.

## Changes

- [x] **Deleted byte-identical duplicates**: `issues/COVERAGE_MATRIX.md`,
      `issues/REPOSITORY_ASSESSMENT.md` (identical md5 to the frozen
      `docs/archive/` copies; ISSUE-036 ref repointed to the archive copy).
- [x] **Archived closed-issue one-off reports** (docs/ → docs/archive/):
      `multi-instance-audit.md` (017), `shadcn-mission-report.md` (084),
      `help-content-map.md` (maps a corpus ISSUE-107 deleted),
      `i18n-server-messages.md` (commit-pinned snapshot).
- [x] **Archived ISSUE-104 specs** (root → docs/archive/): `UX-RESEARCH.md`,
      `DESIGN-DECISIONS.md`; the living honesty law extracted first into the
      new compact **`docs/marketing-honesty.md`** (binding table + standing
      rules).
- [x] **Archived agent working notes**: `agent-ctx/*.md` →
      `docs/archive/agent-ctx-2026-11/` (established pattern, state.json:1890);
      empty dir removed.
- [x] **Deleted 99 unreferenced `audit/*.png`** (~10MB freed, 34MB → 24MB;
      keep-set derived from every glob/brace/exact reference in
      mission/state.json, issues/, docs/ — mission-\*, issue-108/109-\*,
      landing-v2-\*, v2-\*, wave-f-\*, 8 named wave-r-\*/b4b/landing-current;
      all 3 evidence subdirs kept. An initial regex flaw wrongly caught 8
      named files — caught in review and restored; final count cross-checked
      against the independent auditor's 99.)
- [x] **Repointed 10 code comments** (hero, site-header, proof-band, showcase,
      features, how-it-works, globals.css) to `docs/marketing-honesty.md` or
      the archive copies.
- [x] **Refreshed maps**: README docs map (+ honesty-law row, ADR index
      D1–D35), `docs/TASKS.md` verification block (i18n 1662, next-free 115),
      issues/README next-free line + ISSUE-114 row, CHANGELOG entry.

## Verification

- [x] `bun run tracker:verify` → PASS (114 index rows, next-free ISSUE-115)
- [x] `bun run mission:reconcile` → no drift (docs-only bookkeeping paths)
- [x] `bun run verify` → lint 0 errors · tsc clean · 392 passed / 2 todo
- [x] `bun run i18n:check` → 1662 AR = 1662 EN (untouched)
- [x] Browser smoke: landing AR/EN renders, zero console errors, dev.log clean
      (evidence: `audit/issue-114-smoke-ar.png`, `-en-375.png`, `-en-dark.png`,
      `-widget.png` — 12 sections, zero overflow 375/1440, FAQ accordion +
      Solutions tabs + demo widget launcher → grounded AI reply verified)

## Do Not Modify

`issues/{open,in-progress,closed}/NNN-*.md` semantics, `mission/state.json`
gate data, `docs/archive/` existing contents (only additions), code behavior.
