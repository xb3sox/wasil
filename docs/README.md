# docs — Documentation map (single index)

Every live doc with a one-line purpose. Root `README.md` points here; this file is
the **only** full docs index (no-duplication law, ADR D27).

**Naming policy (ISSUE-130):** hand-written markdown uses `UPPERCASE_SNAKE_CASE.md`.
Exceptions are contracts, not style choices: `api/*.yaml` are tool-consumed OpenAPI
specs · `archive/**` is frozen history (never renamed or edited) · `issues/` tracker
files are `NNN-slug.md` lowercase by the tracker filename contract
(`scripts/verify-tracker-index.ts`).

**Core-only layout (ISSUE-131 / ADR D39):** law is consolidated (CONSTITUTION
absorbs the DoD + marketing-honesty law; DECISIONS is the ADR log); quality truth
is consolidated (QUALITY_BASELINE absorbs the five audit docs); observability is
one file; the root `CHANGELOG.md` is the single changelog. Ten superseded
originals are frozen whole in [`archive/`](./archive/README.md).

## Law & protocol
| Doc | Purpose |
|---|---|
| [`AGENTS.md`](../AGENTS.md) (root) | AI-agent entry point — stack, commands, sandbox law |
| [`CONSTITUTION.md`](./CONSTITUTION.md) | Binding law — precedence ladder, workflow, articles A1–A11 (incl. marketing honesty), §7 Definition of Done + evidence protocol |
| [`DECISIONS.md`](./DECISIONS.md) | ADR log D1–D39 (index at top) |
| [`../issues/README.md`](../issues/README.md) | Tracker master index + agent contract (live work items) |

## Product & quality truth
| Doc | Purpose |
|---|---|
| [`TASKS.md`](./TASKS.md) | Product-scope checklist (slices A–J, verified status, blockers) |
| [`../CHANGELOG.md`](../CHANGELOG.md) (root) | **Single changelog** — release-facing; per-issue entries under Unreleased (digest convention: verification digests live in the closed issue files) |
| [`QUALITY_BASELINE.md`](./QUALITY_BASELINE.md) | Living quality baseline — §1 tests · §2 perf budgets · §3 a11y + re-run contract · §4 endpoint triage · §5 traceability · §6 production readiness gate (ISSUE-036) |
| [`SECURITY_THREAT_MODEL.md`](./SECURITY_THREAT_MODEL.md) | Trust boundaries, session lifecycle, §8 widget embed policy |
| [`OBSERVABILITY.md`](./OBSERVABILITY.md) | §1 health probes contract · §2 Sentry wiring + alert policy |

## Ops
| Doc | Purpose |
|---|---|
| [`runbooks/`](./runbooks/README.md) | 6 incident playbooks + index (SERVER_DOWN, MEMORY_PRESSURE, GATEWAY_5XX, DB_LOCKED_MIGRATION, ROLLBACK, BACKUP_RESTORE_RUNBOOK) |
| [`api/`](./api/README.md) | OpenAPI contracts: `public-v1.yaml` + `widget.yaml` |

## History
[`archive/`](./archive/README.md) — frozen point-in-time snapshots and superseded
docs (incl. the pre-ISSUE-131 verify-digest log `archive/CHANGELOG.md`); if
anything there disagrees with a live doc, the live doc wins.
