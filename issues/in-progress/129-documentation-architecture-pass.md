---
name: "Documentation architecture pass — audit, consolidate, truth-sync"
id: "ISSUE-129"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:medium"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-129 — Documentation architecture pass

## Overview
Expert-reviewed documentation pass (audit → approved plan → 3 commits):
truth-sync stale docs, consolidate structure, correct the ISSUE-004
phantom-bug record, and slim the tracker master index (106 KB → ~30 KB;
per-issue digests remain in the issue files + `docs/CHANGELOG.md`).

## Steps (approved plan)
1. Commit A — core-docs truth sync: ADR D1–D38 everywhere, README script
   list/stack/structure, CHANGELOG errata + ISSUE-116–126 highlights,
   proxy-rename wording, EMAIL_FROM, D36/D37/D38 ADR index rows.
2. Commit B — secondary docs (readiness, traceability, perf drift note,
   endpoint cutoff, a11y runner annotation), runbook move into
   `docs/runbooks/` + inbound refs, root stub + CODEOWNERS dedup deletes,
   `docs/archive/README.md`, follow-up issues 127/128.
3. Commit C — tracker index slim + close + CHANGELOG entry + mission stamp.

## Done when
- [x] Commit A — core docs truth-synced
- [ ] Commit B — secondary docs + structure + follow-ups filed
- [ ] Commit C — `issues/README.md` ≤ ~35 KB, `tracker:verify` PASS with
      129 rows + next-free `ISSUE-130`, CHANGELOG entry, stamp advanced
- [ ] No `[m`-class display artifact survives as a "fact" anywhere (byte-truth
      rule added to AGENTS.md)

## Verification
- `bun run tracker:verify` PASS · `bun run mission:reconcile --with-tests` ·
  pre-commit `bun run verify` green on every commit
