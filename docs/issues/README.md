# docs/issues — Agent-Ready Issue Roadmap (master index)

One file = one GitHub issue (`NNN-slug.md`, front-matter id `ISSUE-NNN`). Evidence base:
`REPOSITORY_ASSESSMENT.md` (domain statuses + file:line proof) · `COVERAGE_MATRIX.md`
(domain → gap → issue map).

## Landed
- **ISSUE-031** — vitest regression suite: 138 tests green (`bun run test`); commits `73c0846` + hardening `4846ad2` (independent-review pass closed 4 MAJOR isolation gaps). Its first run surfaced ISSUE-038 + ISSUE-039.
- **ISSUE-001** — runtime artifacts untracked + ignored (`db/custom.db`, `upload/*`, `.zscripts/*.pid`); idempotent seed CLI `bun run db:seed` (`scripts/seed.ts`, run with `--conditions react-server`); README Quick start shows `db:push && db:seed`. Historical `agent-ctx/` notes archived to `docs/archive/agent-ctx/` (superset of the issue's delete option).
- **ISSUE-035 (partial)** — dead Tailwind v3 `tailwind.config.ts` deleted (TW4 CSS-first `@theme` in `globals.css` is authoritative); next/image + next/font remain open.

## Issue schema (every file, no exceptions)

```yaml
---
name: "Title"
id: "ISSUE-NNN"
labels: ["epic:<slug>", "agent-ready", "production-grade", "priority:critical|high|medium|low"]
depends_on: ["ISSUE-NNN"]   # [] if none
assignees: []
milestone: "v1.0-readiness"
---
```

Body sections, in order: **Overview · Current State & Identified Gap · Target Files & Path
Scope (Create / Modify / Do Not Modify) · Detailed Technical Requirements · Implementation
Constraints · Agent Self-Verification Commands · Acceptance Criteria · Context & Hints for
AI Agents.** Keep ≤ 110 lines/file.

## Epics & labels
`epic:repo-governance` (EP1) · `epic:agent-experience` (EP2) · `epic:security` (EP3) ·
`epic:data-scale` (EP4) · `epic:observability` (EP5) · `epic:product-quality` (EP6) ·
`epic:production-blockers` (EP7) · `epic:testing-qa` (EP8) · `epic:code-quality` (EP9).
Priority: `critical` = production blocker/security · `high` · `medium` · `low`.
ISSUE-030 is deliberately `high`, not `critical` (no payment/legal exposure) — conscious choice.
All issues carry `agent-ready` + `production-grade`.

## Master index

| ID | File | Title | Epic | Priority | Depends on |
|---|---|---|---|---|---|
| ISSUE-001 | 001-stop-tracking-runtime-db.md | Stop tracking the runtime SQLite DB; add idempotent seed | EP1 | high | — |
| ISSUE-002 | 002-conventional-commits-pr-template.md | Conventional commits + PR template | EP1 | medium | — |
| ISSUE-003 | 003-issue-templates-codeowners.md | Issue templates, labels, CODEOWNERS | EP1 | medium | — |
| ISSUE-004 | 004-harden-ci.md | Harden CI (cache, concurrency, test+E2E jobs, artifacts) | EP1 | high | ISSUE-031 |
| ISSUE-005 | 005-release-flow.md | Release flow: tags, changelog, GHCR | EP1 | medium | ISSUE-002 |
| ISSUE-006 | 006-agents-md.md | AGENTS.md onboarding for autonomous agents | EP2 | high | — |
| ISSUE-007 | 007-definition-of-done.md | Definition of Done + verification protocol | EP2 | high | — |
| ISSUE-008 | 008-consolidate-docs.md | Consolidate docs/ + ADR index | EP2 | medium | ISSUE-001 |
| ISSUE-009 | 009-csp-nonce-middleware.md | CSP nonce via middleware (drop unsafe-inline) | EP3 | high | — |
| ISSUE-010 | 010-shared-rate-limiting.md | Unify rate limiting; Redis adapter via config | EP3 | high | — |
| ISSUE-011 | 011-security-md-dependabot.md | SECURITY.md + Dependabot | EP3 | high | — |
| ISSUE-012 | 012-webhook-signature-replay-audit.md | Webhook audit + replay tolerance + tests | EP3 | critical | — |
| ISSUE-013 | 013-session-auth-hardening.md | Session/auth hardening review | EP3 | high | — |
| ISSUE-014 | 014-postgres-migrations.md | Prisma migrations baseline + Postgres path | EP4 | high | — |
| ISSUE-015 | 015-object-storage-knowledge.md | Object storage for knowledge files | EP4 | medium | ISSUE-014 |
| ISSUE-016 | 016-backup-restore-runbook.md | Backup/restore runbook + drill | EP4 | high | — |
| ISSUE-017 | 017-multi-instance-state-audit.md | Multi-instance shared-state audit | EP4 | medium | ISSUE-010 |
| ISSUE-018 | 018-structured-logging-request-ids.md | Structured logging + request IDs | EP5 | high | — |
| ISSUE-019 | 019-sentry-wiring-alert-policy.md | Sentry wiring + alert policy | EP5 | medium | ISSUE-018 |
| ISSUE-020 | 020-health-endpoint-uptime.md | Health endpoint depth + uptime monitoring | EP5 | medium | — |
| ISSUE-021 | 021-production-runbooks.md | Production runbooks (5 scenarios) | EP5 | high | — |
| ISSUE-022 | 022-i18n-parity-ci.md | i18n AR/EN parity CI + server messages | EP6 | medium | — |
| ISSUE-023 | 023-accessibility-audit.md | Accessibility audit + fixes | EP6 | high | — |
| ISSUE-024 | 024-performance-budgets-ci.md | Performance budgets in CI | EP6 | medium | — |
| ISSUE-025 | 025-widget-embed-hardening.md | Widget embed hardening (frame-ancestors, versioned loader) | EP6 | high | ISSUE-009 |
| ISSUE-026 | 026-help-onboarding-content.md | Help center & onboarding content | EP6 | medium | — |
| ISSUE-027 | 027-live-saudi-psp-payments.md | Live Saudi PSP + webhook verification | EP7 | critical | ISSUE-012 |
| ISSUE-028 | 028-zatca-e-invoicing.md | ZATCA e-invoicing | EP7 | critical | ISSUE-014, ISSUE-027 |
| ISSUE-029 | 029-pdpl-compliance.md | PDPL compliance completion | EP7 | critical | ISSUE-016 |
| ISSUE-030 | 030-whatsapp-production.md | WhatsApp production + templates | EP7 | high | ISSUE-012 |
| ISSUE-031 | 031-test-infrastructure-regression-suite.md | Vitest infra + tenant-isolation/security regression suite | EP8 | high | — |
| ISSUE-032 | 032-type-lint-strictness.md | Restore type/lint strictness (noImplicitAny, rules) | EP9 | high | ISSUE-031 |
| ISSUE-033 | 033-api-contract-openapi.md | OpenAPI contract for public/widget APIs | EP9 | medium | — |
| ISSUE-034 | 034-container-runtime-hardening.md | Container hardening + signal handlers | EP5 | high | ISSUE-014 |
| ISSUE-035 | 035-frontend-asset-hygiene.md | next/font, next/image, tailwind config fix | EP6 | medium | — |
| ISSUE-036 | 036-production-readiness-gate.md | Production readiness gate (final validation) | EP1 | critical | ISSUE-004, ISSUE-009, ISSUE-011, ISSUE-012, ISSUE-013, ISSUE-014, ISSUE-016, ISSUE-021, ISSUE-025, ISSUE-031, ISSUE-032, ISSUE-033, ISSUE-034 |
| ISSUE-037 | 037-spa-view-error-boundaries.md | SPA view error boundaries | EP6 | medium | — |
| ISSUE-038 | 038-billing-period-daily-reset-bug.md | Billing period is DAY-granular — monthly caps reset daily (found by ISSUE-031 suite) | EP6 | high | — |
| ISSUE-039 | 039-mapped-ipv6-ssrf-bypass.md | SSRF blocklist bypass via IPv4-mapped IPv6 hex literals (found by ISSUE-031 suite) | EP3 | high | — |

## Execution waves (dependency-safe; within a wave = parallel-safe unless noted)

| Wave | Issues | Notes |
|---|---|---|
| 1 — foundations (docs/process/tests) | 001, 002, 003, 006, 007, 011, 016, 020, 021, 022, 023, 031, 032, 033 | All parallel-safe; 032 after 031 (same wave). Conflicts: 001 (here) & 008 (wave 2) both touch README → sequence 001→008. 023 touches many view files — run solo or coordinate. |
| 2 — security & CI core | 004 (after 031), 005 (after 002), 008 (after 001), 010, 012, 013, 014, 018, 024, 035, 038, 039 | Conflicts: 010 & 014 & 013 all touch `src/lib/server/*` — parallel-safe (different files), coordinate on `config.ts` (010). 038 touches `usage.ts` only; 039 touches `ingest.ts` only — both parallel-safe and unblock nothing (can run anytime after 031 lands). |
| 3 — scale, embed & resilience | 009, 015 (after 014), 017 (after 010), 025 (after 009), 026, 034 (after 014), 037 | 009 → 025 (both touch CSP config). 037 touches `app-shell.tsx` only — parallel-safe. |
| 4 — external prerequisites | 027 (after 012), 028 (after 027), 029 (after 016), 030 (after 012) | Blocked on credentials/legal; prepare code behind flags. |
| 5 — gate | 036 | Runs last; re-validates everything. |

## Agent contract

1. Read the issue + `REPOSITORY_ASSESSMENT.md` do-not-regress list before coding.
2. Check `depends_on`; if open, stop and report.
3. Inspect existing files before modifying; extend, never rebuild working functionality.
4. Obey **Do Not Modify** scopes; keep diffs minimal.
5. Verification in sandbox: `bun run lint`, `bun run typecheck`, `bun run test`,
   targeted browser checks. **Never `next build` beside the dev server** (D18b) — build
   verification happens in CI (ISSUE-004). Use `scripts/load-validate.sh` for memory/hot-path changes.
6. Never bypass failing checks, disable security controls, or claim done without running the
   issue's self-verification commands and pasting output.
7. Update the issue's checkboxes in the PR description; link evidence.
8. Shared files: after ISSUE-008, `DECISIONS.md` lives at `docs/decisions/DECISIONS.md`
   (root stub remains) — aim ADR entries there. `.env.example` (010, 014, 015, 018, 019,
   020, 027, 030, 034) and `ci.yml` (004 owns; 019, 022, 024 add) are multi-issue files —
   coordinate, one edit wins.

## Residual risks (carry into execution)
- Redis limiter under real load is UNVERIFIED — exercised by ISSUE-010 verification.
- Docker runtime hardening (ISSUE-034) is verifiable only in CI/local-docker, not this sandbox.
- OpenAPI (ISSUE-033) will drift unless regenerated on route changes — mitigate via a CI check in ISSUE-004.
- Postgres migration (ISSUE-014) needs a real staging environment beyond compose.
- Backlog completion ≠ production readiness — the gate is ISSUE-036.
