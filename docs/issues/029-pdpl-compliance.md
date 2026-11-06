# 029 — PDPL compliance completion

| | |
|---|---|
| **Epic** | EP7 — Production blockers |
| **Labels** | `security` `blocked` |
| **Priority** | P0 |
| **Estimate** | M |
| **Depends on** | 016 |

## Problem
Personal Data Protection Law (PDPL) claims appear in the product (privacy
dialogs marked DRAFT, retention controls, data export/delete). Compliance
must be provable before charging customers.

## Context
- Existing: workspace data JSON export, destructive delete with typed
  confirmation, retention sweeper (`src/lib/server/retention.ts`,
  6h interval via `src/instrumentation.ts`), audit log viewer
- Legal dialogs marked DRAFT in marketing pages
- Depends on 016 for the backup/restore story (data lifecycle must include
  backups, not just the live DB)

## Acceptance criteria
- [ ] Privacy/Terms dialogs reviewed and un-drafted (legal sign-off recorded)
- [ ] Data-map doc: what personal data is stored, where, retention per store
- [ ] Export covers all user-linked records; delete is verified complete
      (including uploaded files and backups per 016)
- [ ] Retention defaults documented and enforced end-to-end
- [ ] DPA template for business customers published or explicitly deferred

## Out of scope
- Cookie banner/analytics tooling, marketing-site tracking changes

## Verification
- Export/delete round-trip on a seeded workspace; checklist in the PR against
  the data map

## References
- TASKS.md Slice J, `src/lib/server/retention.ts`, DECISIONS.md PDPL notes
