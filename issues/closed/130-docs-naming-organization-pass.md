---
name: "Docs naming + organization pass — UPPERCASE_SNAKE + single docs map"
id: "ISSUE-130"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:medium"]
depends_on: ["ISSUE-129"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-130 — Docs naming + organization pass

## Overview
Owner directive: "docs still scattered and not organized and lower case instead
of caps". Plan independently verified by a verification agent pre-execution —
verdict MODIFY with 5 required changes, all adopted before implementation:
rename count corrected 17→18, ref sweep extended with 10 missed targets
(ci.yml, next.config.ts, 5 src comments, 3 marketing sections), state.json
AG-1 active ref added to scope, docs-index duplication resolved in favor of a
single docs map (D27), validation exclusions sharpened.

## Steps
1. Rename 18 live markdown docs → `UPPERCASE_SNAKE_CASE` via `git mv`
   (case-only, stems unchanged; `core.ignoreCase=false` verified): 10 docs
   root, 6 runbooks, 2 observability. Contract exclusions: `api/*.yaml`
   (machine-consumed specs), `archive/**` (frozen by law), `issues/**`
   (tracker filename contract with `scripts/verify-tracker-index.ts`).
2. Create `docs/README.md` — the single docs map (every live doc + purpose +
   naming policy); root README docs table slimmed to entry-point rows
   (no-duplication law D27); delete dead `docs/issues/` tombstone (zero
   inbound refs verified; pointer duties folded into the docs map).
3. Update every live path reference. Historical records untouched by law:
   `issues/closed/**`, dated `docs/CHANGELOG.md` entries,
   `mission/state.json` EV-*/history[]/RSK-6 records (AG-1 active ref
   updated).

## Done when
- [x] 18 renames + ref rewrites land as one bisectable commit (no mixed-case window)
- [x] `docs/README.md` single index live; tombstone deleted
- [x] Zero live references to old lowercase paths (grep-gated; remaining hits
      only in exempt sets: state.json EV-*/history, issues/closed/**,
      docs/CHANGELOG.md dated entries, docs/archive/**)
- [x] `tracker:verify` PASS (130 rows, next-free ISSUE-131)

## Verification (executed 2026-11-20)
- Ref sweep (scoped, case-sensitive): `src/` 0 hits · `issues/open/` 0 ·
  root `*.md` + `issues/README.md` + templates 0 · docs live scope 0
  (one intentional self-documenting tombstone note in `docs/README.md`
  excepted). 31 live files updated with path refs across docs, AGENTS,
  README, tracker, scripts, src comments, ci.yml, perf-budgets.json, open
  issues 036/107/127/128, DECISIONS ADR bodies, state.json AG-1.
- `bun run verify` → **exit 0**: lint 0 errors · tsc 0 · **512 passed /
  2 todo (54 files)**. No build run (D18b OOM law).
- Independent verification agent (pre-execution): confirmed tracker script
  parses exactly 3 columns (4th-col text safe), tombstone zero-inbound-refs,
  clean tree at ce6cc24, case-only `git mv` safe on this FS, and no repo law
  forbids the renames; surfaced 10 missed ref targets — all fixed here.
