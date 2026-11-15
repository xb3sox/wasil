---
name: "AI Engineering Constitution: precedence ladder, ten articles, automated boundary gates"
id: "ISSUE-097"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-097 — AI Engineering Constitution (implemented, not documentation-only)

## Overview

Adopt a project-specific AI Engineering Constitution as *enforceable repository
state*, not prose: `docs/constitution.md` (6-level precedence ladder, mandatory
agent workflow with risk-based verification tiers, ten articles
A1–A10 each with Required/Prohibited/Enforcement/Verification, human-approval
matrix, honest DORA measurement contract, amendment protocol) + automated
enforcement wired into the toolchain + a philosophy traceability matrix. ADR: **D26**.

## Current state & identified gap (baseline, 2026-11-15)

- Governance was strong but **precedence-free**: no document defined how to resolve
  instruction conflicts, what needs human approval, or the failure-recovery ladder.
- Two documented security laws had **zero machine enforcement**: (a)
  `z-ai-web-dev-sdk` server-only (AGENTS.md prose only; single compliant import site
  `src/lib/server/ai-provider.ts` verified via `rg`), (b) gateway relative-URL law
  (no lint control; baseline scan showed localhost literals only in legitimate
  server-side fallbacks `src/lib/server/config.ts:61`, `src/lib/server/auth.ts:80`
  and shell scripts).
- **No git hooks**: `core.hooksPath` unset, only sample hooks — nothing prevented a
  commit from failing DoD.
- Instruction drift existed: AGENTS.md line "next free ID: ISSUE-087" contradicted
  the tracker (097) — duplicated numbers drift by construction.
- Baseline health: `lint` 0 errors / 11 documented warnings · `typecheck` exit 0 ·
  `test` **34 files passed | 1 skipped · 300 passed | 2 todo (302)** · git tree
  clean · `:3000` health 200.

## Target files & paths

- New: `docs/constitution.md`, `docs/traceability-matrix.md`, `.githooks/pre-commit`,
  `.githooks/README.md`
- Modified: `eslint.config.mjs` (2 boundary gates), `package.json` (`verify` script),
  `AGENTS.md` (precedence section, verify command, ID-drift fix), `docs/definition-of-done.md`
  (verify shortcut), `docs/decisions/DECISIONS.md` (D26), `issues/README.md` (index +
  next ID), `docs/CHANGELOG.md`
- Do Not Modify: runtime state (`db/custom.db`, `upload/`), `.zscripts/` (platform),
  `docs/archive/`, all application source (adoption is behavior-neutral)

## Implementation

1. **Precedence & articles** — `docs/constitution.md` §1/§3 references existing
   authority files (no restating; AGENTS.md gains a 10-line precedence section only).
2. **Automated gate 1** — `no-restricted-imports` error for `z-ai-web-dev-sdk`
   everywhere except `src/lib/server/**` + `tests/**` (flat-config allowlist block
   placed after the forbid block, last-match-wins).
3. **Automated gate 2** — `no-restricted-syntax` error banning
   `http(s)://…(localhost|127.0.0.1|0.0.0.0|:port)` string literals in
   browser-reachable code (`src/**`, `public/**` minus `src/lib/server`,
   `src/app/api`, `instrumentation`, `middleware`).
4. **Verify script** — `"verify": "bun run lint && bun run typecheck && bun run test"`.
5. **Pre-commit hook** — `.githooks/pre-commit` execs `bun run verify`;
   `git config core.hooksPath .githooks`; escape hatch + rollback documented in
   `.githooks/README.md`; gate-weakening requires an ADR.
6. **Drift fix** — AGENTS.md no longer states the next free ID (single source:
   `issues/README.md`).

## Verification (evidence, exact commands)

- `bun run verify` → **exit 0, 27.8s**; tail: `Test Files 34 passed | 1 skipped (35)`
  `Tests 300 passed | 2 todo (302)` — identical to baseline (zero regressions).
- Gate negative test (violations must fail): temp `src/__gate_probe__.ts` with an SDK
  import + `fetch("http://localhost:3000/api")` → `bunx eslint src/__gate_probe__.ts`
  → **3 errors, exit 1** (`no-restricted-imports` + `no-restricted-syntax` with
  constitution messages; probe removed afterwards).
- Server untouched: `curl :3000/api/health` → 200, `curl :3000/` → 200.
- Hook live proof: the adoption commit itself runs through the pre-commit gate.
- Documented-vs-implemented-vs-verified honesty: browser E2E tiers, a11y axe gate and
  the approval matrix are **protocol** enforcement (review discipline) — declared, not
  disguised as machine controls; CI metrics remain uninstrumented (constitution §5).

## Done when

- [x] Constitution + precedence ladder discoverable from AGENTS.md (first file agents read)
- [x] Both boundary gates enabled at error level on a verified-clean baseline
- [x] `bun run verify` green (0 errors; suite 300 passed) with no baseline regression
- [x] Pre-commit hook installed and live (adoption commit passed through it)
- [x] Traceability matrix maps 8 philosophies → files → enforcement → evidence
- [x] ADR D26 + CHANGELOG entry + tracker index updated
