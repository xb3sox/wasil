---
name: "Restore type/lint strictness (noImplicitAny, rules)"
id: "ISSUE-032"
labels: ["epic:code-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-031"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-032 — Restore type/lint strictness (noImplicitAny, rules)

## Overview
Lint exits 0 only because ~25 safety rules are disabled
(`eslint.config.mjs:10-44`), and `tsconfig.json:13` sets `noImplicitAny:false`,
hollowing out `strict:true` (`:11`). Meanwhile the real `:any` density is just 1
(`ai-provider.ts:22`) and `tsc` already exits 0 — the codebase is far stricter
than its config admits. This issue re-enables the guards in stages and fixes the
small fallout, making regressions loud for future agents. Runs **after**
ISSUE-031 so the test suite catches any behavior drift during the tightening.

## Current State & Identified Gap
- `eslint.config.mjs:10-44` disables, among others: `@typescript-eslint/
  no-explicit-any`, `no-unused-vars`, `no-console`, `react-hooks/exhaustive-deps`,
  `@next/next/no-img-element`, `prefer-const`, `no-debugger`, `no-empty`.
- `tsconfig.json`: `strict:true` but `noImplicitAny:false` (`:13`) — implicit
  anys compile silently today.
- ~30 `console.*` sites in `src/`; some are legitimate server logging (the
  ISSUE-018 structured logger will formalize them — do not pre-empt it here).
- Gap: nothing flags new `any`, unused vars, stray `console`, or bad hook deps.

## Target Files & Path Scope
**Create:** none.
**Modify:**
- `tsconfig.json` — `noImplicitAny:true`.
- `eslint.config.mjs` — staged re-enables (see Requirements; use per-glob
  overrides for `src/lib/server/**` vs the rest).
- Source files with new hits — **minimal** type annotations/fixes only.
**Do Not Modify:**
- Working behavior of any module, the eslint `ignores` list, next core configs,
  `scripts/*`, any file solely for style preference (no mass refactors).

## Detailed Technical Requirements
1. Flip `noImplicitAny:true` first; fix fallout — expected small (real `:any`
   density is 1; implicit anys mostly function params). Behavior must not change.
2. Re-enable in stages, committing between stages so failures stay bisectable:
   a. `no-unused-vars` (warn → error after cleanup);
   b. `@typescript-eslint/no-explicit-any` — **error** for `src/lib/server/**`,
      warn elsewhere (one real hit exists today);
   c. `no-console` — warn, with per-file/per-line allowance for the server logger
      paths and `src/instrumentation.ts` boot logs;
   d. `react-hooks/exhaustive-deps` — warn; fix only unambiguous deps arrays.
3. Every warning you leave behind must have a documented reason (inline
   eslint-disable with justification), never a silent rule-off.
4. Verify no behavior change at each stage: `bun test` green (ISSUE-031 suite),
   health 200.

## Implementation Constraints
- Minimal diffs: type annotations only where the compiler demands; no API
  reshaping, no "while I'm here" refactors, no prettier/reformatting.
- Out of scope: new lint plugins, import sorting, formatting policy, renaming
  keys/exports, client `any` cleanup beyond warnings.
- Sandbox rules: no `next build` beside the dev server (D18b); no restarts.

## Agent Self-Verification Commands
```bash
bun run typecheck                 # exit 0 with noImplicitAny:true
bun run lint                      # 0 errors; only justified staged warnings
bun test                          # ISSUE-031 suite green (no regressions)
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/health   # 200
git diff --stat                   # config + small annotations only
```

## Acceptance Criteria
- [ ] `tsconfig.json` has `noImplicitAny:true`; `tsc --noEmit` exits 0.
- [ ] `no-unused-vars` at error; `no-explicit-any` error in `src/lib/server/**`;
      `no-console` + `exhaustive-deps` at warn with documented allowances.
- [ ] `bun run lint` exits 0 (staged warnings allowed, each justified inline).
- [ ] `bun test` green — no behavior change from the tightening.
- [ ] No mass refactors: diff limited to configs + minimal annotations.

## Context & Hints for AI Agents
- Order matters: 031's tests before this, stages before fixes. If a stage
  explodes, stop and report rather than bulk-`any`-ing the codebase.
- The `src/lib/server/**` error tier for `no-explicit-any` is deliberate: that's
  where tenant security lives; types there are load-bearing.
- Known next-step hooks: ISSUE-035 will re-enable `@next/next/no-img-element`
  naturally by doing its asset work — leave that rule off here to avoid overlap.
- Related: ISSUE-031 (prerequisite), ISSUE-018 (console formalization),
  ISSUE-036 (gate asserts strictness landed).
