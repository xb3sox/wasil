---
name: "Mission Control hardening: evidence freshness, release law, widget truth"
id: "ISSUE-099"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-098"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-099 — Mission Control hardening (D28: freshness + release law + widget truth)

## Overview

A post-delivery audit of ISSUE-098 (three parallel read-only review agents + a live
verify baseline) found the delivered Mission Control satisfied the four-dimension
model, the seven-status vocabulary, and the reconcile loop — but left five spec laws
procedural instead of machine-enforced, plus 11 UI truth gaps. This issue closes
those gaps. No rebuild: every change is an increment over `fbe3fc8`/`fc9e9c8`.

## Audit findings that this issue fixes

1. **Evidence freshness was age-only** — nothing compared the verification stamp
   against current HEAD; a code change silently kept claiming verified-by-earlier-code.
2. **`readyForRelease` checked gates only** — docs claimed "zero open production
   blockers" enforced, but it was not in code.
3. **Human release approval was prose** — no approver/decision/timestamp record,
   no machine check.
4. **No per-blocker status history** — one global event log only.
5. **No periodic reconciliation** — manual/agent-invoked only.
6. **Widget showed raw delivery %** (spec: verified progress), total blockers
   instead of critical count, no current activity, no `aria-expanded`, % flickered
   to "…" during refetch.
7. **Panel gaps**: no product-overview section (status tallies never rendered),
   no drift visibility, raw `ev.result`/`ev.environment` English enums leaking into
   AR mode, missing `dir="auto"` on 9+ user-content nodes (RTL law), duplicated
   status-dot map (widget/panel drift risk), sub-44px sheet close target.

## Implementation (target files)

- `src/lib/mission/schema.ts`: `Approval` (subject/decision/by/at, closed vocabulary)
  + `MissionState.approvals[]`; `Blocker.history[]` (from/to/by/at/note);
  snapshot types `ReleaseChecks`, `StampDrift`, `summary.evidence {stale, missing}`,
  `releaseApproval`.
- `src/lib/mission/compute.ts` — **D28 RELEASE LAW**: `readyForRelease` requires
  ALL THREE (every mandatory gate pass, zero open `blocksProduction` blockers, a
  recorded human release approval — latest release-subject decision wins, a later
  rejection vetoes an earlier approval); each condition surfaced individually so the
  UI shows WHY release is blocked. **D28 STAMP LAW**: `product.commit` is the last
  HEAD where the full suite re-verified green; `computeSnapshot(…, { headCommit })`
  reports drift and `pickNextAction` surfaces "re-run
  `bun run mission:reconcile --with-tests`" as high-severity stamp debt (after
  failing gates, before unverified gates).
- `src/app/api/mission/route.ts`: injects git HEAD (dev/repo only — absence is never
  faked as freshness); **bookkeeping-only exemption** — a stamp→HEAD range that
  changes nothing but `mission/ | issues/ | docs/ | AGENTS.md | mission.yml` does
  not count as drift (bookkeeping cannot invalidate code verification); `Cache-Control:
  no-store` on every response (snapshot is user-specific engineering truth).
- `scripts/mission-reconcile.ts`: explicit `import { $ } from "bun"` (the shell call
  was an unimported global); pin check upgraded from existence to **lineage**
  (`git merge-base --is-ancestor` — history rewrites invalidate claims); stamp
  advances ONLY on a green `--with-tests` pass (a plain reconcile or a bookkeeping
  commit can never fake freshness); stamp-advance appends a history event.
- `.github/workflows/mission.yml` (new): scheduled (Mon/Thu 06:00 UTC) +
  `workflow_dispatch` reconcile with regression pass — the periodic-reconciliation
  mechanism, independent of agent memory.
- Widget: VERIFIED % with label, critical-count chip (destructive when critical or
  production-blocking, falls back to open total), current-activity segment (next
  action, lg+ visible; always in the accessible name), `aria-expanded/haspopup/
  controls`, no refetch flicker, shared `status.ts` maps (dedupe).
- Panel: product-overview section (status tallies + evidence health + drift banner
  with stamp→HEAD shas), three release-law check rows + approval record display,
  blocker status-history list, localized evidence result/environment (`EV_RESULT_KEY`
  /`EV_ENV_KEY`), `dir="auto"` on all user-content nodes, shared dot map, sheet
  close target ≥44px (`[&>button]:size-11`) + header `pe-14`.
- `mission/state.json`: `approvals: []` seeded (honest: no release approval exists);
  MS-30 evidence + history updated for this hardening.
- `AGENTS.md`: protocol amended (stamp law + release law + when to run
  `--with-tests`).

## Verification (evidence, exact commands)

- `bun run typecheck` → exit 0 (after fixing one genuine catch: the partial-edit
  leftover `Evidence` import removal was flagged by tsc and restored).
- `bun run lint` → **0 errors / 20 documented warnings** (unchanged baseline).
- `bun run test` → **35 files | 340 passed | 2 todo** (+15 new pins: release law ×5
  incl. rejection-veto + non-release-subject, stamp drift ×5, dependency penalty,
  blocker-history + approval schemas ×3, baseline release-checks ×1).
- `bun run mission:reconcile --with-tests` → suite green at HEAD; stamp advanced;
  pin lineage checks pass (output captured in reconcile log + history event).
- Browser E2E (agent-browser, authenticated demo session, hardened build):
  widget renders name · status · **83% verified** · critical chip (red `1`) ·
  next action (`aria-label` carries all three); panel opens with **7 spec sections
  in order** (overview → next action → four dimensions → blockers → production
  readiness → roadmap → activity); overview tallies render (Verified 19 /
  Implemented 4 / Blocked 3 / Not started 4 / Unknown 1 / missing evidence 7);
  drift banner honest (`fbe3fc8 → fc9e9c8`); three release-law rows render unmet (✕);
  AR + EN, light + dark, 390px mobile — **no horizontal overflow**, zero console
  errors, zero page errors. Evidence: `audit/mission-099-ar-panel.png`,
  `audit/mission-099-en-panel.png`, `audit/mission-099-en-dark-panel.png`,
  `audit/mission-099-mobile-390-{widget,panel}.png`.

## Done when

- [x] Release law machine-enforced (gates + zero production blockers + human approval, individually surfaced)
- [x] Code change de-facto invalidates freshness: stamp law + drift banner + re-verify next action + CI cadence
- [x] Human release approval is a machine-checkable record (approvals[], closed vocabulary, rejection veto)
- [x] Blocker status-change history schema + UI
- [x] Periodic reconciliation wired (scheduled CI workflow, agent protocol intact)
- [x] Widget answers the five spec data points honestly (verified %, not raw delivery)
- [x] Panel: overview + drift + release checks + localized enums + RTL dir=auto + 44px close target
- [x] Suite pins every new law (+15 tests); verify green; no console errors in browser E2E
- [x] Honest residual: release verdict stays BLOCKED (5/10 mandatory gates, 4 production blockers, no approval recorded) — the dashboard now proves it instead of asserting it
