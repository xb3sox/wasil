---
name: "Performance budgets in CI"
id: "ISSUE-024"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:medium"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-024 — Performance budgets in CI

## Overview
No performance budgets exist: first-load JS is unmeasured and no lab thresholds guard the
money surfaces, so regressions on the landing and dashboard ship silently. Outcome: a
recorded baseline (LCP/INP/CLS + JS transfer), budgets config, and a CI job that fails on
regression. Font self-hosting itself belongs to ISSUE-035 — this issue budgets the result.

## Current State & Identified Gap
- Zero budget tooling; the Google Fonts `<link>` in `src/app/layout.tsx:61-66`
  (IBM Plex Sans Arabic + Inter) is render-blocking and is the repo's one lint warning
  (`@next/next/no-page-custom-font`) — ISSUE-035 moves it to `next/font`.
- `bun run build` prints per-route first-load JS and produces the standalone artifact —
  the natural budget source; CI (`ci.yml`, single `verify` job) already builds on every
  PR and ISSUE-004 adds a browser/E2E job where lab metrics can run.
- 0 `next/image` (3 raw `<img>` with alt), 1 `next/dynamic` (`app-shell.tsx`), 86/225
  client files — bundle weight is the D2 single-route SPA risk.
- Money surfaces: landing (`src/components/marketing/*`) and dashboard
  (`src/components/app/app-shell.tsx` + views).

## Target Files & Path Scope
**Create:**
- `docs/perf-baseline.md` — baseline numbers (LCP, INP, CLS, first-load JS transfer per
  route for landing + dashboard), measurement method (throttled profile, device class),
  and the budget table with headroom rationale.
- `scripts/perf-budget.(ts|sh)` (or `.github/scripts/`) — parses per-route first-load JS
  from the build output and compares against the budget table; exit 1 on breach.
- Budgets config file (JSON/TS) consumed by the script — single editable source.
**Modify:**
- `.github/workflows/ci.yml` — budget job: on every PR, run the script against the
  build output (ISSUE-004's build artifacts); add lab metrics (LCP/INP/CLS) when 004's
  browser job is available. Coordinate: one workflow edit wins.
- `docs/perf-baseline.md` is updated by the PR that moves a budget (rule, not code).
**Do Not Modify:**
- `src/app/layout.tsx` font loading (ISSUE-035), `tailwind.config.ts` (ISSUE-035),
  `next.config.ts` CSP, component code (budget failures are reported, not hand-tuned
  away in this issue), `package.json` scripts beyond an optional `perf:budget` entry.

## Detailed Technical Requirements
1. Baseline is measured on a **production build** (CI or a lab run outside the dev
   server — D18b forbids `next build` beside it); the method and environment are
   recorded so future numbers are comparable.
2. Budgets set with headroom (indicative: landing LCP ≤2.5s on a throttled profile;
   per-route first-load JS ceiling for landing + dashboard); exact values land in the
   config file with rationale in `docs/perf-baseline.md`.
3. CI job fails on budget regression: first-load JS from the build summary is the
   deterministic gate; lab metrics gate when the browser job exists. A deliberately
   lowered budget must turn the job red (negative test).
4. Image/font audit recorded in the baseline doc: no oversized unoptimized images
   (`next/image` + sharp are available — adoption itself is ISSUE-035); font weights
   subset to what's used (flag for 035 if not).
5. Coordinate with ISSUE-035: its `next/font` fix removes the render-blocking stylesheet
   and the lint warning; re-baseline after it lands if ordering requires.

## Implementation Constraints
- Sandbox rules (D18b): never `next build` beside the dev server; baseline + budget
  checks execute in CI (ISSUE-004) — sandbox verification is limited to script/config
  linting and unit-level dry runs (`bun -e`).
- Out of scope: server latency budgets (ISSUE-019 traces), widget.js size (ISSUE-025),
  real-user monitoring, font/image migration (ISSUE-035).

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
rg -n "budget" scripts/ .github/workflows/ci.yml        # script + job wired
bun -e 'const b=require("./perf-budgets.json"); console.log(Object.keys(b))'   # config parses (path per implementation)
rg -n "no-page-custom-font" eslint.config.mjs src/app/layout.tsx   # warning still 035's to fix
# CI evidence: green budget job on PR; red run with deliberately lowered budget (paste both)
```

## Acceptance Criteria
- [ ] `docs/perf-baseline.md` records LCP/INP/CLS + per-route JS transfer for landing
      and dashboard, with method + environment.
- [ ] Budgets config + checker script exist; CI job green on the PR and red on a
      deliberately lowered budget (both runs pasted).
- [ ] Image/font audit notes recorded; any 035 handoff items listed there.
- [ ] Budget-moving PRs must update `docs/perf-baseline.md` (rule stated in the doc).
- [ ] `bun run lint` 0 errors · `bun run typecheck` exit 0 · no component code churned.

## Context & Hints for AI Agents
- The build summary's per-route "First Load JS" is deterministic and CI-cheap — gate on
  it first; lab metrics are the second, flakier gate (allow tolerance bands).
- Keep the budget file human-editable with comments; a budget nobody can justify gets
  bypassed.
- Pitfall: measuring the dashboard requires auth — use the demo login
  (`demo@wasil.ai`, D10) in the lab procedure and record that step.
- Related: ISSUE-004 (CI build/browser jobs host the checks), ISSUE-035 (next/font,
  next/image, tailwind fix), ISSUE-025 (widget loader size), DECISIONS D2.
