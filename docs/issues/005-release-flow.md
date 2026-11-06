# 005 — Release flow: tags, changelog, Docker image publish

| | |
|---|---|
| **Epic** | EP1 — Repo & process (GitHub-friendliness) |
| **Labels** | `infra` |
| **Priority** | P2 |
| **Estimate** | M |
| **Depends on** | 002 |

## Problem
The repo builds a production image by hand: `Dockerfile` (Next.js standalone +
Bun runtime) exists and `package.json` is `wasil-ai 1.0.0`, but there is no
release workflow, no `CHANGELOG.md`, and no documented version-bump discipline.
Deploys are unrepeatable and untraceable to a tagged state.

## Context
- `Dockerfile`: multi-stage `oven/bun:1`, copies `.next/standalone`, keeps the
  Prisma SQLite engine reachable — build locally proven, never published
- `bun run build` produces standalone output (`next build` + static/public copy)
- Conventional commits (issue 002) are the changelog source — this issue is
  blocked until that convention is adopted
- No `origin` remote yet; registry choice should default to GHCR

## Acceptance criteria
- [ ] Release workflow `.github/workflows/release.yml`: triggered on
      `vX.Y.Z` tags → docker build → push to GHCR, tagged `X.Y.Z`, `X.Y`, and `sha`
- [ ] `CHANGELOG.md` generated from conventional commits (Keep a Changelog
      format; generated on tag push, committed or attached to the release)
- [ ] GitHub Release created per tag with changelog notes + image digest
- [ ] Version-bump discipline documented in CONTRIBUTING.md: bump
      `package.json` version in the release PR, tag `v<version>` after merge
- [ ] Image smoke-check: `docker run` boots, `/api/health` returns 2xx

## Out of scope
- Deployment targets/server provisioning (issues 016, 021)
- SBOM/signing/provenance attestations (add later if a distribution partner asks)

## Verification
- Push a throwaway tag `v0.0.0-test` → workflow builds, pushes to GHCR, creates a Release
- `docker run -p 3000:3000 <image> && curl -sf localhost:3000/api/health` → 2xx
- `CHANGELOG.md` exists with entries parsed from `type:` commit prefixes

## References
- `Dockerfile`, `package.json` (`wasil-ai` `1.0.0`, `build`/`start` scripts)
- docs/issues/002 (commit convention), README "Production deployment (Docker)"
