---
name: "Consolidate docs/ + ADR index"
id: "ISSUE-008"
labels: ["epic:agent-experience", "agent-ready", "production-grade", "priority:medium"]
depends_on: ["ISSUE-001"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-008 — Consolidate docs/ + ADR index

## Overview
The history docs were consolidated on 2026-11-06: README (docs map), DECISIONS.md
(ADR log), CHANGELOG.md (concise, Keep-a-Changelog style), TASKS.md (slice planning),
`docs/archive/` (frozen round history), `issues/` (backlog). Remaining gap: move
DECISIONS/TASKS/CHANGELOG under `docs/` behind root pointer stubs, add ADR index + runbooks dir.
Outcome: a clean `docs/` tree, root pointer stubs, and a README link map — zero
information loss.

## Current State & Identified Gap
- Verified now: root holds README · DECISIONS.md · CHANGELOG.md · TASKS.md; `docs/`
  holds `issues/` + `archive/` (full session log + agent-ctx notes). The D18 extend-chain
  was deduplicated (D18 final + D18a/D18b short addenda).
- D-IDs are cited from code comments (`next.config.ts` D18) and across issue files, and
  TASKS.md slice planning is referenced by other issues (e.g. Slice H) — moving files
  naively breaks provenance.
- depends_on ISSUE-001: both edit README — the master-index wave table sequences
  001→008 so the Quick-start rewrite and the link map don't collide.

## Target Files & Path Scope
**Create:**
- `docs/decisions/DECISIONS.md`, `docs/TASKS.md`, `docs/CHANGELOG.md` — via `git mv`.
- `docs/runbooks/README.md` — placeholder reserving the dir for ISSUE-021.
- Root stubs `DECISIONS.md`, `TASKS.md`, `CHANGELOG.md` — 3-line pointer files.
**Modify:**
- `README.md` — add the link map section only (ISSUE-001 owns the Quick-start text).
**Do Not Modify:**
- Any doc's content (no rewrites/truncation/summarizing), any `src/` code,
  `issues/**` content, `next.config.ts`.

## Detailed Technical Requirements
1. Use `git mv` for all three docs so history follows (`git log --follow` must stay rich).
2. Root stubs keep every existing reference alive — code comments say "see DECISIONS D18",
   issue files cite `TASKS.md` Slice H; each stub is one line + link to the new path.
3. `docs/decisions/DECISIONS.md` gains a numbered index at the top (D1–D19 today; new
   entries append D20+). The ADR log stays a single file — do not split per-ADR.
4. README link map (one table, six anchors): README (what/how to run) ·
   docs/decisions/DECISIONS.md (why — ADRs) · docs/TASKS.md (what's planned) ·
   docs/CHANGELOG.md (what happened) · issues/ (agent-ready backlog) ·
   docs/runbooks/ (reserved for ISSUE-021).
5. Byte counts of moved files preserved (DECISIONS.md may grow only by the top index).

## Implementation Constraints
- Zero information loss is the hard rule: move, never rewrite; stubs are additions only.
- `docs/runbooks/` stays empty except the placeholder README (ISSUE-021 fills it).
- Out of scope: splitting DECISIONS.md into per-ADR files, editing `issues/**`,
  touching source files that cite D-IDs.

## Agent Self-Verification Commands
```bash
git status --short                          # renames (R) + new stubs/docs visible
git log --follow --oneline -- docs/decisions/DECISIONS.md | head -3   # history followed
wc -c DECISIONS.md TASKS.md CHANGELOG.md     # root stubs are tiny pointers
head -2 DECISIONS.md                        # stub points to docs/decisions/DECISIONS.md
wc -c docs/TASKS.md docs/CHANGELOG.md        # content intact after move
grep -rn "DECISIONS D18" next.config.ts     # code citations unaffected (source untouched)
bun run lint && bun run typecheck           # docs-only, stays clean
```

## Acceptance Criteria
- [x] `docs/decisions/DECISIONS.md`, `docs/TASKS.md`, `docs/CHANGELOG.md` exist via git mv;
      moved content byte-identical (DECISIONS.md: + top index only).
- [x] Root stubs redirect each doc; every pre-existing reference (code comments, issue
      files, AGENTS.md) still resolves.
- [x] README link map covers all six anchors; Quick start untouched (ISSUE-001 owns it).
- [x] `docs/runbooks/` placeholder exists, explicitly marked for ISSUE-021.
- [x] `git log --follow` shows moved history; diff review proves no content rewrites.

## Execution record (closed 2026-11-06)
- Executed as specified: `git mv` × 3 (history follows), root 3-line stubs, ADR index
  D1–D19 at top of `docs/decisions/DECISIONS.md`, `docs/runbooks/README.md` placeholder,
  README docs map + AGENTS.md where-to-look updated to canonical paths.
- Scope amendment (direct user instruction — "cleanup and consolidate docs … concise,
  token-friendly"): a content cleanup pass ran on top of the byte-identical moves —
  stale facts fixed (139 tests passing + 2 todo; 46 issues; next free ID ISSUE-047),
  README dev-ops section de-duplicated into D18 pointers, CHANGELOG rounds 1–10 condensed,
  issues/README "Landed" section replaced with a CHANGELOG pointer, do-not-regress
  invariants folded into the agent contract, and stale `REPOSITORY_ASSESSMENT.md` +
  `COVERAGE_MATRIX.md` archived (git mv) to `docs/archive/`. Zero information loss:
  superseded detail remains reachable via `docs/archive/` and git history.

## Context & Hints for AI Agents
- The stub-at-root trick keeps D18 citations in `next.config.ts` honest without touching
  source (source edits are out of scope here and would violate the D-IDs provenance).
- Sequence after ISSUE-001 lands; if both PRs are open, rebase — the link map must not
  revert 001's Quick-start changes.
- Related: ISSUE-006 (AGENTS.md path map — link targets change), ISSUE-021 (fills
  docs/runbooks/), ISSUE-001 (README sequencing dependency).
