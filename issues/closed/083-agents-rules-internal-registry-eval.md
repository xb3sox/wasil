---
name: "Mission section 6 — AGENTS.md rule consolidation + internal registry evaluation (D25)"
id: "ISSUE-083"
labels: ["epic:design-system", "agent-ready", "priority:medium"]
depends_on: ["ISSUE-082"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-083 — Mission section 6 — AGENTS.md rule consolidation + internal registry evaluation

## Overview

Section 6 of the shadcn optimization mission: (a) consolidate the rules the
landing recreation turns (078–082) established into AGENTS.md so future agent
sessions inherit them; (b) evaluate an internal shadcn registry — with real
CLI experiments, not opinions — and record the decision as ADR D25.

## (a) AGENTS.md consolidation (all changes factual, no policy invented)

- **Sandbox law rewritten to today's operating contract**: :3000 is the
  watchdog-supervised dev server (`bun run dev`); `bun run build` is banned in
  this sandbox (D18b OOM incident chain); the D23 coordinated publish flow is
  platform-triggered only. (The old text described the earlier
  production-artifact-serving phase and contradicted current reality.)
- **Registry-block adoption protocol** (078/080/082 evidence): `search` + `view`
  before adopting; reject-and-report paywalled items; reject hardcoded-EN,
  dark-locked, brand-off, or new-dependency-for-one-effect blocks; vendored
  blocks must swap imports to existing deps, take color from tokens, carry a
  provenance header, be aria-hidden decorations, and double-guard reduced
  motion (CSS blanket + React gate).
- **Motion law** (082): one authored motion moment per surface; fragile
  decorative effects get removed, not repaired.
- **UI gates** updated: browser E2E against :3000 (dev server, no rebuild
  clause) + one impeccable-detector run per UI task.
- Issue counter corrected (was stale at ISSUE-077) → next free **ISSUE-084**;
  ADR pointer D1–D25.

## (b) Internal registry evaluation → ADR D25 (adopted minimal)

CLI experiments (throwaway projects, stock CLI v4.22):

1. **Path-only items are broken for reuse**: file paths resolve against the
   *consumer* cwd — self-referential in-repo; on missing paths the CLI exits
   green with "No files updated" (silent failure trap).
2. **Inline-`content` items are fully portable offline**: component lands at
   target path, `registryDependencies: ["utils"]` auto-installs the cn util,
   declared npm deps (framer-motion) install — verified end-to-end for both
   catalog items.
3. **Decision (D25, refining D24 not overturning it):** no registry *project*
   (no server/namespace/CI — D24's trigger unchanged); adopt a **minimal
   generator** instead: `registry/build.ts` emits `registry/dist/*.json` from
   the live component sources (inline content → drift impossible by
   construction; the upstream @magicui JSON corruption that forced ISSUE-078's
   manual vendoring is the drift cautionary tale). Catalog: `wasil-marquee`,
   `wasil-animated-grid-pattern` (the two provenance-carrying vendored blocks).

## Constraints

- Zero new dependencies; zero runtime footprint (build-time script only).
- dist JSONs are generated artifacts — single source stays the component file.
- Do not modify: cataloged component sources beyond what the generator reads.

## Verification (all executed)

- `bun registry/build.ts` — 2 items emitted (1927b + 5080b content).
- Fresh throwaway project consumed both dist JSONs via
  `bunx shadcn@latest add` — files created, utils + framer-motion resolved,
  `docs` fields surfaced by the CLI.
- `bunx tsc --noEmit` exit 0 · `bun run lint` 0 errors, 7 warnings — the 2
  new ones are the same `no-console` class `scripts/seed.ts` already carries
  (build scripts print by design; repo convention is to leave them) ·
  `bun run test` 275/275 (29 files).
- `bun registry/build.ts` re-run idempotent (byte-identical output).
