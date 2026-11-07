---
name: "Refresh shadcn kit to current registry; add new primitives"
id: "ISSUE-040"
labels: ["epic:product-quality", "agent-ready", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-040 — CLOSED 2026-11-06. 6 primitives added (field, input-group, item, kbd, empty, spinner); 10 components refreshed (button incl. class-bug fix, card→kept-local, badge, skeleton, avatar, separator, label, alert→kept-local, input, textarea, tabs, alert-dialog); 4 RTL-customized files restored (dropdown-menu, select, sheet, dialog) + corrupted `data-ighlighted]:` selectors fixed to `data-highlighted:`; badge success/warning variants re-added; `cn`/`radix-ui` stray deps removed; registry-internal imports rewritten to @/components/ui. Verified: typecheck 0 / lint 0+1 / 138 tests / browser RTL pass.

# ISSUE-040 — Refresh shadcn kit to current registry; add new primitives

## Overview
The installed `src/components/ui` kit is the older new-york generation. Upstream (verified
via `bunx shadcn add --dry-run`) fixes real bugs, adds `aria-invalid` states, icon-sizing
CSS and `data-icon` support. Outcome: current kit + the new primitives the skill's
patterns require (Field, InputGroup, Spinner, Empty, Item, Kbd).

## Current State & Identified Gap
- `button.tsx` has a corrupted class: `dark:border-inputdark:hover:bg-input/50` (missing
  space) — fixed upstream.
- Upstream files use the unified `radix-ui` package import; keep repo convention
  `cn` from `@/lib/utils` (rewrite `from "cn"` imports after add).
- Missing primitives: `field`, `input-group`, `spinner`, `empty`, `item`, `kbd`.
- `components.json` lacks explicit `"base": "radix"`.

## Target Files & Path Scope
- Modify: `src/components/ui/*` (smart-merge refresh), `package.json`, `bun.lock`,
  `components.json`.
- Create: `src/components/ui/{field,input-group,spinner,empty,item,kbd}.tsx`.
- Do Not Modify: any file under `src/components/app/`, `src/components/shared/`,
  `src/lib/`, `tests/`.

## Detailed Technical Requirements
1. Add new primitives first: `bunx --bun shadcn@latest add field input-group spinner
   empty item kbd` — zero overwrite risk.
2. Refresh existing components one batch at a time; review each with `--diff` before
   applying. Never blind `--overwrite` RTL-aware customizations (`ps-`, `pe-`, `start-`,
   `end-`) — preserve them.
3. After each add, rewrite `from "cn"` → `from "@/lib/utils"`; ensure unified
   `radix-ui` dep is installed; remove unused legacy deps only if no importer remains.
4. Explicit `"base": "radix"` in `components.json`.

## Implementation Constraints
- Dev server is running: watch `dev.log` after batches (Turbopack recompiles).
- Sandbox law: never `next build` beside dev (DECISIONS D18b).

## Agent Self-Verification Commands
- `bun run typecheck` · `bun run lint` · `bun run test` (138 green)
- `bunx --bun shadcn@latest info --json` lists refreshed components.

## Acceptance Criteria
- [x] 6 new primitives installed; no duplicate/legacy leftovers.
- [x] Button outline-variant class bug gone.
- [x] API-compatible: all existing app imports compile unchanged.
- [x] 138 tests green; typecheck/lint clean.

## Context & Hints for AI Agents
- Do the highest-traffic components first: button, card, badge, dialog, sheet, tabs,
  input, select, dropdown-menu, avatar, skeleton, sonner, alert.
- If a diff would clobber RTL customizations, apply manually instead of overwrite.
