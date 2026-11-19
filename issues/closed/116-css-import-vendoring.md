---
name: "Hotfix: vendor shadcn/tailwind.css — ISSUE-115 dep purge broke every page (500)"
id: "ISSUE-116"
labels: ["epic:housekeeping", "hotfix", "production-grade", "priority:critical"]
depends_on: ["ISSUE-115"]
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-116 — Vendor `shadcn/tailwind.css` (ISSUE-115 regression)

> **Status: CLOSED** — user reported blank preview. Root cause: ISSUE-115's
> dependency purge removed `shadcn` from `package.json` as "verified-unused"
> (the CLI is invoked via `bunx`), but the dead-code auditor's import-graph
> pass only resolved JS/TS imports and missed the **CSS** `@import
> "shadcn/tailwind.css"` in `globals.css:5` (added by ISSUE-103's
> `shadcn apply`). Turbopack's warm dev cache kept serving the previously
> compiled CSS, so ISSUE-115's browser QA passed — the breakage surfaced only
> on the next cold dev-server start: `Can't resolve 'shadcn/tailwind.css'` →
    every route 500 → blank white page.

## Fix

- **Vendored** `shadcn@4.23.0` `dist/tailwind.css` (the exact purged version,
  zero drift) to `src/styles/shadcn-base.css` with a provenance header
  (origin, why vendored, upgrade path).
- `globals.css` now imports the local file: `@import "../styles/shadcn-base.css"`.
- Vendoring beats re-adding the dep: the `shadcn` package is a heavyweight
  CLI (30+ transitive deps: babel, ts-morph, execa, MCP server) whose only
  artifact we consume is this one CSS file — now tracked in git and immune
  to node_modules reinstalls. This is the deterministic-over-runtime choice
  the constitution's trust pyramid mandates.

## Verification

- `GET /` → 200 (was 500); compiled CSS contains the vendored surface
  (accordion keyframes, `data-*` custom variants — 168 source usages,
  `shimmer*`/`scroll-fade*`/`no-scrollbar` utilities).
- `bun run verify` → 392 passed / 2 todo = baseline; `i18n:check` →
  1662 = 1662; `tracker:verify` → PASS.
- Browser (agent-browser): AR + EN render, 14 sections, computed styles
  confirm brand background + IBM Plex Sans Arabic + RTL, zero page errors,
  zero console errors. Evidence: `audit/issue-116-landing-{ar-1440,ar-768,
  ar-375,en-1440}.png`.

## Lesson (recorded for future audits)

Import-graph dead-code audits must cover **all import surfaces** — TS/JS
`import`, CSS `@import`/`@tailwind`, `next.config` references — before
declaring a dependency unused. ISSUE-115's purge claim "shadcn CLI invoked
via bunx — not a runtime dep" was true for JS and false for CSS. A
`bun install && cold-restart dev server` smoke belongs in the dep-purge
checklist (warm-cache QA masked the breakage).
