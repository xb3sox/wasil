---
name: "Release flow: tags, changelog, GHCR"
id: "ISSUE-005"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:medium"]
depends_on: ["ISSUE-002"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-005 — Release flow: tags, changelog, GHCR

## Overview
The repo builds a production image by hand: the `Dockerfile` works, but there is no
release workflow, no `CHANGELOG.md`, no documented version-bump discipline — deploys are
unrepeatable and untraceable to a tagged state. Outcome: pushing a `vX.Y.Z` tag builds and
publishes the image to GHCR, generates the changelog, and creates a GitHub Release.

## Current State & Identified Gap
- `Dockerfile` verified: multi-stage `oven/bun:1`, copies `.next/standalone`, keeps the
  Prisma SQLite engine reachable; build locally proven, never published.
- `package.json` = `wasil-ai@1.0.0` (`build` produces standalone output); no
  `.github/workflows/release.yml`, no `CHANGELOG.md` (verified).
- Changelog needs readable history — blocked on ISSUE-002's conventional-commit adoption.
- Dockerfile gaps — runs as root, no HEALTHCHECK, `prisma db push --accept-data-loss` on
  every boot (`Dockerfile:31`) — belong to ISSUE-034; reference it, don't duplicate.

## Target Files & Path Scope
**Create:**
- `.github/workflows/release.yml` — tag-triggered GHCR build+push + image smoke.
- `CHANGELOG.md` — Keep a Changelog format, generated from `type:` commit subjects.
**Modify:**
- `CONTRIBUTING.md` — add the version-bump discipline section (file created by ISSUE-002).
**Do Not Modify:**
- `Dockerfile` (ISSUE-034 owns hardening), `package.json` scripts, `ci.yml`,
  any `src/` code, `next.config.ts`.

## Detailed Technical Requirements
1. `release.yml` triggers on tag push `v*.*.*` only; `permissions: packages: write, contents: write`.
2. Jobs: docker build (existing Dockerfile) → image smoke: run the container and
   `curl /api/health` must return 2xx → push to GHCR tagged `X.Y.Z`, `X.Y`, and the full
   `sha` → create a GitHub Release with changelog notes + image digest.
3. Changelog generation: group conventional-commit subjects into Keep a Changelog sections
   (feat/fix/…); generated on tag push, committed or attached to the release.
4. Bump discipline in CONTRIBUTING.md: bump `package.json` version in the release PR,
   merge, then tag `v<version>` on main — one paragraph, one example.
5. No `origin` remote yet (verified) — registry defaults to GHCR; the workflow activates
   when the remote lands.

## Implementation Constraints
- Validate with a throwaway tag `v0.0.0-test`; delete it after a green run.
- Out of scope: deployment targets/server provisioning (ISSUE-016/021), SBOM/signing/
  provenance attestations, Dockerfile hardening (ISSUE-034), live PSP/ZATCA gating (EP7).

## Agent Self-Verification Commands
```bash
ls .github/workflows/release.yml CHANGELOG.md
grep -n "v\\*\\.\\*\\.\\*" .github/workflows/release.yml   # tag trigger present
grep -n "api/health" .github/workflows/release.yml          # image smoke present
grep -n -i "ghcr" .github/workflows/release.yml             # registry target present
grep -n -i "version" CONTRIBUTING.md | head -3              # bump discipline written
bun run lint && bun run typecheck                           # repo stays clean
# Live validation requires the GitHub remote: push tag v0.0.0-test → green run → delete.
```

## Acceptance Criteria
- [ ] `release.yml` triggers on `vX.Y.Z` tags and builds with the existing Dockerfile.
- [ ] Image pushed to GHCR with `X.Y.Z`, `X.Y`, and `sha` tags.
- [ ] Image smoke: container boots, `/api/health` returns 2xx (step log proves it).
- [ ] `CHANGELOG.md` exists with entries parsed from `type:` prefixes (Keep a Changelog).
- [ ] CONTRIBUTING.md documents bump-then-tag discipline.
- [ ] Smoke proven once via a throwaway tag — or the PR documents it as blocked on the
      remote with the workflow YAML reviewed line-by-line.

## Context & Hints for AI Agents
- `/api/health` probes the DB; inside the container SQLite must sit on the `/app/data`
  volume (`Dockerfile` already declares it) — mount a throwaway file in the smoke step.
  Do not depend on ISSUE-034's fixes to pass.
- Keep release.yml separate from ci.yml; no shared composite actions yet (YAGNI).
- Related: ISSUE-002 (commit convention — open dependency), ISSUE-004 (build-env
  precedent), ISSUE-034 (container hardening), ISSUE-036 (final gate).
