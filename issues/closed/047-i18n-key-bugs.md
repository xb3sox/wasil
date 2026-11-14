---
name: "i18n key bugs: missing common.errorDesc + knowledge-view title namespace leakage"
id: "ISSUE-047"
labels: ["epic:product-quality", "epic:code-quality", "agent-ready", "production-grade", "priority:critical"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-047 (P0) — i18n key bugs: raw key shown to users + title namespace leakage

## Overview
Two small dict bugs found by the 2026-11 full-app audit. One shows a raw translation
key to end users in every load-error state; the other renders a title from the wrong
namespace.

## Current State & Identified Gap
1. `common.errorDesc` does not exist in any dict, but `src/components/shared/ui-bits.tsx:242`
   renders `{t("common.errorDesc")}` inside the shared `ErrRetry` block. `t()` falls back
   to the raw key, so users literally see "common.errorDesc" in 6 views:
   overview (233, 400), analytics (201), billing (133, 274), channels (150), knowledge (67),
   SourceManager errorState. Dicts have `me.errorDesc` and `common.error` only.
2. `src/components/app/knowledge/knowledge-view.tsx:49` renders the page title via
   `t("agents.kvTitle")` — knowledge view pulling from the *agents* namespace.

## Target Files & Path Scope
**Modify:**
- `src/lib/i18n/dicts/core.ts` — add `common.errorDesc` (AR + EN, in sync).
- `src/components/app/knowledge/knowledge-view.tsx` — use a proper key
  (`knowledge.viewTitle` or `agents.kvTitle` aliased deliberately; prefer a `knowledge.*` key).
**Do Not Modify:** `ui-bits.tsx` (key name stays `common.errorDesc`), any other view.

## Implementation Constraints
- i18n dict discipline: keys never renamed; AR + EN added together; no new nested
  restructures. Copy: short generic retry guidance (match tone of `me.errorDesc`).
- Minimal diff.

## Agent Self-Verification Commands
```bash
rg -n "errorDesc" src/lib/i18n/dicts/core.ts src/components/shared/ui-bits.tsx
rg -n "kvTitle" src/components/app/knowledge/knowledge-view.tsx src/lib/i18n/dicts/
bun run lint && bun run typecheck && bun run test
```

## Acceptance Criteria
- [x] `common.errorDesc` exists in AR + EN; ErrRetry renders real copy in both languages.
- [x] knowledge-view title resolves from a `knowledge.*` key; `agents.kvTitle` either
      migrated (key moved per discipline: add new, keep old if still referenced elsewhere
      — verify with grep) or kept with an explicit comment.
- [x] lint/typecheck/test green.

## Context & Hints for AI Agents
- Do-not-regress invariant: dict keys never renamed; AR + EN in sync. This issue ADDS keys
  only. Verified by the audit: 1,205 keys parity holds today — keep it that way.

## Execution record (2026-11-07)
- `common.errorDesc` added to `core.ts` common blocks (AR + EN; same copy as `me.errorDesc`).
- New top-level `knowledge` namespace in `agents.ts` (module owns knowledge per header
  comment); `kvTitle`/`kvSubtitle` removed — grep-verified sole consumer was
  knowledge-view; `kvLoading/kvEmptyTitle/kvEmptyDesc` kept (still referenced).
- Verified: typecheck 0 · lint 0 errors (5 known warnings) · 139 tests + 2 todo.
