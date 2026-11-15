---
name: "Tracker hygiene: 36 stale folder duplicates, ISSUE-059 ID collision, index drift"
id: "ISSUE-100"
labels: ["epic:repo-governance", "agent-ready", "priority:medium"]
depends_on: ["ISSUE-098"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-100 — Tracker hygiene (open debt surfaced by the ISSUE-098/099 audits)

## Problem

The `issues/` folder contradicts its own no-duplicate rule. The audit found:

- **36 stale folder duplicates**: 33 files in `open/` + 3 in `in-progress/` whose
  identical filenames also exist in `closed/` (002, 003, 007, 008, 009, 011, 012,
  016, 017, 018, 020, 021, 022, 023, 025, 026, 032, 033, 035, 037, 038, 039, 043,
  044, 045, 046, 057, 058, 059-shared-controls, 060, 061, 078, 079 open + 023, 043,
  044 in-progress). The master index (this file) remains the source of truth;
  reconcile flags duplicates only for issues referenced by `mission/state.json`.
- **ID collision**: two different files share number 059 — `059-shared-controls`
  (delivered; index marks closed) and `059-shadcn-full-registry-adoption` (open
  plan of record). One of them must be re-filed under a fresh ID; the other's
  number kept.
- **Index drift**: the ISSUE-046 row says open while the file tracks delivered
  items.
- ISSUE-098's closure note understated the drift as "10 duplications" — that count
  covered only issues referenced by mission state (29 refs), not the whole folder.

## Plan (mechanical, agent-executable in one pass)

1. Move every stale duplicate out of `open/`/`in-progress/` into a terminal state
   consistent with the master index (delete in favor of the `closed/` twin, or
   rename with a `_stale` suffix if content diverged — decide per file by diff).
2. Re-file `059-shadcn-full-registry-adoption` under the next free ID; leave a
   redirect stub in the old file; update the index row.
3. Fix the ISSUE-046 index row (delivered → closed, or re-scope the issue to the
   actually-remaining work).
4. Run `bun run mission:reconcile` — the duplication warnings must go quiet for
   ALL referenced issues, not just some.
5. Guard: add a reconcile note (or lint check) asserting no `NNN-slug.md` exists in
   more than one folder.

## Done when

- [ ] No issue file number exists in more than one tracker folder
- [ ] ISSUE-059 collision resolved (fresh ID + redirect stub)
- [ ] ISSUE-046 index row matches reality
- [ ] `bun run mission:reconcile` reports zero duplication warnings
- [ ] Master index re-verified line-by-line against folders

## Constraints

- Do not edit `.zscripts/`; do not delete history (closed files stay).
- This is bookkeeping ONLY — no product code changes; drift exemption in
  `/api/mission` (D28) classifies this work as non-code.
