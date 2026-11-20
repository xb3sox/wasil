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
- [x] Commit B — secondary docs + structure + follow-ups filed
- [x] Commit C — `issues/README.md` 35 KB (from 106 KB, −67%), `tracker:verify`
      PASS with 129 rows + next-free `ISSUE-130`, CHANGELOG entry, stamp advanced
- [x] No `[m`-class display artifact survives as a "fact" anywhere (byte-truth
      rule added to AGENTS.md)

## Verification (executed 2026-11-20)
- `bun run tracker:verify` — **PASS** after every mutation (146 files, 129
  unique IDs, 129 index rows, next-free ISSUE-130).
- `bun run verify` (pre-commit gate, every commit) — lint 0 errors · tsc 0 ·
  **512 passed / 2 todo (54 files)**.
- Headline finding: ISSUE-004's "corrupted branch filter" was a phantom —
  every committed ci.yml blob reads `branches: [main]` (byte-proven via
  `git cat-file` + `od` + `git log -S`); the false diagnosis came from the
  terminal display layer consuming `[m` as an ANSI reset. Errata recorded in
  CHANGELOG + issue-004; byte-truth rule added to AGENTS.md.
- Pre-slim digest blob retrievable at commit `41294c5`.
