# docs — Documentation map (single index)

Every live doc with a one-line purpose. Root `README.md` points here; this file is
the **only** full docs index (no-duplication law, ADR D27).

**Naming policy (ISSUE-130):** hand-written markdown uses `UPPERCASE_SNAKE_CASE.md`.
Exceptions are contracts, not style choices: `api/*.yaml` are tool-consumed OpenAPI
specs · `archive/**` is frozen history (never renamed or edited) · `issues/` tracker
files are `NNN-slug.md` lowercase by the tracker filename contract
(`scripts/verify-tracker-index.ts`).

## Law & protocol
| Doc | Purpose |
|---|---|
| [`AGENTS.md`](../AGENTS.md) (root) | AI-agent entry point — stack, commands, sandbox law |
| [`CONSTITUTION.md`](./CONSTITUTION.md) | Binding engineering constitution — precedence ladder, approval gates, ten articles |
| [`decisions/DECISIONS.md`](./decisions/DECISIONS.md) | ADR log D1–D38 (`decisions/` is canonical) |
| [`DEFINITION_OF_DONE.md`](./DEFINITION_OF_DONE.md) | DoD checklist + evidence protocol |
| [`../issues/README.md`](../issues/README.md) | Tracker master index + agent contract (live work items) |

## Product truth
| Doc | Purpose |
|---|---|
| [`TASKS.md`](./TASKS.md) | Product-scope checklist (slices, verified status, blockers) |
| [`CHANGELOG.md`](./CHANGELOG.md) | Landed-work history (Keep-a-Changelog + verification results) |
| [`MARKETING_HONESTY.md`](./MARKETING_HONESTY.md) | Binding marketing claim law + standing rules |

## Audits & gates
| Doc | Purpose |
|---|---|
| [`READINESS_CHECKLIST.md`](./READINESS_CHECKLIST.md) | Production go/no-go gate (ISSUE-036) |
| [`TRACEABILITY_MATRIX.md`](./TRACEABILITY_MATRIX.md) | Philosophy → control → evidence mapping |
| [`SECURITY_THREAT_MODEL.md`](./SECURITY_THREAT_MODEL.md) | Trust boundaries, session lifecycle (ISSUE-013) |
| [`SECURITY_ENDPOINT_AUDIT.md`](./SECURITY_ENDPOINT_AUDIT.md) | External-payload route triage (ISSUE-012) |
| [`A11Y_AUDIT.md`](./A11Y_AUDIT.md) | Accessibility evidence + waivers |
| [`PERF_BASELINE.md`](./PERF_BASELINE.md) | JS/LCP budget baseline + method (ISSUE-024) |
| [`EMBEDDING.md`](./EMBEDDING.md) | Widget embed policy — frame-ancestors, allowlists |

## Ops
| Doc | Purpose |
|---|---|
| [`runbooks/`](./runbooks/README.md) | 6 incident playbooks (SERVER_DOWN, MEMORY_PRESSURE, GATEWAY_5XX, DB_LOCKED_MIGRATION, ROLLBACK, BACKUP_RESTORE_RUNBOOK) |
| [`observability/`](./observability/) | [`UPTIME.md`](./observability/UPTIME.md) probe contract · [`SENTRY.md`](./observability/SENTRY.md) wiring policy |
| [`api/`](./api/README.md) | OpenAPI contracts: `public-v1.yaml` + `widget.yaml` |

## History
[`archive/`](./archive/README.md) — frozen point-in-time snapshots; if anything there
disagrees with a live doc, the live doc wins.

Pointer duties absorbed from the retired `docs/issues/` tombstone (ISSUE-130): live
tracker → [`../issues/README.md`](../issues/README.md) · frozen backlog mirror →
[`archive/2026-11-17-backlog-mirror-001-039/`](./archive/2026-11-17-backlog-mirror-001-039/)
· agent contract → [`../AGENTS.md`](../AGENTS.md).
