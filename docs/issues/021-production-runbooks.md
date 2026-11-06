# 021 — Production runbooks (crash, memory, gateway, rollback)

| | |
|---|---|
| **Epic** | EP5 — Observability & ops |
| **Labels** | `docs` `infra` |
| **Priority** | P1 |
| **Estimate** | M |
| **Depends on** | — |

## Problem
Incident knowledge lives in DECISIONS D18/D18a/D18b/D19 prose and tribal memory. Every
recurring failure (gateway "Internal Server Error" after a kernel OOM kill, watchdog thrash
loops, DB locked mid-migration) was re-diagnosed from scratch. Operators and AI collaborators
need copy-paste runbooks, not archaeology.

## Context
- New folder `docs/runbooks/`; five runbooks + an index README
- Hard-won facts to consolidate by **reference** (do not re-derive): kernel kill line is
  relative to total host pressure (D18b) — never run `next build` next to the dev server;
  watchdog v4.1 = 1.72GB anon guard @15s, 120s backoff, 45s restart grace, pre-warm,
  `dev.log.prev` forensics
- Issue 016 owns backup/restore; 014 owns migrations discipline — link, don't duplicate
- Every runbook follows: **symptoms → diagnosis → action → verify**

## Acceptance criteria
- [ ] `docs/runbooks/README.md` index + 5 runbooks, each in symptoms → diagnosis → action → verify form
- [ ] `server-down.md`: watchdog expectations (~16s pre-warmed restart), `dev.log.prev` forensics, when to intervene vs wait
- [ ] `memory-pressure.md`: anon-guard semantics, kill-line-moves-with-total-pressure (D18b), the never-build-beside-dev-server rule, reading `smaps_rollup`
- [ ] `gateway-5xx.md`: Caddy → `:3000` checks, liveness vs readiness (020) to distinguish controlled restart from crash
- [ ] `db-locked-migration.md`: SQLite lock recovery, safe `prisma migrate` procedure (links 014)
- [ ] `rollback.md`: env/artifact rollback steps, links 016 backup/restore; each DECISIONS fact cited as a link, not restated
- [ ] Spot-checked live: at least two runbooks' commands executed verbatim during the issue

## Out of scope
- Postgres ops (014), backup scripts (016), alerting infrastructure, status pages

## Verification
- `ls docs/runbooks` shows README + 5 files; each ≤ ~120 lines
- Drill: stop the dev server → watchdog recovers → `curl -s localhost:3000/api/health` returns 200
- Run two runbooks' diagnosis commands as written (e.g. watchdog status check, health split)

## References
- DECISIONS D18/D18a/D18b/D19, `scripts/dev-watchdog.sh`, `scripts/load-validate.sh`, `Caddyfile`
- Issues 014, 016, 020
