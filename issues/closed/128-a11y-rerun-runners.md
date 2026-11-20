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
- [x] Runners live in-repo and execute from a clean checkout
- [x] Fresh scan results recorded in `docs/QUALITY_BASELINE.md` §3 addenda with date
- [x] Violations fixed or filed; tracker row + CHANGELOG updated

## Verification (executed 2026-11-21)

- **Runners**: `scripts/a11y/{axe-audit,axe-auth,icon-sweep}.mjs` + `_lib.mjs`
  (ESM, plain `node`, lint-clean); devDeps `playwright@1.65.1` + `axe-core@4.14`
  added; chromium v1255 installed (`bunx playwright install chromium`).
  Real-form login verified without DEMO_MODE (seeded hash via the normal
  login route — 200).
- **First scan** (axe 4.14, post-116–126 wave) surfaced 7 violation classes:
  aria-required-children (critical, kit ItemGroup), nested-interactive (hero
  mock input), label-content-name-mismatch (lang toggles ×3, ⌘K trigger,
  leads rows ×6), aria-prohibited-attr (Recharts Cells), aria-hidden-focus
  (stat-card sparks ×2/surface), color-contrast (kit tabs /60, alert /90,
  chat gray-400), + the hero FloatBadge mid-fade artifact. All fixed in this
  issue (13 files — see §3 addendum for the fix map).
- **Re-scan clean**: landing/login/help/chat ×2 modes + all 10 dashboard
  views ×2 modes = **0 violations everywhere**; icon sweep **0 unnamed
  buttons on all 14 surfaces** (screenshots: audit/issue-128/ ×6,
  VLM-reviewed intact; impeccable detector: zero detections on all 13
  changed files).
- Memory law respected: scans batched ≤4 views (two watchdog RSS restarts
  rode through via backoff recovery — documented in the runner header).
- `bun run verify` → exit 0: lint 0 errors / 35 warnings (20 baseline + 15
  runner no-console, script-tooling class) · tsc 0 · **530 passed / 2 todo**.
- `bun run i18n:check` → **1742 = 1742** (dead `leads.viewAria` keys removed
  both locales).
- `bun run tracker:verify` → PASS.
