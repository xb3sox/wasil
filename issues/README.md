# issues — Local Markdown Issue Tracker (master index)

Offline-friendly GitHub Issues alternative. One file = one issue: `open/|in-progress/|closed/NNN-slug.md`
with front-matter id `ISSUE-NNN`. Evidence base: `REPOSITORY_ASSESSMENT.md` (domain statuses +
file:line proof) · `COVERAGE_MATRIX.md` (domain → gap → issue map).

## Layout & status

```
issues/
├── open/          ready or queued — the backlog
├── in-progress/   actively being worked (one issue per agent)
├── closed/        done & verified (ISSUE-001, ISSUE-031)
└── templates/     bug.md · feature.md · task.md — copy to start a new issue
```

**Status = folder.** Moving a file changes its status; git history preserves everything.
Never duplicate an issue across folders. `in-progress/` keeps a `.gitkeep` so the empty
folder survives clones.

## IDs & filenames

- IDs are stable and never reused: `ISSUE-NNN`, file `NNN-slug.md` (same number).
- **Next free ID: `ISSUE-046`.** Check the master index below + `rg -i "keyword" issues/`
  before filing — no duplicates.
- Closed issues keep their ID forever; re-opens move the file back to `open/`, history intact.

## Frontmatter schema (every file, no exceptions)

```yaml
---
name: "Title"
id: "ISSUE-NNN"
labels: ["epic:<slug>", "agent-ready", "production-grade", "priority:critical|high|medium|low"]
depends_on: ["ISSUE-NNN"]   # [] if none
assignees: []
milestone: "v1.0-readiness"
github: ""                  # set to "#N" only after explicit manual sync (see below)
---
```

Body sections, in order: **Overview · Current State & Identified Gap · Target Files & Path
Scope (Create / Modify / Do Not Modify) · Detailed Technical Requirements · Implementation
Constraints · Agent Self-Verification Commands · Acceptance Criteria · Context & Hints for
AI Agents.** Keep ≤ 110 lines/file.

## Filing workflow

1. Copy the right template (`templates/bug|feature|task.md`), assign the next free ID.
2. Duplicate check: grep the index + issue bodies for the topic.
3. Work: move file `open/` → `in-progress/` before the first commit.
4. Done = acceptance criteria checked + `bun run test` / `lint` / `typecheck` green +
   CHANGELOG entry → move to `closed/`.

## GitHub Issues mapping (explicit, never automatic)

- While offline / no GitHub: this tracker is the source of truth.
- When GitHub is available: **external** bug/feature reports go through the GitHub forms
  (`.github/ISSUE_TEMPLATE/`); **internal roadmap** stays here.
- Sync is **manual only**: to mirror an issue, create the GitHub issue, then set
  `github: "#N"` in this file's frontmatter (and vice-versa, link the local path in the
  GitHub issue body). Status changes are mirrored by hand — no automation is assumed.
- Never delete a local issue because a GitHub twin exists; the local file is the history.

## Epics & labels

`epic:repo-governance` (EP1) · `epic:agent-experience` (EP2) · `epic:security` (EP3) ·
`epic:data-scale` (EP4) · `epic:observability` (EP5) · `epic:product-quality` (EP6) ·
`epic:production-blockers` (EP7) · `epic:testing-qa` (EP8) · `epic:code-quality` (EP9).
Priority: `critical` = production blocker/security · `high` · `medium` · `low`.
ISSUE-030 is deliberately `high`, not `critical` (no payment/legal exposure) — conscious choice.
All issues carry `agent-ready` + `production-grade`.

## Landed

