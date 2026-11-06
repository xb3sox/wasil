<!-- PR title follows conventional commits: feat(scope): … / fix(scope): … -->

## What & why

<!-- Link the work item: issues/open/NNN-slug.md (local tracker) or #NNN (GitHub). -->

## Type

- [ ] `feat` — [ ] `fix` — [ ] `docs` — [ ] `test` — [ ] `refactor` — [ ] `perf` — [ ] `chore` — [ ] `ci`

## Verification (all green before merge)

- [ ] `bun run test` — regression suite passes (138+ tests)
- [ ] `bun run lint`
- [ ] `bun run typecheck`
- [ ] No `next build` was run while the dev server was up (sandbox law, DECISIONS D18b)
- [ ] User-facing strings added in **both** Arabic and English dicts (`src/lib/i18n/`)

## Notes for reviewers

<!-- Screenshots/GIFs for UI changes; anything reviewers must double-check. -->
