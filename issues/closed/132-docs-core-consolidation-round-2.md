---
name: "Docs core-consolidation round 2 — few core files, best path each"
id: "ISSUE-132"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:medium"]
depends_on: ["ISSUE-131"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-132 — Docs core-consolidation round 2

## Overview

Owner directive: "continue working on docs and consolidate and use few core
docs only. use best path for each. the current docs are too many files and its
scattered and confusing please merge and use best info in the best core files.
research first. and plan and fix." Research (full inventory + exhaustive live-ref
sweep, ~50 sites) → plan → verification agent pass (delegated approval) →
verdict **MODIFY** with 5 corrections, all adopted: (1) QUALITY_BASELINE §4
companion ref added to the edit set; (2) OBSERVABILITY's own runbooks footer
re-pointed during absorption; (3) the bare `README.md` ref inside ROLLBACK
re-pointed to the root README (invisible to path-pattern sweeps); (4) dead-path
sweep exemptions extended to the new D40/CHANGELOG/issue narrative sites;
(5) TASKS-freeze coverage claim made honest (SLICE-I native shells + store
publication `[B]` items have no open issue — record = frozen file +
`mission/state.json`).

## Current State & Identified Gap

Post-ISSUE-131 the active tree is 17 files (7 docs/ root + 7 runbooks + 3 api)
plus 6 root md — still scattered per the owner. Redundancy: security truth
split across two files (root policy + docs threat model); observability
separate from the quality baseline; 7-file runbooks folder; CONTRIBUTING
duplicating README's setup; TASKS.md verification digests duplicating tracker.

## Target Files & Path Scope

- **Create:** root `SECURITY.md` (policy + threat model merged, §1–§8
  preserved), `docs/RUNBOOKS.md` (7 → 1).
- **Modify:** `README.md` (folds CONTRIBUTING — workflow + PR rules +
  `## Releases & version bump` anchor), `AGENTS.md` (5 spots), `docs/README.md`
  (map rewrite), `docs/CONSTITUTION.md` (3 law path lines), `docs/DECISIONS.md`
  (D40 + index + D30 body path), `CHANGELOG.md` (link + entry),
  `docs/QUALITY_BASELINE.md` (header, §4 companion, §5/§6 paths, append §7),
  `docs/archive/README.md` (frozen list), `issues/README.md` (row, next-free,
  ISSUE-020 row text), 7 open issues (path re-points),
  `src/components/app/help/help-faq.ts` (2 FAQ strings AR+EN),
  4 src/config comments (csp/auth/proxy/next.config), 2 script headers
  (backup/restore).
- **Move (git mv, never delete):** TASKS.md, OBSERVABILITY.md,
  SECURITY_THREAT_MODEL.md, CONTRIBUTING.md, runbooks/ (7) → `docs/archive/`.
- **Do Not Modify:** `docs/archive/**` (except its live index README),
  `issues/closed/**`, `mission/state.json`, `docs/api/**`, `CLAUDE.md`.

## Detailed Technical Requirements

1. SECURITY.md: disclosure policy verbatim first, threat model as H3 §1–§8
   (internal H3s → H4); code-comment citations (§4/§8) stay valid via
   path-only comment updates.
2. QUALITY_BASELINE §7: observability absorbed with §1→§7.1, §2→§7.2; §6 gate
   items 5/6 re-pointed and kept truthful; header notes the sixth absorption.
3. RUNBOOKS.md: TOC + ground rules + 6 sections with exact-name H2 anchors;
   `../DECISIONS.md` links fixed to `./DECISIONS.md` (file moved up one level);
   cross-playbook links → in-file anchors.
4. TASKS.md frozen byte-identical (open-issue line citations stay valid).
5. D40 records the D39 "TASKS.md kept" supersession + honest coverage note.

## Implementation Constraints

- Amendment protocol (CONSTITUTION §6): this issue → ADR D40 → verify green →
  CHANGELOG entry.
- No `bun run build` (D18b). Pre-commit hook runs full `bun run verify`.
- Frozen-history sets untouched by law (archive, closed issues, state.json).

## Agent Self-Verification Commands

```bash
bun run tracker:verify                 # 132 rows, next-free ISSUE-133
bun run lint && bun run typecheck      # 0 errors / baseline warnings
bun run test                           # 512 passed / 2 todo
bun run i18n:check                     # 1743 = 1743
rg -n "docs/runbooks|SECURITY_THREAT_MODEL|docs/OBSERVABILITY|docs/TASKS|CONTRIBUTING" \
  --glob '!docs/archive/**' --glob '!issues/closed/**' --glob '!mission/state.json' \
  --glob '!audit/**' .                 # remaining hits = justified narrative only
```

## Acceptance Criteria

- [x] Live md files 22 → 12 (root 6→5, docs tree 15→6, tracker 1)
- [x] Zero unjustified live references to removed paths (sweep clean; exempt:
      frozen sets + provenance/narrative lines in D39/D40 bodies, CHANGELOG
      history entries, constitution absorption lines, this issue file)
- [x] `## Releases & version bump` anchor live in README (CHANGELOG:6 link)
- [x] tracker:verify PASS; verify suite green; no build run
- [x] 11 superseded originals archived whole (git mv renames)

## Verification (executed 2026-11-21)

- Dead-path sweep (live scope; exempt sets untouched: `issues/closed/**`,
  `docs/archive/**`, `mission/state.json`): 12 remaining hits, all justified
  provenance/narrative (AGENTS/README fold notes, RUNBOOKS + QUALITY_BASELINE
  + SECURITY absorption headers, CHANGELOG Unreleased entries for 131/132,
  DECISIONS D39/D40 bodies).
- `bun run tracker:verify` → **INDEX VERIFICATION: PASS** (files: 149, unique
  IDs: 132, index rows: 132, next-free: ISSUE-133).
- `bun run lint` → **0 errors** / 20 warnings (pre-existing baseline).
- `bun run typecheck` → exit 0.
- `bun run test` → **Test Files 53 passed | 1 skipped (54); Tests 512 passed |
  2 todo (514)** — matches QUALITY_BASELINE §1 as written.
- `bun run i18n:check` → **OK — 1743 AR keys, 1743 EN keys, parity clean**
  (help-faq AR+EN FAQ re-point safe, as designed).
- Work commit `620108b` passed the full pre-commit `bun run verify` gate.
  No build run (D18b OOM law).

## Context & Hints for AI Agents

Live doc set after this pass: README · AGENTS · CLAUDE · CHANGELOG · SECURITY
(root) + docs/README · CONSTITUTION · DECISIONS · QUALITY_BASELINE · RUNBOOKS
+ api/ + issues/README. TASKS.md line citations in open issues 027/028 remain
valid because the freeze is byte-identical.
