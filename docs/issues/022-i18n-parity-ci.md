# 022 — i18n AR/EN parity check in CI

| | |
|---|---|
| **Epic** | EP6 — Product quality |
| **Labels** | `ci` `quality` |
| **Priority** | P2 |
| **Estimate** | S |
| **Depends on** | — |

## Problem
~3700 lines of hand-edited AR+EN dictionary pairs in `src/lib/i18n/dicts/*.ts` (core,
marketing, agents, inbox, ops, platform, sharepage, wactions + `*fix` patches) drift
silently: `t(key)` falls back to Arabic (DECISIONS D11), so a missing EN key ships
invisible. Manual parity passes have caught gaps — nothing prevents regressions.

## Context
- Each dict module exports `{ ar: {...}, en: {...} }`, merged at runtime by
  `src/lib/i18n/index.tsx`
- Terminology standard: محادثة and وكيل — never دردشة/بوت (matches the 475f2ea copy pass)
- CI today is a single `verify` job in `.github/workflows/ci.yml` (lint, typecheck, build)

## Acceptance criteria
- [ ] `scripts/i18n-check.ts` imports every dict module, flattens the `ar`/`en` trees, and fails (exit 1) on missing or extra keys per namespace, printing `namespace:key` offenders
- [ ] Optional terminology ban-list warning for AR copy: دردشة / بوت flagged (warn by default, `--strict` to fail) — standard forms are محادثة / وكيل
- [ ] `package.json` gains an `i18n:check` script; CI (new job or step in `verify`) runs it and fails on missing keys
- [ ] First run made clean: any drift it finds in the current tree fixed in this issue

## Out of scope
- Key-type generation from dicts, locales beyond AR/EN, RTL/CSS tooling (issue 023), copy rewriting beyond parity fixes

## Verification
- `bun scripts/i18n-check.ts` → exit 0 on the current tree
- Temporarily delete one `en` key → exit 1 naming `namespace:key`; restore → exit 0
- `bun run i18n:check` works via package.json; CI job green on the PR
- `bun run lint && bun run typecheck`

## References
- `src/lib/i18n/dicts/*.ts`, `src/lib/i18n/index.tsx`, DECISIONS D11
- `.github/workflows/ci.yml`, copy-standard pass (commit 475f2ea), issue 026 (content must pass this check)
