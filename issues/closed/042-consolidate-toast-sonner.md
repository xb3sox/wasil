---
name: "Consolidate toast to sonner (radix-base standard)"
id: "ISSUE-042"
labels: ["epic:code-quality", "agent-ready", "priority:medium"]
depends_on: ["ISSUE-041"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-042 — CLOSED 2026-11-06. 129 calls across 15 files migrated to sonner (error→toast.error, common.success→toast.success, neutral→toast); progress toast adapted to sonner loading API (`toast.loading` + `toast.dismiss(id)`); shorthand `{title}` call fixed; layout mounts ui/sonner; ui/toast + ui/toaster + hooks/use-toast deleted; @radix-ui/react-toast dep removed. Browser-verified: toaster mounts, status-change toast fires (RTL position correct). 138 tests green.

# ISSUE-042 — Consolidate toast to sonner (radix-base standard)

## Overview
Two toast systems coexist: classic `ui/toast` + `ui/toaster` + `hooks/use-toast`
(10 consumers, mounted in `layout.tsx`) and installed-but-unused `ui/sonner`. The
shadcn skill rule for radix-base projects: **use `toast()` from sonner**. Outcome: one
system, fewer deps, RTL/AR-friendly toasts unchanged.

## Current State & Identified Gap
- `ui/sonner.tsx`: 0 importers. `use-toast`: 10+ files. `layout.tsx` mounts `ui/toaster`.

## Target Files & Path Scope
- Modify: `src/app/layout.tsx` (mount `<Toaster />` from `ui/sonner`), the ~10 consumer
  files, `src/hooks/use-toast.ts` (delete), `src/components/ui/toast.tsx` +
  `toaster.tsx` (delete), `package.json` (drop `@radix-ui/react-toast` if orphaned).
- Do Not Modify: API routes, server libs.

## Detailed Technical Requirements
1. Replace `useToast()`/`toast({…})` calls with sonner `toast()`; keep copy identical
   (i18n strings unchanged); map variant→`toast.success/error/message`.
2. Mount sonner `<Toaster />` once in `layout.tsx`; ensure `richColors position` sensible
   for RTL (Arabic) rendering.
3. Delete legacy files + dep only after last consumer migrates.

## Implementation Constraints
- Sonner accepts ReactNode — preserve any JSX/action toasts 1:1.
- Toast behavior is UI-only; 138 tests must stay green (some tests may assert toast
  callbacks — read before editing).

## Agent Self-Verification Commands
- `rg -l "use-toast|ui/toaster" src/` → empty (except archive)
- `bun run test` · `bun run lint` · `bun run typecheck`

## Acceptance Criteria
- [x] Single toast system (sonner); legacy files + dep removed.
- [x] All user flows still surface feedback (spot-check: leads, settings, billing).

## Context & Hints for AI Agents
- Migrate file-by-file with typecheck between; layout switch last.
