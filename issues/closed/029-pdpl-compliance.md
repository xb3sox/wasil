---
name: "PDPL compliance completion"
id: "ISSUE-029"
labels: ["epic:production-blockers", "agent-ready", "production-grade", "priority:critical"]
depends_on: ["ISSUE-016"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-029 — PDPL compliance completion

## Overview
PDPL (Saudi Personal Data Protection Law) claims appear in the product: privacy
dialogs marked DRAFT, retention controls, data export, destructive delete. Before
charging customers, compliance must be **provable**: a complete data map,
end-to-end export/delete (including backups), enforced retention defaults, and
legal sign-off recorded. Much of the machinery exists — this issue closes the
evidence gap, not a rebuild.

## Current State & Identified Gap
- Existing (verified): workspace JSON export; destructive delete with typed
  confirmation; retention sweeper `src/lib/server/retention.ts` — idempotent
  cutoff-based `deleteMany` across 8 entity classes, 6h interval started from
  `src/instrumentation.ts` `register()`; audit events via `src/lib/server/audit.ts`
  with an audit log viewer route.
- Legal dialogs marked DRAFT in marketing components (`src/components/marketing/*`).
- Gap: no consolidated data map; export/delete completeness vs. the data map is
  undocumented; backups (ISSUE-016) are outside the current deletion story;
  retention defaults are enforced but not documented for customers.

## Target Files & Path Scope
**Create:**
- `docs/data-map.md` — every personal-data store: model, fields, purpose,
  retention per store, deletion path (links to `retention.ts` classes).
**Modify:**
- `src/lib/server/retention.ts` — only if the data map exposes a missed store.
- `src/lib/server/export.ts` (or its current location — locate via
  `grep -rn "export.*workspace" src/app/api/data`) — close coverage gaps.
- Marketing legal dialogs — un-draft once legal sign-off is recorded.
- `DECISIONS.md` — sign-off + any deferral entries.
**Do Not Modify:**
- `src/instrumentation.ts` sweep scheduling, audit event shape (consumers rely on
  it), `src/lib/server/guard.ts`, the typed destructive-delete confirmation UX.

## Detailed Technical Requirements
1. Data map first: enumerate every Prisma model + file/backup location holding
   personal data; the map is the checklist every later AC references.
2. Export covers all user-linked records found by the map; delete is verified
   complete per record class — including uploaded files and, per ISSUE-016's
   runbook, backup copies (document restore-then-purge behavior).
3. Retention defaults documented in the data map AND enforced end-to-end
   (existing 6h sweep retained as the enforcement mechanism).
4. Privacy/Terms dialogs reviewed and un-drafted with legal sign-off recorded in
   `DECISIONS.md`; if sign-off is unavailable, dialogs stay DRAFT and the block
   is recorded explicitly.
5. DPA template for business customers published, or deferral recorded in
   `DECISIONS.md` with rationale.

## Implementation Constraints
- Hard gate: legal sign-off may not exist in this environment — never un-draft
  dialogs without it; record the block instead.
- Do not regress the idempotent, single-flight sweep semantics (multi-instance
  overlap must remain a no-op).
- Out of scope: cookie banner/analytics tooling, marketing-site tracking changes,
  new privacy features beyond the map's findings.
- Sandbox rules: no `next build` beside the dev server (D18b); no restarts.

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/health   # 200
# export/delete round-trip on a seeded workspace (use demo org, document in PR):
curl -s -b cookies.txt http://localhost:3000/api/data/export -o /dev/null -w '%{http_code}'
grep -c "class\|model" docs/data-map.md   # map populated
git grep -n "PDPL\|privacy" DECISIONS.md
```

## Acceptance Criteria
- [x] `docs/data-map.md` complete: every personal-data store + retention + path.
      *All 27 Prisma models + data/storage + backups + secrets, each with
      purpose, retention class, deletion path, export coverage (D45).*
- [x] Export round-trip covers all map-listed records (evidence in PR).
      *Map audit found Notification missing (contact PII in titles) — fixed
      with a declared 2000-row cap. Live round-trip on the demo org: 200,
      288KB, 16 payload keys incl. notifications, truncated block declared.
      Regression-pinned: data-privacy.test.ts.*
- [x] Delete verified complete per class, incl. uploaded files and backups per
      ISSUE-016.
      *Map audit found delete-all orphaned stored file objects — fixed
      (DB-first best-effort object purge, D42 contract); integration-pinned
      (rows + object gone, wrong-password refusal intact). Destructive delete
      verified only against the throwaway test DB — never the live demo org.
      Backups: restore-then-purge documented (RUNBOOKS + data-map §2), bundle
      rotation bounds the window to ≈42h.*
- [x] Retention defaults documented and enforced (existing sweep intact).
      *data-map §5 (90/180/365, default 180, per-org sweep + global hygiene,
      deliberate non-sweeps named); retention.test.ts still green.*
- [x] Legal dialogs un-drafted with sign-off recorded — or explicitly blocked
      with status; DPA published or deferral recorded.
      *Blocked path taken, honestly: no legal sign-off exists in this
      environment — dialogs STAY DRAFT (hard gate honored), DPA deferral
      recorded with rationale in D45. BLK-6 stays open for the legal review.*

## Context & Hints for AI Agents
- Start from `retention.ts`'s entity-class list — it encodes what the authors
  already consider personal data; the map generalizes it.
- The audit trail is evidence, not decoration: reference audit events in the PR
  when proving delete/export actions.
- Related: ISSUE-016 (backup lifecycle), ISSUE-013 (session/auth data review),
  ISSUE-036 (gate checks this issue's evidence links).

## Execution record (closing)

- **Data map first:** `docs/data-map.md` — all 27 Prisma models + file/backup
  stores (data/storage, S3, backups/, .env) with purpose, retention class,
  deletion path, export coverage; started from `retention.ts`'s entity-class
  list as instructed.
- **Gap 1 closed — export missed Notification:** contact PII rides
  escalation/lead titles (the very reason retention sweeps notifications),
  yet the "full" export omitted them. Added with a declared 2000-row
  truncation cap (never silent).
- **Gap 2 closed — delete-all orphaned stored files:** org cascade wiped the
  rows but FILE-source objects (outside the DB since D42) survived. Object
  keys are now collected pre-cascade and purged post-cascade — DB-first,
  best-effort, idempotent (the D42 contract verbatim).
- **Regression pins:** `tests/integration/data-privacy.test.ts` (3 cases:
  export completeness incl. notifications + caps; delete-all rows AND object
  purge; wrong-password refusal). Live export round-trip on the demo org:
  200 · 288KB · 16 keys · truncated declared. Destructive delete verified
  against the throwaway test DB only — the live demo workspace was never
  touched.
- **Retention:** defaults documented (data-map §5), existing 6h sweep
  untouched (idempotent single-flight semantics preserved — constraint
  honored), retention.test.ts green.
- **Legal (blocked, never faked):** dialogs STAY DRAFT — no sign-off in this
  environment (hard gate); DPA template deferred with rationale (D45).
  BLK-6 remains the recorded blocker for the legal review.
- **Gates:** lint 0 errors · typecheck exit 0 · suite **713 passed / 2 todo**
  (710 + 3 new) · health 200.

## Status

CLOSED — verified (evidence-pack scope complete per the issue's "closes the
evidence gap, not a rebuild" framing; legal sign-off remains an explicitly
recorded external block — BLK-6 — never silently claimed).
