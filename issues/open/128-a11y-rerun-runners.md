---
name: "a11y audit re-run — recreate runner scripts in-repo"
id: "ISSUE-128"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:medium"]
depends_on: ["ISSUE-023"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-128 — a11y audit re-run: repo-owned runner scripts

## Overview
`docs/QUALITY_BASELINE.md` §3's re-run contract ("re-run the commands below after any
UI change on a scanned surface") is unexecutable as written: the runners
lived at `/home/z/.scripts-tmp/*.js` outside the repo and no longer exist.
Filed by ISSUE-129.

## Steps
1. Recreate the Playwright + axe-core runners inside the repo (e.g.
   `scripts/a11y/axe-audit.js`, `axe-auth.js`, `icon-sweep.js`) preserving
   the documented behavior: inline axe injection (CSP `unsafe-inline`),
   real-form login seed as `workspace-admin@wasil.ai`.
2. Re-run the full surface scan (landing, login, help, widget, all dashboard
   views); append a dated results section to `docs/QUALITY_BASELINE.md` §3 (append-only addenda).
3. Fix any new violations found (or file them with evidence).

## Done when
- [ ] Runners live in-repo and execute from a clean checkout
- [ ] Fresh scan results recorded in `docs/QUALITY_BASELINE.md` §3 addenda with date
- [ ] Violations fixed or filed; tracker row + CHANGELOG updated

## Verification
- `bun run lint` · `bun run typecheck`; browser QA per DoD for any UI fix