- **ISSUE-018** — structured logging + request IDs: `src/lib/server/logger.ts` (JSON-lines, LOG_LEVEL gate, emitter-side PII redaction); `x-request-id` accepted/sanitized/echoed via the http.ts funnels, stamped on funnel log lines + 500 bodies; 24 `console.*` call sites migrated; load-validate full pass. Commits `8aec690`→`782646b` + docs.
- **ISSUE-039** — IPv4-mapped IPv6 SSRF bypass closed: mapped/compatible forms fully normalized before blocklist matching (`d581097`).
- **ISSUE-038** — billing period DAY-granular reset (≈30× quota leak) fixed to monthly (`36b7b46`).
- **ISSUE-037** — per-view SPA error boundaries: crash → fallback → reset → restore, AR/EN, browser-verified (`ebb09ab` + `d86004a`).
- **ISSUE-032** — type/lint strictness restored in 5 bisectable stages: noImplicitAny, no-unused-vars/no-explicit-any at error, no-console warn + documented allowances (`241ce97`).
- **ISSUE-006** — root `AGENTS.md` (shared AI-agent standard) + thin `CLAUDE.md` pointer; stack, commands, sandbox memory law, conventions, escalation contract, doc map. Commit `648cd03` + follow-up.
- **ISSUE-042** — toast consolidated to sonner (129 calls / 15 files); legacy toast/toaster/use-toast + @radix-ui/react-toast removed; browser-verified RTL toast.
- **ISSUE-041** — ui-bits rewritten over shadcn primitives (spinner/empty/avatar+fallback/card/alert/progress); API-compatible, visual parity verified.
- **ISSUE-040** — shadcn kit refresh (wave-0): field/input-group/item/kbd/empty/spinner added; 10 components refreshed; RTL-customized dropdown-menu/select/sheet/dialog/alert/card kept local with corrupted selectors fixed; browser-verified RTL pass.
- **ISSUE-031** — vitest regression suite: 138 tests green (`bun run test`); commits `73c0846` + hardening `4846ad2` (independent-review pass closed 4 MAJOR isolation gaps). Its first run surfaced ISSUE-038 + ISSUE-039.
- **ISSUE-001** — runtime artifacts untracked + ignored (`db/custom.db`, `upload/*`, `.zscripts/*.pid`); idempotent seed CLI `bun run db:seed` (`scripts/seed.ts`, run with `--conditions react-server`); README Quick start shows `db:push && db:seed`. Historical `agent-ctx/` notes archived to `docs/archive/agent-ctx/` (superset of the issue's delete option).
- **ISSUE-035 (partial)** — dead Tailwind v3 `tailwind.config.ts` deleted (TW4 CSS-first `@theme` in `globals.css` is authoritative); next/image + next/font remain open.

## Master index

| ID | Folder | File | Title | Epic | Priority | Depends on |
|---|---|---|---|---|---|---|
| ISSUE-001 | closed | 001-stop-tracking-runtime-db.md | Stop tracking the runtime SQLite DB; add idempotent seed | EP1 | high | — |
| ISSUE-002 | open | 002-conventional-commits-pr-template.md | Conventional commits + PR template | EP1 | medium | — |
| ISSUE-003 | open | 003-issue-templates-codeowners.md | Issue templates, labels, CODEOWNERS | EP1 | medium | — |
| ISSUE-004 | open | 004-harden-ci.md | Harden CI (cache, concurrency, test+E2E jobs, artifacts) | EP1 | high | ISSUE-031 |
| ISSUE-005 | open | 005-release-flow.md | Release flow: tags, changelog, GHCR | EP1 | medium | ISSUE-002 |
| ISSUE-006 | closed | 006-agents-md.md | AGENTS.md onboarding for autonomous agents | EP2 | high | — |
| ISSUE-007 | open | 007-definition-of-done.md | Definition of Done + verification protocol | EP2 | high | — |
| ISSUE-008 | open | 008-consolidate-docs.md | Consolidate docs/ + ADR index | EP2 | medium | ISSUE-001 |
| ISSUE-009 | open | 009-csp-nonce-middleware.md | CSP nonce via middleware (drop unsafe-inline) | EP3 | high | — |
| ISSUE-010 | open | 010-shared-rate-limiting.md | Unify rate limiting; Redis adapter via config | EP3 | high | — |
| ISSUE-011 | open | 011-security-md-dependabot.md | SECURITY.md + Dependabot | EP3 | high | — |
| ISSUE-012 | open | 012-webhook-signature-replay-audit.md | Webhook audit + replay tolerance + tests | EP3 | critical | — |
| ISSUE-013 | open | 013-session-auth-hardening.md | Session/auth hardening review | EP3 | high | — |
| ISSUE-014 | open | 014-postgres-migrations.md | Prisma migrations baseline + Postgres path | EP4 | high | — |
| ISSUE-015 | open | 015-object-storage-knowledge.md | Object storage for knowledge files | EP4 | medium | ISSUE-014 |
| ISSUE-016 | open | 016-backup-restore-runbook.md | Backup/restore runbook + drill | EP4 | high | — |
| ISSUE-017 | open | 017-multi-instance-state-audit.md | Multi-instance shared-state audit | EP4 | medium | ISSUE-010 |
| ISSUE-018 | closed | 018-structured-logging-request-ids.md | Structured logging + request IDs | EP5 | high | — |
| ISSUE-019 | open | 019-sentry-wiring-alert-policy.md | Sentry wiring + alert policy | EP5 | medium | ISSUE-018 |
| ISSUE-020 | open | 020-health-endpoint-uptime.md | Health endpoint depth + uptime monitoring | EP5 | medium | — |
| ISSUE-021 | open | 021-production-runbooks.md | Production runbooks (5 scenarios) | EP5 | high | — |
| ISSUE-022 | open | 022-i18n-parity-ci.md | i18n AR/EN parity CI + server messages | EP6 | medium | — |
| ISSUE-023 | open | 023-accessibility-audit.md | Accessibility audit + fixes | EP6 | high | — |
| ISSUE-024 | open | 024-performance-budgets-ci.md | Performance budgets in CI | EP6 | medium | — |
| ISSUE-025 | open | 025-widget-embed-hardening.md | Widget embed hardening (frame-ancestors, versioned loader) | EP6 | high | ISSUE-009 |
| ISSUE-026 | open | 026-help-onboarding-content.md | Help center & onboarding content | EP6 | medium | — |
| ISSUE-027 | open | 027-live-saudi-psp-payments.md | Live Saudi PSP + webhook verification | EP7 | critical | ISSUE-012 |
| ISSUE-028 | open | 028-zatca-e-invoicing.md | ZATCA e-invoicing | EP7 | critical | ISSUE-014, ISSUE-027 |
| ISSUE-029 | open | 029-pdpl-compliance.md | PDPL compliance completion | EP7 | critical | ISSUE-016 |
| ISSUE-030 | open | 030-whatsapp-production.md | WhatsApp production + templates | EP7 | high | ISSUE-012 |
| ISSUE-031 | closed | 031-test-infrastructure-regression-suite.md | Vitest infra + tenant-isolation/security regression suite | EP8 | high | — |
| ISSUE-032 | closed | 032-type-lint-strictness.md | Restore type/lint strictness (noImplicitAny, rules) | EP9 | high | ISSUE-031 |
| ISSUE-033 | open | 033-api-contract-openapi.md | OpenAPI contract for public/widget APIs | EP9 | medium | — |
| ISSUE-046 | open | 046-ux-audit-leftovers.md | UX audit leftovers (help i18n, sessions UI, legal, footer) | EP6 | low | ISSUE-022 |
| ISSUE-034 | open | 034-container-runtime-hardening.md | Container hardening + signal handlers | EP5 | high | ISSUE-014 |
| ISSUE-035 | open | 035-frontend-asset-hygiene.md | next/font, next/image, tailwind config fix | EP6 | medium | — |
| ISSUE-036 | open | 036-production-readiness-gate.md | Production readiness gate (final validation) | EP1 | critical | ISSUE-004, ISSUE-009, ISSUE-011, ISSUE-012, ISSUE-013, ISSUE-014, ISSUE-016, ISSUE-021, ISSUE-025, ISSUE-031, ISSUE-032, ISSUE-033, ISSUE-034 |
| ISSUE-037 | closed | 037-spa-view-error-boundaries.md | SPA view error boundaries | EP6 | medium | — |
| ISSUE-038 | closed | 038-billing-period-daily-reset-bug.md | Billing period is DAY-granular — monthly caps reset daily (found by ISSUE-031 suite) | EP6 | high | — |
| ISSUE-039 | closed | 039-mapped-ipv6-ssrf-bypass.md | SSRF blocklist bypass via IPv4-mapped IPv6 hex literals (found by ISSUE-031 suite) | EP3 | high | — |
| ISSUE-040 | closed | 040-refresh-shadcn-kit-primitives.md | Refresh shadcn kit to current registry; add Field/InputGroup/Spinner/Empty/Item/Kbd | EP6 | high | — |
| ISSUE-041 | closed | 041-retire-ui-bits-hand-rolled.md | Retire hand-rolled ui-bits layer in favor of shadcn primitives | EP9 | high | ISSUE-040 |
| ISSUE-042 | closed | 042-consolidate-toast-sonner.md | Consolidate toast to sonner (radix-base standard) | EP9 | medium | ISSUE-041 |
| ISSUE-043 | closed | 043-adopt-idle-kit-components.md | Adopt idle shadcn kit where it accelerates features (Chart, ScrollArea, ToggleGroup, Calendar, Pagination) | EP6 | medium | ISSUE-041 |
| ISSUE-044 | closed | 044-chat-primitives-migration.md | Migrate chat surfaces to shadcn chat primitives (MessageScroller/Bubble/Trace) | EP6 | high | ISSUE-041, ISSUE-043 |
| ISSUE-045 | closed | 045-styling-rule-sweep.md | Styling rule sweep: space-*→gap, dark:→semantic tokens, animate-pulse→Skeleton | EP9 | low | ISSUE-041, ISSUE-042, ISSUE-043 |

## Execution waves (dependency-safe; within a wave = parallel-safe unless noted)

| Wave | Issues | Notes |
|---|---|---|
| 0 — shadcn/ui epic (skill-driven) | 040 → 041 → {042, 043} → 044 → 045 | Sequential spine 040→041; 042/043 parallel-safe after 041 (different files); 044 last structural; 045 final sweep. Verify each with test/lint/typecheck + browser spot-check. |
| 1 — foundations (docs/process/tests) | 002, 003, 006, 007, 011, 016, 020, 021, 022, 023, 031, 032, 033 | All parallel-safe; 032 after 031 (same wave). 023 touches many view files — run solo or coordinate. |
| 2 — security & CI core | 004 (after 031), 005 (after 002), 008 (after 001), 010, 012, 013, 014, 018, 024, 035, 038, 039 | Conflicts: 010 & 014 & 013 all touch `src/lib/server/*` — parallel-safe (different files), coordinate on `config.ts` (010). 038 touches `usage.ts` only; 039 touches `ingest.ts` only — both parallel-safe and unblock nothing. |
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
