---
name: "SPA view error boundaries"
id: "ISSUE-037"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:medium"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-037 — SPA view error boundaries

## Overview
The whole product lives behind `/` as query-mirrored SPA views mounted by
`app-shell.tsx` (D2), and the ONLY React error boundary is the root
`src/app/error.tsx`. A crash inside any single view (inbox, settings, billing…)
unmounts the entire shell — sidebar, nav, and the user's place vanish behind a
full-page error. Outcome: a per-view boundary that isolates render crashes to
the content area with a retry, keeping navigation alive.

## Current State & Identified Gap
- `src/components/app/app-shell.tsx:725-740` mounts view components directly —
  no boundary between shell and mounted view (verified: no `componentDidCatch`
  anywhere in `src/components/`; only `src/app/error.tsx` +
  `global-error.tsx` exist as route-level boundaries).
- Root `error.tsx` is a client boundary for the whole route tree: correct for
  real route errors, wrong recovery UX for a contained SPA-view crash.
- SSE/chat streams are already disconnect-safe (`chat-engine.ts:698-729`) —
  this issue covers render crashes only, not network failures.

## Target Files & Path Scope
**Create:**
- `src/components/shared/view-error-boundary.tsx` — class component
  (`getDerivedStateFromError` + `componentDidCatch`), bilingual fallback copy
  (AR first) + retry (reset state) + reload actions; logs once per crash with
  the view name (console, or the ISSUE-018 logger if it has landed).
**Modify:**
- `src/components/app/app-shell.tsx` — wrap the mounted-view switch
  (`:725-740`) with the boundary; key it by view so navigation resets it.
**Do Not Modify:**
- `src/app/error.tsx`, `global-error.tsx`, `not-found.tsx` (route-level
  boundaries remain the last resort), `src/lib/store.ts` navigation logic, any
  view's internals, `chat-engine.ts` / SSE code.

## Detailed Technical Requirements
1. Reset on navigation: `key={view}` (plus agentId/conversationId where the
   switch varies them) so a crash in one context never poisons the next view.
2. Fallback UI: centered, token-based styling, `role="alert"`, concise
   bilingual copy per the 475f2ea standard ("حدث خطأ في هذه الشاشة" /
   "This view hit an error") + retry + reload buttons; shell chrome (sidebar,
   org switcher, lang toggle) stays fully interactive — the boundary wraps
   ONLY the content region.
3. Logging: one entry per crash (view name + error message digest), no PII;
   if `NEXT_PUBLIC_SENTRY_DSN` is set, mirror the lazy-capture pattern of
   `src/app/error.tsx:31-39`.
4. Do not swallow errors views already handle inline (the `ErrRetry` pattern
   in `ui-bits.tsx` covers query failures) — the boundary catches render
   throws that currently reach the root boundary.
5. Minimal diff: one new component + the wrapper in app-shell; no refactor of
   view components and no attempt to fix underlying crash causes here.

## Implementation Constraints
- i18n: static bilingual inline copy is acceptable (same pattern as
  `error.tsx`); if reading `wasil_lang`, do it synchronously via
  `document.cookie` — no hooks, the boundary must work even when a provider
  crashed.
- Class components remain the only reliable error-boundary mechanism — do not
  attempt a hook-based shim.
- Out of scope: route-level error handling, per-component boundaries, error
  reporting infra (ISSUE-019), lint/test rule changes.
- D18b: no `next build`; verify against the running dev server.

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
rg -n "componentDidCatch" src/components/shared/view-error-boundary.tsx
rg -c "ViewErrorBoundary" src/components/app/app-shell.tsx    # ≥1
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/  # 200
# browser (agent-browser): temporarily add `throw new Error("x")` inside one
# view body → fallback renders INSIDE the shell (sidebar visible, role=alert),
# retry + navigation still work; remove the throw, retry restores the view.
```

## Acceptance Criteria
- [x] A forced crash in any view shows the in-shell fallback (shell chrome
      usable), never the root error page.
- [x] Retry clears the fallback; navigating to another view resets it
      (`key`-based reset verified).
- [x] Bilingual fallback (AR + EN) verified by toggling `wasil_lang`; fallback
      has `role="alert"`.
- [x] Root `error.tsx` untouched and still reachable for true route errors.
- [x] `bun run lint` 0 errors · `bun run typecheck` exit 0 · health 200.

## Context & Hints for AI Agents
- The mounting site is one switch-like block in `app-shell.tsx` — wrap the
  whole block once, not each view individually.
- `getDerivedStateFromError` returns `{ hasError: true }`;
  `componentDidCatch(error, info)` is where logging goes — do not call
  `setState` from it during render flows.
- Pitfall: boundary keyed only by `view` will NOT reset between two different
  agents/conversations inside the same view — include the store's context ids
  in the key.
- Related: ISSUE-023 (a11y of the fallback: `role="alert"` + focus),
  ISSUE-018 (logger, optional), ISSUE-031 (add a boundary unit test when the
  suite exists), D2 (SPA shell — this issue exists because of it).

## Execution Notes (2026-11-06)
- `view-error-boundary.tsx`: class boundary (getDerivedStateFromError +
  componentDidCatch), sync `wasil_lang` cookie read (works even if the I18n
  provider crashed), inline AR-first bilingual copy, role="alert" fallback with
  retry + reload, one console.error per crash (view name + 200-char message
  digest, no PII) + optional Sentry lazy-capture mirroring error.tsx.
- app-shell: boundary wraps the whole mounted-view switch ONCE (per hint),
  keyed `${view}:${agentId}:${conversationId}` — context ids included per the
  pitfall note; only additions are the import, one store selector, the key.
- Browser-verified end-to-end with a temporary throw in HelpView:
  fallback renders INSIDE the shell (sidebar/nav/lang toggle alive, never the
  root error page) → navigation to overview resets it (key-based) → retry with
  the crash still active re-arms the fallback (correct) → probe removed →
  retry restores the view fully. EN fallback verified via wasil_lang=en cookie
  (role=alert shows "This view hit an error"); restored to ar afterwards.
- Root error.tsx untouched. Probe fully removed (rg: 0 hits).
- Verified: `bun run test` 139 passed + 2 todo · `bun run typecheck` 0 errors ·
  `bun run lint` 0 errors / 34 warnings (33 documented + the boundary's crash
  logger, which matches the ISSUE-032 no-console allowance pattern) · health 200.
