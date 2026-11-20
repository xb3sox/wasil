# docs — Documentation map (single index)

Every live doc with a one-line purpose. Root `README.md` points here; this file is
the **only** full docs index (no-duplication law, ADR D27).

**Naming policy (ISSUE-130):** hand-written markdown uses `UPPERCASE_SNAKE_CASE.md`.
Exceptions are contracts, not style choices: `api/*.yaml` are tool-consumed OpenAPI
specs · `archive/**` is frozen history (never renamed or edited) · `issues/` tracker
files are `NNN-slug.md` lowercase by the tracker filename contract
(`scripts/verify-tracker-index.ts`).

**Core-only layout (ISSUE-131 / D39 + ISSUE-132 / D40):** law is consolidated
(CONSTITUTION absorbs the DoD + marketing-honesty law; DECISIONS is the ADR log);
quality truth is consolidated (QUALITY_BASELINE absorbs the five audit docs + §7
observability); security truth lives in the root `SECURITY.md` (disclosure policy
+ threat model); incident response is one file (`RUNBOOKS.md`); the root
`CHANGELOG.md` is the single changelog; the completed v1 product-scope record
(`TASKS.md`) and every superseded original are frozen whole in
[`archive/`](./archive/README.md).

## Law & protocol
| Doc | Purpose |
|---|---|
| [`AGENTS.md`](../AGENTS.md) (root) | AI-agent entry point — stack, commands, sandbox law |
| [`CONSTITUTION.md`](./CONSTITUTION.md) | Binding law — precedence ladder, workflow, articles A1–A11 (incl. marketing honesty), §7 Definition of Done + evidence protocol |
| [`DECISIONS.md`](./DECISIONS.md) | ADR log D1–D40 (index at top) |
| [`../issues/README.md`](../issues/README.md) | Tracker master index + agent contract (live work items) |

## Product & quality truth
| Doc | Purpose |
|---|---|
| [`../CHANGELOG.md`](../CHANGELOG.md) (root) | **Single changelog** — release-facing; per-issue entries under Unreleased (digest convention: verification digests live in the closed issue files) |
| [`../SECURITY.md`](../SECURITY.md) (root) | Disclosure policy **+ threat model §1–§8** — trust boundaries, session lifecycle, §8 widget embed/loader policy |
| [`QUALITY_BASELINE.md`](./QUALITY_BASELINE.md) | Living quality baseline — §1 tests · §2 perf budgets · §3 a11y + re-run contract · §4 endpoint triage · §5 traceability · §6 production readiness gate (ISSUE-036) · §7 observability (health probes + Sentry) |

## Ops
| Doc | Purpose |
|---|---|
| [`RUNBOOKS.md`](./RUNBOOKS.md) | 6 incident playbooks in one file (SERVER_DOWN, MEMORY_PRESSURE, GATEWAY_5XX, DB_LOCKED_MIGRATION, ROLLBACK, BACKUP_RESTORE_RUNBOOK) |
| [`api/`](./api/README.md) | OpenAPI contracts: `public-v1.yaml` + `widget.yaml` |

## History
[`archive/`](./archive/README.md) — frozen point-in-time snapshots and superseded
docs (incl. the pre-ISSUE-131 verify-digest log `archive/CHANGELOG.md`, the v1
scope record `TASKS.md`, and the pre-ISSUE-132 `runbooks/` set); if anything
there disagrees with a live doc, the live doc wins.
