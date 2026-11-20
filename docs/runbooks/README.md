# Runbooks — Wasil AI

Operator playbooks for the six recurring failure scenarios. Each follows the fixed
skeleton **Symptoms → Diagnosis → Action → Verify**; every step is a runnable command or
an observable check. Constants (watchdog guard, caps) are **cited, never restated** —
read them from their single source of truth before acting.

| Runbook | Scenario | Typical severity |
|---|---|---|
| [`server-down.md`](./server-down.md) | App unreachable / process dead, watchdog recovery | SEV2 (self-heals ≤ ~16s) |
| [`memory-pressure.md`](./memory-pressure.md) | Anon-memory guard trips, kernel OOM risk | SEV2 → SEV3 if looping |
| [`gateway-5xx.md`](./gateway-5xx.md) | 5xx through the gateway — which layer is broken | SEV3 |
| [`db-locked-migration.md`](./db-locked-migration.md) | SQLite locked / migration interrupted | SEV2 |
| [`rollback.md`](./rollback.md) | Bad deploy, env change, or config bootstrap failure | SEV1–SEV2 |
| [`backup-restore-runbook.md`](./backup-restore-runbook.md) | Backup & restore (D22: VACUUM INTO bundle + manifest + drill) | SEV1 (data recovery) |

## Ground rules

- **Read-only first.** All diagnosis commands here are safe to run anytime. Actions that
  stop/restart processes are marked **[operator]** and are never auto-run.
- Sandbox law: **never run `next build` while the dev server is up** — see D18b in
  [`../decisions/DECISIONS.md`](../decisions/DECISIONS.md) (D18 = memory caps + watchdog,
  D18a = tuning evidence, D18b = incident addenda, D19 = production config gate).
- Escalate (stop and hand to a human) instead of improvising when: restarts loop, data
  loss is suspected, or a command here fails unexpectedly.
- Related work: backup/restore drill → ISSUE-016 · migration discipline → ISSUE-014 ·
  liveness/readiness probe split → ISSUE-020 · tagged releases/GHCR → ISSUE-005 ·
  container restart semantics → ISSUE-034.
