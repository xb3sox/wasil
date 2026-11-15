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

- [x] No issue file number exists in more than one tracker folder
- [x] ISSUE-059 collision resolved (fresh ID + redirect stub)
- [x] ISSUE-046 index row matches reality
- [x] `bun run mission:reconcile` reports zero duplication warnings
- [x] Master index re-verified line-by-line against folders

## Constraints

- Do not edit `.zscripts/`; do not delete history (closed files stay).
- This is bookkeeping ONLY — no product code changes; drift exemption in
  `/api/mission` (D28) classifies this work as non-code.

## Execution record (2026-11-15)

**Method.** Every one of the 36 duplicate pairs was diffed against its closed twin by a
classifier (open-only lines must be checkbox flips, `status: open`, blank, or have their
text present in the closed twin); the 7 files with unique open-side content were then
reviewed individually, and every planned status flip was **verified against code reality**
before the index row moved (artifact existence checked in the live tree, not taken from
the record's claims). The pre-execution classifier was deleted after use.

**What was found beyond the original scope** (the `6b8dd37` snapshot commit of
2026-11-14 12:55 — a 222-file, 17,940-insertion platform-style checkpoint — created the
closed twins without removing the open originals, resurrected the deleted
`tailwind.config.ts`, and introduced closure records whose claims were not verified
against the tree):

- `closed/046`'s execution record claims a `Session.lastSeenAt` column + throttled
  last-seen refresh that **never existed in any commit** (`git log -S lastSeenAt --
  prisma/schema.prisma` → empty; the string appears only in the record's own text). The
  evidence-backed 2026-11-14 batch record (`07b1b07`, with its honest DEVIATION note)
  was ported into the closed file behind a correction section; the stale open copy
  deleted; both index rows collapsed into one accurate closed row.
- `closed/035` claimed fonts self-hosted via `next/font` — **no `next/font` exists in
  src/ today; layout.tsx serves a live fonts.googleapis.com stylesheet** — and a deleted
  tailwind config that `6b8dd37` resurrected. Re-opened per the tracker protocol
  ("re-opens move the file back to open/, history intact"): the open copy carries the
  merged truth (raw-img substance held via the inline-SVG BrandMark; dead form stack
  held), the false-closure twin was removed, index row annotated with the remaining work.
- `closed/022` claimed the checker was wired into CI — `ci.yml` has no i18n step. The
  checker itself is real and green today (`bun scripts/i18n-check.ts` → 1375=1375).
  Re-opened with the same merge treatment; remaining CI step coordinated with ISSUE-004.

**Executed:**

1. Deleted 33 stale duplicates (30 open + 3 in-progress), each closed twin first
   reality-verified: 007 (live DoD doc), 009 (middleware nonce), 017 (audit doc), 020
   (health checks + uptime.md), 023 (a11y doc), 025 (csp.ts opt-in + test pins +
   embedding.md), 026 (help corpus + browser-evidenced record), 033 (docs/api yaml pair),
   plus the point-of-record closed issues (002/003/008/011/012/016/018/021/032/037/038/
   039/043/044/045/057/058/059-shared-controls/060/061/078/079).
2. Re-filed `059-shadcn-full-registry-adoption` → `open/101-shadcn-full-registry-adoption.md`
   (id ISSUE-101, re-file note, content unchanged); redirect stub left at
   `closed/059-shadcn-full-registry-adoption.md`; 101 indexed; next free ID → 102.
3. ISSUE-046: single closed row matching reality (see above).
4. Index: 8 rows flipped open→closed against code reality (007/009/017/020/023/025/026/
   033), 022 + 035 annotated as re-opened with remaining work, the stale 046 duplicate row
   removed, the "Closed: …" landed line and next-free-ID line corrected. Line-by-line
   row-vs-folder cross-check scripted (every row's folder matches where the file lives).
   The scripted check also caught 3 closed files with NO index row at all (073/074/075 —
   D24-era Field-grammar + landing-primitives closures never indexed): rows added.
5. Guard: `scripts/mission-reconcile.ts` now flags **ANY** issue number spanning more
   than one tracker folder (distinct-folder dedupe), not just state-referenced issues;
   header comment updated — duplication is illegal, not "pre-existing drift".
   Permanent replay: `bun run tracker:verify` (scripts/verify-tracker-index.ts) —
   row-vs-folder consistency, cross-folder duplicates, unindexed files, next-free-ID.

**Verification:** `bun run mission:reconcile` → **0 warnings** (was 10 duplication
flags), 29 issue refs, 5 commit pins lineage-checked, stamp ea34fe9 unchanged
(bookkeeping-only range, D28 exemption). `bun run verify` (lint + typecheck + test)
pasted in the commit that closes this issue. No product code touched: diff = issues/,
scripts/mission-reconcile.ts (governance tooling), docs/CHANGELOG.md only.
