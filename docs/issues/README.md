# docs/issues — Issue Backlog

One file = one GitHub issue. Files are numbered (`NNN-slug.md`) and grouped into epics.
When filing on GitHub, copy the file body into the issue, apply the labels from the
metadata table, and paste this folder's link in the description for context.

## Conventions

**File name:** `NNN-short-slug.md` — three digits, kebab-case.

**Metadata table** (top of every issue):

| Field | Values |
|---|---|
| Epic | `EP1`–`EP7` (see below) |
| Labels | `security` `hardening` `ci` `docs` `infra` `quality` `billing` `blocked` |
| Priority | `P0` production blocker / `P1` high / `P2` medium / `P3` nice-to-have |
| Estimate | `S` ≤2h · `M` ≤1d · `L` ≤3d · `XL` needs breakdown |
| Depends on | Issue numbers, or `—` |

**Issue template** (keep every issue ≤ 90 lines):

```md
# NNN — Title

| | |
|---|---|
| **Epic** | EPx — Name |
| **Labels** | `...` |
| **Priority** | Px |
| **Estimate** | S/M/L/XL |
| **Depends on** | — |

## Problem
2–4 lines. Evidence with file paths / DECISIONS refs.

## Context
- files, constraints, related decisions

## Acceptance criteria
- [ ] observable, checkable outcomes

## Out of scope
- explicit non-goals

## Verification
- exact commands / steps to prove it

## References
- files, DECISIONS entries
```

## Epics

| Epic | Theme | Issues |
|---|---|---|
| EP1 | Repo & process (GitHub-friendliness) | 001–005 |
| EP2 | Agent experience (AI-collaborator readiness) | 006–008 |
| EP3 | Security hardening | 009–013 |
| EP4 | Data & scale | 014–017 |
| EP5 | Observability & ops | 018–021 |
| EP6 | Product quality | 022–026 |
| EP7 | Production blockers (external prerequisites) | 027–030 |

## Index

| # | Issue | Epic | P | Size |
|---|---|---|---|---|
| 001 | Stop tracking the runtime SQLite DB; add seed script | EP1 | P1 | S |
| 002 | Adopt conventional commits + PR template + branch naming | EP1 | P2 | S |
| 003 | Issue templates, label set, CODEOWNERS | EP1 | P2 | S |
| 004 | Harden CI: E2E job, bundle-size check, artifact build | EP1 | P1 | M |
| 005 | Release flow: tags, changelog, Docker image publish | EP1 | P2 | M |
| 006 | AGENTS.md — AI-collaborator onboarding guide | EP2 | P1 | S |
| 007 | Definition of Done + verification protocol | EP2 | P1 | S |
| 008 | Consolidate project docs into docs/ with ADR index | EP2 | P2 | M |
| 009 | CSP nonce hardening via middleware (drop unsafe-inline) | EP3 | P1 | M |
| 010 | Shared rate limiting for multi-instance (Redis) | EP3 | P1 | M |
| 011 | SECURITY.md + dependency scanning (Dependabot) | EP3 | P1 | S |
| 012 | Webhook signature & replay audit (Stripe/WhatsApp) | EP3 | P0 | M |
| 013 | Session & auth hardening review | EP3 | P1 | M |
| 014 | Postgres migration path + Prisma migrations discipline | EP4 | P1 | L |
| 015 | Object storage for knowledge files (S3-compatible) | EP4 | P2 | L |
| 016 | Backup & restore runbook | EP4 | P1 | M |
| 017 | Multi-instance shared-state audit | EP4 | P2 | M |
| 018 | Structured logging + request IDs | EP5 | P1 | M |
| 019 | Sentry wiring review + alert policy | EP5 | P2 | S |
| 020 | Health endpoint depth + uptime monitoring | EP5 | P2 | S |
| 021 | Production runbooks (crash, memory, gateway, rollback) | EP5 | P1 | M |
| 022 | i18n AR/EN parity check in CI | EP6 | P2 | S |
| 023 | Accessibility audit (RTL, focus, contrast) | EP6 | P1 | L |
| 024 | Performance budgets (LCP/INP/bundle) in CI | EP6 | P2 | M |
| 025 | Widget embed hardening (frame-ancestors, versioned loader) | EP6 | P1 | M |
| 026 | Help center & onboarding content expansion | EP6 | P2 | M |
| 027 | Live Saudi PSP payments + webhook verification | EP7 | P0 | L |
| 028 | ZATCA e-invoicing | EP7 | P0 | L |
| 029 | PDPL compliance completion | EP7 | P0 | M |
| 030 | WhatsApp production approval + template management | EP7 | P1 | M |

## Agent contract (for AI collaborators executing an issue)

1. Read the issue fully; do not expand scope beyond **Acceptance criteria**.
2. Check **Depends on** first — if dependencies are open, stop and say so.
3. Follow the repo's verification protocol (issue 007): `bun run lint`,
   `bun run typecheck`, targeted browser check; run `scripts/load-validate.sh`
   if the change touches server memory or hot paths.
4. Never run `next build` or heavy processes next to the dev server in the
   sandbox (DECISIONS D18b — kernel kill line is relative to total pressure).
5. Update the issue's checkboxes as you complete criteria; link the PR.
