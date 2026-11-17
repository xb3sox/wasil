---
name: "Mission Control v2 — risks, agent registry, trend telemetry, live surfaces"
id: "ISSUE-105"
labels: ["epic:mission-control", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-098", "ISSUE-099"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

## Overview

Extend the D27/D28 Mission Control with the four audited spec gaps, WITHOUT duplicating
any existing system: §8 risk intelligence (separate from blockers), §9 agent governance
(accountable WHO), §14 trend telemetry (metric points, not just event history), §10
event-driven freshness + cross-surface discoverability (⌘K).

## Current State & Identified Gap (Stage-0 audit, 3 read-only Explore agents)

- Verified working: widget + panel + `/api/mission` + reconcile + stamp law (371 passed /
  2 todo at HEAD `c0dab1a`); zero broken imports; zero TODO/FIXME; typecheck clean.
- Gaps: risks conflated with blockers; no agent roster; history is an event log with no
  metric points (no trend); `["mission"]` query never refetches without remount; palette
  has no Mission entry; widget lacks the spec's production-readiness data point.

## Target Files & Path Scope

- Create: none (additive only).
- Modify: `src/lib/mission/schema.ts`, `src/lib/mission/compute.ts`,
  `scripts/mission-reconcile.ts`, `mission/state.json`, `src/components/app/mission/
  {status.ts,mission-panel.tsx,mission-widget.tsx}`, `src/components/app/command-palette.tsx`,
  `src/lib/store.ts`, `src/lib/i18n/dicts/{mission.ts,core.ts}`, docs/ADR/tracker.
- Do NOT modify: `public/widget.js` + `api/widget/*` (customer embed — name collision only),
  `src/lib/server/lifecycle.ts` (process lifecycle), compute release law (pinned).

## Detailed Technical Requirements

1. Schema: `risks[]` (category enum ×11, probability, impact, productionExposure,
   mitigation, status open/monitoring/materialized/closed + history), `agents[]` (kind
   human/automation/agent/platform, status active/idle/unavailable, capabilities,
   assignments, lastActiveAt, ref), `metrics[]` (4 dimensions + blockersOpen + optional
   test tallies). ALL optional arrays — pre-existing state.json keeps validating; version
   stays 1.
2. Compute: `rankRisks` (prob weight 5/20/40 + impact 5/20/50/100 + exposure +15 +
   materialized +30, closed excluded), `computeTrend` (chronological, capped 24, delta =
   current − last point), snapshot gains `risks`/`riskSummary`/`agents`/`trend`.
3. Reconcile: cross-check risk issue refs + ISSUE-NNN inside agent assignments; append
   one metric point per write-back (post-change state, cap 60; test tallies only when
   parseable).
4. UI: risks section after blockers; agent registry section before activity; per-dimension
   sparkline (pure SVG, ≥2 points) + signed delta chip; widget readiness chip (sm+) +
   60s refetchInterval + focus refetch; palette entry `cmd.openMission`; panel open-state
   lifted to the zustand store (`missionOpen`).
5. Seed factual data only: 6 risks (RSK-1…6 — traceable to readiness §8 +
   ISSUE-014/004/027/030), 5 agents (AG-1…5, AG-4 honestly unavailable — no runner).
   NEVER invent progress.

## Implementation Constraints

- No runtime mutation API (repo + reconcile stays the only write path — D27 law).
- No new dependencies; no chart library (bundle law); i18n AR/EN parity enforced
  (existing parity test); semantic tokens only; motion law ISSUE-082 (no ambient).
- Baseline pins untouched: blocker ranking, release law, stamp law tests must pass as-is.

## Agent Self-Verification Commands

- `bun run verify` (expect 371 passed / 2 todo — parity)
- `bun run i18n:check` (parity incl. new mission.risk/agent/trend + cmd.openMission keys)
- `bun run mission:reconcile --with-tests` (stamp advance + first metric point)
- Browser E2E on :3000 — widget visible, panel sections render (AR/EN × light/dark)

## Acceptance Criteria

- [x] Schema additively extends; baseline state.json + pinned tests pass unchanged
- [x] Snapshot carries risks/riskSummary/agents/trend; API shape stays backward-compatible
- [x] Panel renders Risks + Agents sections and per-dimension trend chips
- [x] Widget: readiness chip, live refetch, palette opens the panel
- [x] reconcile appends metric points and cross-checks new refs
- [x] verify green at baseline parity; browser E2E recorded below

## Verification Evidence (2026-11-17)

- `bun run verify` exit 0 — 38 files, **371 passed / 2 todo** (baseline parity, zero
  regressions); lint 0E/20W (pre-existing warnings), tsc clean.
- `bun run i18n:check` — OK, 1399 AR keys = 1399 EN keys (mission.risk/agent/trend +
  cmd.openMission included).
- **Pre-existing bug found + fixed** (user mandate: "fix all bugs that prevent the app
  from working"): ⌘K palette crashed the entire console since the D34 preset re-apply —
  the new kit `CommandDialog` no longer wraps children in the cmdk `<Command>` root, and
  command-palette.tsx (built against the old wrapper API) rendered CommandInput/List bare
  → cmdk `useCommandState` threw `TypeError: reading 'subscribe'` → page-level error
  boundary. Reproduced on the shipped artifact, root-caused in the minified chunk
  (`a6` CommandSeparator calling hoisted `ii`/useCommandState with no store context),
  fixed consumer-side per the kit contract (palette self-hosts `<Command>` root, same
  pattern as source-manager's Combobox). Re-verified: full palette open → Open Mission
  Control → panel → close cycles, zero console errors, zero page errors.
- Browser E2E (:3000 production artifact, agent-browser): AR/light desktop panel shows
  overview tallies + next action + 4 dimensions + blockers + **Risks (6 open, impact-ranked,
  "May reach production 3") + Agents & execution (5 entries incl. ci-mission honestly
  "غير متاح"/unavailable)**; EN + dark localized (Risks / Agents & execution / May reach
  production); mobile 390px widget + panel, `scrollWidth` 390 → no horizontal overflow.
  Screenshots: audit/mission-105-panel-ar.png, mission-105-panel-en-dark.png,
  mission-105-palette-open.png, mission-105-mobile-panel.png.
- Stamp advance + first trend metric point recorded by
  `bun run mission:reconcile --with-tests` (green suite → stamp → HEAD; telemetry
  baseline written).

## Context & Hints for AI Agents

The D27 system was audited complete — this issue closes its spec gaps, it does NOT
rebuild it. Everything hangs off the existing `["mission"]` cache and compute engine.
Data seeded must remain verifiable from repo evidence (readiness checklist, scripts,
workflows). AG-4's `unavailable` status is a feature: absence of a working actor is
information, never hidden.
