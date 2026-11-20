# Traceability Matrix — Eight Engineering Philosophies → Controls → Evidence

Maps the eight source philosophies of the AI Engineering Constitution
(`docs/constitution.md`, ISSUE-097 / D26) to implemented rules, repository files,
enforcement mechanisms, and verification evidence gathered at adoption
(2026-11-15). Evidence = actual commands run in this repository, outputs quoted in
ISSUE-097 and the adoption report. Legend: **A** = automated enforcement ·
**P** = protocol/review enforcement.

| # | Philosophy (core principle) | Constitution | Implemented rules & files | Enforcement | Verification evidence |
|---|---|---|---|---|---|
| 1 | **Lauren Tan — Deterministic Engineering** (enforce standards, constraints, automated gates) | §1 ladder; A3, A4 | `eslint.config.mjs` (typed rules + rationale comments; A4 boundary gates 1–2), `tsconfig.json` strict typing, stack-freeze rule (AGENTS.md §Stack / D1) | **A** ESLint errors block; **A** pre-commit hook | Baseline: lint 0 errors / 11 documented warnings; gates verified baseline-clean before enabling; `bun run lint` re-run post-change unchanged |
| 2 | **Anthropic — Context Engineering** (relevant, prioritized, refreshed context; no overload) | A1 | `AGENTS.md` (concise root, scoped sections), `docs/decisions/DECISIONS.md` D1–D38, `issues/` tracker as institutional memory, `docs/runbooks/*`, non-duplication rule | **P** review discipline; drift fix (stale next-ID pointer removed from AGENTS.md — single source now `issues/README.md`) | AGENTS.md constitution section added without duplicating article text; `rg` duplicate-rule sweep on governance edits |
| 3 | **OpenAI — Agent Workflows** (plan, execute, verify, evaluate, recover) | §2 workflow; A2, A10 | `docs/constitution.md` §2 stage table + risk tiers; `issues/README.md` agent contract 1–8; failure ladder (explain→fix→retry once→escalate) | **A** `.githooks/pre-commit` runs `bun run verify`; **P** issue evidence fields | Hook installed: `git config core.hooksPath` = `.githooks`; hook executable; live proof = adoption commit executed through the gate |
| 4 | **Google — Engineering Discipline** (small changes, standards, ownership, reviews) | A3, A10 | Conventional commits; minimal-diff + *Do Not Modify* scope rules; CODEOWNERS (`* @z`); self-review + second-reviewer for risky diffs | **P** PR/issue review; **A** lint/typecheck floor | Adoption diff reviewed per-file (9 files, all additive or single-line script edits); no drive-by reformats |
| 5 | **DORA — Systems Thinking** (measure delivery, improve the system) | §5 Measurement | Honest-metrics contract (sources named per metric; uninstrumented metrics declared, never estimated); publish-failure RCAs (ISSUE-094/096) as change-failure-rate source | **P** honesty contract; tracker as data source | Baseline recorded before changes: lint 0E/11W · tsc exit 0 · vitest **300 passed / 2 todo (302)** · git tree clean — comparison table in ISSUE-097 |
| 6 | **Kent Beck — TDD** (red → green → refactor where appropriate) | A7 | vitest suite (54 files incl. security pins); extend-pins rule for auth/tenancy/quota/SSRF/webhook changes; stub contract `tests/stubs/zai.ts` | **A** `bun run verify` includes suite; **P** pin-extension review | Suite green pre- and post-adoption (summary line quoted); adoption itself is behavior-neutral so pins unchanged |
| 7 | **Martin Fowler — Refactoring** (incremental, behavior-preserving) | A3 | Behavior-preserving-only rule; refactor debt tracked as issues (ISSUE-058/059/078 etc.); one-concern-per-change | **P** issue scoping; **A** tests prove behavior preserved | No runtime source behavior changed in adoption — only config/docs/additive gates; suite + typecheck identical to baseline |
| 8 | **Google SRE — Reliability** (SLIs/SLOs, observability, incident learning) | A8; §4 gates | Structured logger + request IDs (`src/lib/server/logger.ts`, ISSUE-018); JSON funnels (`src/lib/server/http.ts`); watchdog + memory law (D18/D23); backups D22 (RPO 6h, RTO ≈ 1 min); runbooks; §4 approval gates for destructive/rebuild ops | **A** scripts + lint no-console warn; **P** incident RCA protocol | Baseline health checks executed (`curl :3000` + suite); incident-learning precedents cited in constitution A8 |

## Cross-cutting domains (task mandate → where they live)

| Domain | Binding file(s) | Enforcement |
|---|---|---|
| Security / threat modeling / OWASP | A5; SECURITY.md; `src/lib/csp.ts` + `src/proxy.ts` CSP; `src/lib/server/{guard,fetch-guard,ratelimit}.ts` | Regression pins (csrf/ssrf/tenant-isolation/webhook-replay/csp/totp tests) **A** |
| Data integrity / migrations / rollback | A6; D22; `docs/runbooks/{db-locked-migration,rollback}.md`; `scripts/{backup,restore}.sh` | Approval matrix §4 **P**; backup-first rule |
| Performance / release engineering | §2 risk tiers; D18/D23; load-validate gate in DoD | `scripts/load-validate.sh` **A** (when hot paths touched) |
| Accessibility | A9; `docs/a11y-audit.md`; DoD axe gate | Browser E2E + detector **P** |
| Compatibility (AR-RTL / EN-LTR, 390px) | A9; AGENTS.md styling laws; D11 | Browser E2E AR+EN light/dark mobile **P** |
| Human–agent collaboration | §4 approval matrix; A10; AGENTS.md reporting format; `[[ESCALATE]]` | Issue evidence + report format **P** |

## Honest limitations (documented vs implemented vs verified)

- **Implemented + verified:** ESLint gates 1–2 (clean baseline, live after change);
  `verify` script; pre-commit hook (installed + executable + live-run at adoption
  commit).
- **Protocol only (not machine-enforced):** browser E2E tiers, a11y axe gate, ADR
  requirement, approval matrix — enforced by review/issue discipline, exactly as
  declared (no pretending otherwise).
- **Not instrumented:** CI runner (sandbox has none — DoD line "CI wiring" stays
  ISSUE-004/024), coverage percentage, uptime percentiles. Declared in
  constitution §5; never estimated.

> 2026-11-15 (ISSUE-102): D27–D28 (Mission Control + release law) postdate this
> matrix's adoption snapshot. Delivery/readiness state is machine-checkable —
> `mission/state.json` + `bun run mission:reconcile` (`--with-tests` = regression
> demotion + stamp advance) — and is pinned by `tests/unit/mission-compute.test.ts`
> + `tests/integration/mission-route.test.ts`.
>
> 2026-11-20 (ISSUE-129): ADR range is now D1–D38 (D37 reserved-never-issued;
> D36 retrieval v2 and D38 job queue + outbox postdate this snapshot). Suite:
> 54 files / 512 passed / 2 todo. CSP enforcement is single-sourced at
> `src/lib/csp.ts` + `src/proxy.ts` (ISSUE-119 rename). Adoption-time baselines
> above are historical evidence and stay as recorded.
