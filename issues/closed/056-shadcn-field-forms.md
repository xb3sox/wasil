---
name: "shadcn Field/InputGroup forms modernization"
id: "ISSUE-056"
labels: ["epic:code-quality", "priority:high", "design-system"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-056 — Adopt shadcn `Field`/`FieldGroup`/`InputGroup` across forms

## Overview
shadcn's current best practice (skills/shadcn rules/forms.md) replaces raw
`div`+`Label` form layouts with `FieldGroup`/`Field`/`FieldLabel`/
`FieldDescription`, and input-adjacent buttons with `InputGroup`+`InputGroupAddon`.
8 app files still use raw label layouts; `field`/`input-group` are not installed.

## Scope
**Install:** `field`, `input-group` (via `bunx --bun shadcn@latest add`).
**Migrate (layout only — zero business-logic changes):**
settings-view, channels-view, agent-detail, source-manager, agent-wizard,
inbox-view, leads-view, auth-panel.
**Rules:** validation = `data-invalid` on Field + `aria-invalid` on control;
disabled = `data-disabled` + `disabled`; keep i18n keys + zod wiring identical.
**Do Not Modify:** route handlers, zod schemas, dict keys, `components/ui/*`
sources beyond what the CLI adds.

## Acceptance Criteria
- [x] `field` + `input-group` installed; no other ui sources hand-edited.
- [x] All 8 files compose forms via Field/FieldGroup; raw `div`+`htmlFor` label
      layouts gone from these files.
- [x] Validation/disabled semantics preserved (spot-checked).
- [x] lint 0 · typecheck 0 · tests 149+ green · browser spot-check AR+EN.

## Self-verification
```bash
bun run lint && bun run typecheck && bun run test
rg -n "FieldGroup" src/components/app | wc -l   # >0 across migrated files
agent-browser: open /chat/public-demo, /app/settings (AR+EN) — forms render, no console errors
```


## Execution record (2026-11-07)

- Branch `feat/issue-056-field-forms`. `field` + `input-group` installed from the
  official new-york registry JSON (CLI fetch times out in sandbox; registry JSON +
  alias rewrite `@/registry/new-york/ui/ → @/components/ui/` replicates the CLI's
  install; per skill workflow step 7 the added sources were read+verified — deps
  label/separator/button/input/textarea all present, no icon imports).
- Migration done by 4 parallel subagents (Task IDs 2-a…2-d), 2 files each:
  settings-view (21 Field + 4 FieldGroup), auth-panel (7 Field), agent-detail
  (25 Field; existing FieldGroup kept), agent-wizard (13 Field + 2 FieldGroup),
  source-manager (5 Field + 3 FieldGroup), channels-view (5 Field + 1 FieldGroup),
  leads-view (9 Field), inbox-view (4 Field incl. horizontal composer toggle).
  210 <Field> blocks total across the 8 files.
- Sanctioned deviations (agents reported): click-target Labels kept (radio cards,
  Switch/Checkbox rows, aria-labelledby groups); error paragraphs with wired
  `aria-describedby` ids kept as `<p role=alert>`; `<form>` elements kept (no
  element-type change); grid layouts preserved via FieldGroup className; agent-detail's
  local FieldError component untouched.
- Cleanup: junk `cn@0.5.2` dep removed from package.json (stray during install),
  bun.lock synced; eslint ignores += `.agents/**`, `skills-lock.json` (repo-pinned
  shadcn skill tooling, 3 no-console warnings silenced at source).
- Verification: lint 0 errors/0 warnings · typecheck exit 0 · tests 149/149 ·
  browser AR: login dialog Fields + settings workspace form render populated;
  EN toggle: same fields localize correctly; console 0 errors (fresh session;
  earlier 35 were stale accumulated HMR-overlay entries from the mid-edit window —
  dev.log has zero `api.ts:279` occurrences, root-caused, no product defect).
