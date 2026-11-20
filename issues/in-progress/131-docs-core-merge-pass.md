---
name: "Docs core-merge pass — one law doc, one quality baseline, single changelog"
id: "ISSUE-131"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:medium"]
depends_on: ["ISSUE-129", "ISSUE-130"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-131 — Docs core-merge pass

## Overview
Owner directive: "plan what to merge and keep core only docs in the best path.
avoid redundancy and too much files." Plan independently verified by a
verification agent pre-execution — verdict **MODIFY** with 8 corrections, all
adopted: (1) ci.yml `branches: ain]` was a display phantom (byte-proven
`[main]` — fix dropped); (2) 4 runbook refs + TASKS.md:4 pointers added to
scope; (3)–(4) ref inventory expanded to the complete live-ref set (~35 sites:
src comments, ci.yml, perf-budgets.json, .githooks, archive README, DECISIONS
D26 body, issues/README one-liners 144/149/157, open-107:108); (5) ISSUE-036
repointed as a living gate (command block + acceptance criterion), 127/128
addenda designed appendable; (6) post-freeze digest convention defined; (7)
absorption fidelity rules (dedupe DoD sandbox laws vs constitution §1, absorb
EMBEDDING whole, reword honesty self-reference); (8) slices A–J correction.

## Steps
1. **Consolidate law**: CONSTITUTION.md absorbs MARKETING_HONESTY.md (article
   A11) + DEFINITION_OF_DONE.md (§7, sandbox-laws bullet deduped against §1)
   — amendment per §6: this issue → ADR D39 → verify → CHANGELOG.
2. **Consolidate security**: SECURITY_THREAT_MODEL.md gains §8 (EMBEDDING.md
   whole: snippet versioning, SRI trade-off, frame-ancestors opt-in,
   postMessage stance, D14 session-recovery UX).
3. **Merge observability**: docs/OBSERVABILITY.md = UPTIME.md (§1 probes
   contract) + SENTRY.md (§2 wiring/alerts); folder removed.
4. **Create docs/QUALITY_BASELINE.md** — living baseline consolidating the 5
   point-in-time audit docs (tests · perf budgets · a11y + re-run contract ·
   endpoint triage · traceability · readiness gate), fresh numbers, appendable
   addenda sections (targets for ISSUE-127/128).
5. **Single changelog**: docs/CHANGELOG.md (192KB verify-digest log) freezes
   into docs/archive/CHANGELOG.md; root CHANGELOG.md is THE changelog;
   per-issue digests land in closed issue files (convention documented in
   tracker + root changelog header).
6. **Flatten**: decisions/DECISIONS.md → docs/DECISIONS.md (single-file
   folder); ADR D39 recorded.
7. **Move, never delete**: all 10 superseded originals land whole in
   docs/archive/ (archive law); archive README indexes them.
8. **Re-point every live reference** (~35 sites; frozen history untouched:
   issues/closed/**, dated archive entries, mission/state.json records).

## Done when
- [x] docs/ root 13 → 7 files; active tree 26 → 17; −2 folders; −192KB active
- [x] Zero live references to removed paths (grep-gated; exempt sets:
      state.json EV-*/history, issues/closed/**, docs/archive/**)
- [x] ISSUE-036 gate surface = QUALITY_BASELINE §6 (living, re-runnable)
- [x] `tracker:verify` PASS (131 rows, next-free ISSUE-132)
- [x] `bun run verify` exit 0 (docs-only pass; no build — D18b)

## Verification (executed 2026-11-20)
- Dead-path sweep: see issue close-out in tracker index + commit message.
- `bun run verify` → exit 0: lint 0 errors · tsc 0 · 512 passed / 2 todo
  (54 files) — evidence pasted in the closing commit.
