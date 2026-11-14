---
name: "Repo hygiene — split the four oversized view/section files"
id: "ISSUE-087"
labels: ["epic:engineering", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-087 — Repo hygiene: split the four oversized view/section files

## Overview

User directive: "start with clean up the repo and keep it concise and clear
and clean and fix the massive files issues." Four files had grown far beyond
the ~800-line working threshold through successive feature waves:

| File | Before | After |
|---|---|---|
| `src/components/app/settings/settings-view.tsx` | 1979 | 58 (shell) + 6 tab files (88–603) |
| `src/components/app/agents/agent-detail.tsx` | 1928 | 411 (container) + 5 tab files (83–508) + `custom-actions.ts` (121, pure TS) |
| `src/components/app/inbox/inbox-view.tsx` | 1199 | 408 (orchestrator) + 5 pane files (31–403) |
| `src/components/marketing/sections.tsx` | 935 | deleted → `marketing/sections/` 12 files (50–132 + shared 79) |

## Method

1. Parallel Explore agents mapped each file (symbol table with exact line
   ranges, consumers, circular-dependency risk) before any edit.
2. General-purpose agents executed the splits as **verbatim extractions**
   (sed line-range copies diffed against the originals), then pruned imports
   per file. No logic, copy, or visual change.
3. Split boundaries follow each domain (settings → 6 tabs; agent-detail →
   5 tabs + pure model module; inbox → orchestrator keeps ALL state/queries/
   mutations/deep-link logic, panes purely presentational; marketing → one
   file per landing section + `shared.tsx` for the tile/reveal grammar).

## Key invariants preserved

- Zero-prop contracts kept: `app-shell.tsx` dynamic import of SettingsView,
  static import of AgentDetail/InboxView — untouched, no props added.
- `WorkspaceTab key={activeOrg?.id}` stale-org reset, settings-dirty store
  coupling, agent dirty-tab guard, inbox deep-link consume-once + selectedIdRef
  race guards, `MessageScrollerProvider key=`, `["appointments","inbox",id]`
  query-key namespacing — all stay exactly where they were.
- agent-detail: dropped only the vestigial local type aliases
  (`CustomAction`, `CustomActionMethod`, `WidgetConfigEx`, `AgentActionsEx`)
  after verifying `@/lib/types` supersedes them — 16 cast sites mechanically
  swapped; behavior-identical.
- No barrel files introduced; named exports only; one-way layering
  (view → tab files → shared/lib), no cycles.

## Verification

- `bunx tsc --noEmit` — clean (re-run after every split, 4×).
- `bun run lint` — 0 errors (7 pre-existing warnings in untouched files).
- `bun run test` — 289 tests / 32 files pass.
- grep-audited importers: only `app-shell.tsx` (app views) and
  `landing.tsx` + `site-header.tsx` (marketing) — all updated or unchanged.
- Largest file in the repo is now 763 lines (`agent-wizard.tsx`, pre-existing).

## Result

- No file over 800 lines. Every landing section, settings tab, agent tab and
  inbox pane is now an independently discoverable, single-responsibility file
  matching the folder conventions that already existed (`agents/`, `help/`).
