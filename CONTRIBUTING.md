# Contributing to Wasil AI (واصل AI)

Arabic-first AI customer-service platform. Before your first contribution, read
[`AGENTS.md`](./AGENTS.md) — it covers the stack, commands, and the sandbox memory law
(`next build` beside the dev server = kernel OOM).

## Setup

```bash
bun install
cp .env.example .env          # then fill in what you need
bun run db:push && bun run db:seed
bun run dev                   # http://localhost:3000 — logs in dev.log
```

## Workflow

1. Pick (or file) a work item in [`issues/`](./issues/README.md) — read its
   `depends_on` and *Do Not Modify* scope first.
2. Branch from `main`: `feat/NNN-slug` or `fix/NNN-slug`.
3. Conventional commits: `feat|fix|docs|test|refactor|perf|chore|ci: <subject>`.
4. Before opening a PR — all green, no exceptions:

```bash
bun run test       # vitest regression suite (138+ tests)
bun run lint
bun run typecheck
```

5. Open the PR against `main`; the template reminds you of the checklist
   (including Arabic **and** English strings for user-facing copy).

## Pull requests

- Small, focused diffs. One logical change per PR.
- Describe *why*, not just *what*; link the issue file or GitHub issue.
- UI changes: include screenshots for both locales; respect the 44px touch-target
  and sticky-footer layout rules.

## Reporting bugs & suggesting features

- External reports: use the GitHub issue forms (`.github/ISSUE_TEMPLATE/`).
- Internal roadmap: the local tracker `issues/` — see its
  [`README.md`](./issues/README.md) for the filing workflow and sync rules.
- Security issues: **never** in public issues — see [`SECURITY.md`](./SECURITY.md).
