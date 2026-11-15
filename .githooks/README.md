# .githooks — pre-commit verification gate

The hook runs `bun run verify` (ESLint → `tsc --noEmit` → vitest regression suite,
~30s measured) before every commit. It is the automated floor of the Definition of
Done (`docs/definition-of-done.md`); targeted browser checks and issue/CHANGELOG
protocol stay manual gates.

## Install (one-time per clone — `core.hooksPath` is local git config, not versioned)

```sh
git config core.hooksPath .githooks
```

## Escape hatch (rare, audited)

```sh
git commit --no-verify   # ONLY when the toolchain cannot run; state why in the message
```

## Rollback / disable

```sh
git config --unset core.hooksPath
```

Removing or weakening the gate itself is a constitution change → ADR required
(`docs/decisions/DECISIONS.md`, `docs/constitution.md` §Amendments).
