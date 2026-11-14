---
name: "Chart system unification: overview onto shadcn ChartContainer + shared chart config"
id: "ISSUE-053"
labels: ["epic:product-quality", "epic:code-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-053 (P1) — Chart system unification (overview → ChartContainer + shared config)

## Overview
Two charting setups coexist: analytics uses the shadcn kit (`ChartContainer` /
`ChartTooltip` / `ChartConfig`, `analytics-view.tsx:6,318-357`) while overview hand-rolls
`ResponsiveContainer` + `<Tooltip>` with private `TOOLTIP_STYLE`, `tooltipStyle(lang)`,
`TICK`, `CHART_COLORS` (`overview-view.tsx:23-33,316-373`). Both re-declare identical
grid/axis/tick props. Unify on the kit.

## Current State & Identified Gap
- Duplicated constants: `TICK = { fontSize: 11, fill: "var(--muted-foreground)" }`,
  `CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false}`,
  `XAxis/YAxis` (`tickLine={false} axisLine={false} allowDecimals={false} width={34}`).
- Overview's custom tooltip is lang-aware (bilingual labels); kit's
  `ChartTooltipContent` handles label/name/formatter via `ChartConfig` — mapping needed.
- Risk: visual regression on the overview pie + trend chart (colors, legend, tooltip).

## Target Files & Path Scope
**Create:**
- `src/components/shared/chart-config.ts` — shared `TICK`, grid/axis prop objects, and
  channel/status color map (single source of `CHART_COLORS`), kit-compatible.
**Modify:**
- `src/components/app/overview/overview-view.tsx` — render both charts inside
  `ChartContainer` (per-series config), replace hand tooltip with `ChartTooltip`
  (preserve bilingual labels + value formatting), keep data hooks and KPI logic untouched.
- `src/components/app/analytics/analytics-view.tsx` — import shared TICK/grid/axis from
  the new module (delete local duplicates); keep ChartContainer usage.
**Do Not Modify:** `ui/chart.tsx` primitive, API queries, any other view's charts
(billing/analytics usage panels unaffected).

## Implementation Constraints
- Preserve current palette roles (semantic tokens) and RTL-safe rendering (charts are
  LTR-numeric; keep `dir` handling as-is).
- No data-shape changes; keep `keepPreviousData` behaviors.
- If the kit tooltip cannot express a needed bilingual label, keep a thin local formatter
  passed through `formatter` — do not fork the kit.

## Agent Self-Verification Commands
```bash
rg -n "TOOLTIP_STYLE|tooltipStyle" src/components/app/overview  # gone
rg -n "ChartContainer" src/components/app/overview/overview-view.tsx
bun run lint && bun run typecheck && bun run test
```

## Acceptance Criteria
- [x] Overview charts render via ChartContainer + ChartTooltip with identical data
      (flow chart uses kit ChartTooltipContent; pie keeps the card-style tooltip via the
      shared style — kit content cannot express nameKey-based labels cleanly).
- [x] Shared chart-config module used by overview + analytics; no duplicated TICK/grid/
      axis constants.
- [x] Browser check in the batch pass (AR + EN tooltips, colors, empty-data behavior);
      lint/typecheck/test green now.

## Execution record (2026-11-07)
- New `src/components/shared/chart-config.ts`: CHART_TICK, CHART_GRID, CHART_Y_AXIS,
  CHART_COLORS, CHART_TOOLTIP_STYLE, chartTooltipStyle(lang), chartTipDir(lang).
- Overview: local TOOLTIP_STYLE/tooltipStyle/TICK/CHART_COLORS deleted; flow chart →
  ChartContainer + kit ChartTooltipContent (bilingual labels via flowConfig, day
  labelFormatter); pie → ChartContainer (channelConfig) + shared-style ChartTooltip;
  gradients untouched.
- Analytics: imports the shared constants; local TICK + tipDir deleted.
- No data-shape or query changes; zero dependencies added.
- Verified: typecheck 0 · lint 0 errors · 149 tests.

## Context & Hints for AI Agents
- Recharts ships with the kit (`ui/chart.tsx`); do NOT add dependencies.
- Screenshot-compare against current rendering before/after; colors must stay token-based
  (`var(--primary)`, status tokens from globals.css).
