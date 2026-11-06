# 011 — SECURITY.md + dependency scanning (Dependabot)

| | |
|---|---|
| **Epic** | EP3 — Security hardening |
| **Labels** | `security` `ci` `docs` |
| **Priority** | P1 |
| **Estimate** | S |
| **Depends on** | — |

## Problem
There is no SECURITY.md: no disclosure contact, no response SLA, no scope
statement — well-intentioned reports land in public issues or nowhere. Dependency
advisories are not checked anywhere, so CVEs surface only by accident.

## Context
- GitHub-native repo; `bun.lock` is the lockfile; no `.github/dependabot.yml` today
- Report-only stance first: advisories must be visible before they can gate merges
- Issue 003 owns issue templates/labels/CODEOWNERS — keep the two efforts apart

## Acceptance criteria
- [ ] `SECURITY.md` at repo root: disclosure contact, response SLA (e.g. ack ≤72h, fix targets per severity), supported versions, in/out of scope
- [ ] `.github/dependabot.yml`: `bun` ecosystem weekly (root), plus `github-actions` / `docker` ecosystems where manifests exist
- [ ] Advisory check CI job, report-only: runs and publishes findings but does not fail the build (gating becomes possible once triage exists)
- [ ] README links to SECURITY.md
- [ ] First Dependabot run validates the config (no config-error notices in repo Insights)

## Out of scope
- Auto-merge or mass lockfile bumps; SBOM generation; secret scanning (separate surface)

## Verification
- `bun run lint && bun run typecheck`
- CI run shows the advisory job green with report-only output — link in PR
- After merge: Dependabot tab shows no config errors and scheduled weekly runs

## References
- README.md, `.github/` layout, issue 003 (repo process), issue 007 (Definition of Done)
