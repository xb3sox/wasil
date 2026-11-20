---
name: "Security endpoint re-triage — routes added since 2026-11-13"
id: "ISSUE-127"
labels: ["epic:security", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-012"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-127 — Security endpoint re-triage (routes 87–100)

## Overview
`docs/QUALITY_BASELINE.md` §4 (ex-SECURITY_ENDPOINT_AUDIT, absorbed ISSUE-131) triaged 86 routes on 2026-11-13; the repo
now has 100 `route.ts` files. The ~14 routes added since (job-queue/outbox
era, mission surfaces) have never been classified against the
external-payload threat model. Filed by ISSUE-129 as an honest cutoff
instead of silent staleness.

## Steps
1. Enumerate current routes: `rg --files src/app/api -g route.ts` (expect 100).
2. Diff against the 2026-11-13 triage set; classify each new route:
   external payload? credential mechanism? mutating?
3. Append verified rows (or a dated addendum) to the audit table; update the
   header count honestly.
4. Extend regression pins for any new external-payload mutation lacking one.

## Done when
- [ ] Every current route file is classified in `docs/QUALITY_BASELINE.md` §4 (append-only addenda section)
- [ ] Any new external-payload mutation has a named credential + regression pin
- [ ] Header counts match reality; tracker row + CHANGELOG updated

## Verification
- `bun run lint` · `bun run typecheck` · `bun run test` (pins added)
