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
- [x] Every current route file is classified in `docs/QUALITY_BASELINE.md` §4 (append-only addenda section)
- [x] Any new external-payload mutation has a named credential + regression pin
- [x] Header counts match reality; tracker row + CHANGELOG updated

## Verification (executed 2026-11-21)

- Route enumeration: `rg --files src/app/api -g route.ts` → **100 files**;
  git `--diff-filter=A --since=2026-11-13` → exactly 14 added (053a934
  rollback + versions ×2 · 1c5bb44 labels ×2 + assignees · d082f38 funnels ·
  6ef3424 team/accept · fbe3fc8 mission · 6b8dd37 retrain + contacts + rate ·
  07b1b07 sessions ×2). 86 + 14 = 100 — no deletions, none missed.
- Classification: all 14 route files read line-by-line. **Zero new
  unauthenticated mutation surfaces** — all behind requireAuth /
  requireUser / requirePlatformAdmin + CSRF (D15) + org scoping.
- Pin gap closed: 5 routes lacked direct pins (team/accept, rate, retrain,
  contacts, platform/funnels) → `tests/integration/retriage-pins.test.ts`
  +18 tests: accept (401 · 403 email-binding · 404 garbage · 200 mint +
  burned-replay 404 · 200 alreadyMember), rate (401 · 404 cross-org · 400
  non-AI · 200 upsert flip + note retention), retrain (401 · 403 role · 404
  cross-org · 200 honest no-content → FAILED with guidance), contacts (401 ·
  org-scoped list + cross-org detail null), funnels (401 · 403 workspace · 200
  platform-admin shape + honest visit_to_signup gap).
- Notable contract documented while pinning: a **burned invite re-accept
  fail-closes 404** (never a second membership mint); the `alreadyMember`
  200 path covers member-with-PENDING-invite only.
- `bun run test` → **Test Files 54 passed | 1 skipped (55); Tests 530 passed
  | 2 todo (532)** (512 → 530, +18).
- `bun run lint` → 0 errors / 20 warnings (pre-existing baseline).
- `bun run typecheck` → exit 0.
- `bun run tracker:verify` → PASS (132 rows, next-free ISSUE-133).
