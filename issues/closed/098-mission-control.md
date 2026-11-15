---
name: "Mission Control: persistent delivery state, independent verification, release gates"
id: "ISSUE-098"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-097"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-098 — Mission Control (implemented end-to-end, evidence-backed)

## Overview

A trustworthy, always-updated picture of the product's real state — integrated into
the existing agent workflow, not an isolated dashboard. Four responsibilities per
ADR **D27**: (A) agents execute work and update state at issue closure, (B)
independent verification via evidence records + `mission:reconcile`, (C) persistent
state in repo-versioned `mission/state.json`, (D) visualization via a floating
widget + side panel reading a computed snapshot from `/api/mission`.

## Current state & identified gap (Stage-1 audit, 2026-11-15)

- Pre-existing tracker folder duplication drift (48 `open/` files, 10+ with closed
  twins — violates the tracker's own no-duplicate rule) → Mission Control treats the
  **master index as truth** and reconcile flags duplicates as drift warnings.
- No persistent delivery state existed outside agent conversation memory; no
  four-dimension progress model (delivery / verification / readiness / evidence
  confidence); no release gates; no blocker impact ranking; no regression reopen loop.
- Audit baseline (verified): 97 tracker issues, 300-test suite, 26 ADRs, git
  `87c677e` clean, health 200. **Readiness verdict: 5/10 mandatory gates pass →
  release blocked** (platform deploy hop = critical blocker BLK-1).

## Target files & paths

- New: `mission/state.json` (11 areas / 31 milestones / 7 blockers / 11 gates, all
  evidence-pinned) · `src/lib/mission/schema.ts` (zod vocabulary — unknown ≠ passed)
  · `src/lib/mission/compute.ts` (pure engine) · `scripts/mission-reconcile.ts` ·
  `src/app/api/mission/route.ts` · `src/components/app/mission/{mission-widget,mission-panel}.tsx`
  · `src/lib/i18n/dicts/mission.ts` · `tests/unit/mission-compute.test.ts`
- Modified: `package.json` (`mission:reconcile`), `next.config.ts`
  (`outputFileTracingIncludes` for the route — artifact ships the state file),
  `issues/README.md` (§Mission Control protocol), `AGENTS.md` (protocol one-liner),
  `eslint.config.mjs` (CLI-script console allowance documented)
- Do Not Modify: application source beyond the shell mount; `.zscripts/`; runtime DB

## Implementation

- **Progress model (task §2)**: four independent dimensions computed server-side
  from raw state — delivery (verified/implemented=1, in-progress=0.5, n-a excluded,
  unknown=0), verification (verified share of done), readiness (mandatory gates;
  release requires ALL pass), evidence confidence (fresh passing evidence only).
- **Independent verification (task §4)**: evidence records carry what/result/
  timestamp/commit/environment/ref; reconcile re-checks commit pins
  (`git cat-file`), tracker refs, and with `--with-tests` runs the suite —
  on failure `demoteOnRegression` reopens verified→implemented and fails GATE-03.
- **Blockers (task §5)**: impact-ranked (criticality + production-block bonus −
  dependency penalty, NOT date); one deterministic next-best action.
- **Gates (task §6)**: 11 gates, 10 mandatory; readiness 50% at baseline;
  `readyForRelease` requires every mandatory gate pass + zero production blockers;
  human approval required by constitution §4 (recorded in gate notes).
- **Persistence (task §7)**: state survives restarts/sessions by construction
  (repo file, atomic writes, zod-validated at every read); API caches 15s; the
  artifact ships the file via tracing includes.

## Verification (evidence, exact commands)

- `bun run verify` → **exit 0**: lint 0 errors / 20 documented warnings (9 new =
  CLI-script console, allowance documented in eslint.config.mjs); tsc 0;
  vitest **36 files | 325 passed | 2 todo** (25 new mission pins).
- Baseline math pinned by tests: readiness 50% (5/10 mandatory), blockers total 7 /
  production 4, statusLine `blocked_critical`, next action = BLK-1 publish (ISSUE-094).
  The suite caught and corrected two audit miscounts during authoring (readiness
  60→50, delivery fixture 42→50) — tests did their job.
- `bun run mission:reconcile` → 29 issue refs, 5/5 commit pins valid, 10 tracker
  duplication drifts flagged, ISSUE-098-missing warning cleared after this filing.
- Browser E2E (agent-browser, authenticated demo session): widget live in AR console
  ("فتح مركز المهمة"); panel opens RTL-left with localized area/gate names; four
  dimensions render (73/82/50/77); ranked blockers with production chips; EN + dark +
  mobile 390px verified, **no horizontal overflow**, zero console errors. Evidence:
  `audit/mission-ar-panel.png`, `audit/mission-ar-roadmap-open.png`,
  `audit/mission-en-panel.png`, `audit/mission-en-dark.png`,
  `audit/mission-mobile-390-{widget,panel}.png`, `audit/mission-final-desktop.png`.
- UI passed to Task 7-a (full-stack-developer subagent) with law contract; returned
  71/71 dict keys bilingual; orchestrator review found zero RTL/token/motion
  violations; localization overlay (area/gate id → AR name) added by orchestrator.

## Done when

- [x] State reflects the real audited project (evidence-pinned, no invented progress)
- [x] Progress survives restarts/sessions (repo file, not conversation memory)
- [x] Agent auto-update protocol wired (issues/README §Mission Control + AGENTS.md)
- [x] Independent verification works (reconcile + commit pins + regression demotion)
- [x] Suite pins the status math (25 tests, baseline values frozen)
- [x] Production blockers visible + ranked; release gated on mandatory gates
- [x] Widget + panel responsive (390px → desktop), AR/EN, light/dark, RTL-correct
- [x] Understandable without reading agent conversations or code
