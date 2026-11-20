# Production Readiness Checklist — Wasil AI (واصل AI)

> **Gate artifact for ISSUE-036.** Aggregates and links the verification evidence
> of every upstream issue; renders the go/no-go verdict. Deliberately explicit:
> **an unchecked box is a valid, honest gate outcome — a false go is a failure.**
> Machine-checkable state lives in `mission/state.json` (11 gates, release law
> D28) and surfaces via `/api/mission`; this document is the human gate report
> that re-runs future gates from ISSUE-036's text. Protocol bar: DoD
> (`docs/definition-of-done.md`); delivery state successor: `mission/state.json`
> (traceability: `docs/traceability-matrix.md`).
>
> **Baseline (2026-11-17; counts refreshed 2026-11-20 — ISSUE-129):** verify
> exit 0 (54 files, **512 passed** / 2 todo) · `/api/health` 200 · readiness
> **6/10 mandatory gates** · **verdict: NO-GO** — named blockers below.

## 1. CI green incl. build (ISSUE-004) — ⬜ UNKNOWABLE HERE

- Workflows on disk: `.github/workflows/ci.yml` (verify: i18n → lint → typecheck
  → **build** → perf:budget → Sentry sourcemaps → artifacts; test; e2e-smoke 12
  Phase-A targets) + `advisories.yml`, `release.yml`, `mission.yml`. BUN 1.3.14
  pinned to `packageManager`.
- **Status: cannot be verified from this sandbox** — no git remote, no `gh`, and
  D18b bans local `next build`. First Actions run on GitHub is the designated
  validator (`issues/closed/004-harden-ci.md` records e2e-smoke as implemented,
  structurally validated — not yet observed green).

## 2. Test suite green (ISSUE-031) — ✅ PASS

- `bun run verify` exit 0, 2026-11-20: **Test Files 53 passed | 1 skipped (54);
  Tests 512 passed | 2 todo (514)** — includes the ISSUE-121–126 feature wave
  (BM25 retrieval + eval harness, inbox collaboration, analytics truth, agent
  rollback, knowledge-gap mining, durable job queue + outbox). Evidence:
  `mission/state.json` GATE-03 (EV-15-1/15-2 pin the 2026-11-16 371-test run;
  suite growth since is that wave).

## 3. Load-validate green (D18/D18b memory law) — ✅ PASS (last run 2026-11-16)

- `bash scripts/load-validate.sh` contract: Phase A 12 warm routes → `A_fail=0`,
  Phase B 4 real Arabic AI turns → `B_fail=0`, Phase C 8×60s anon RSS sampling —
  steady ≤1.6GB, 0 kernel kills. Last green: 0 failed requests, anon steady
  **1.35–1.57GB** (D18a, `mission/state.json` EV-17-1). Re-run transcript lives
  beside this file when re-gated.
- Re-run recipe (2026-11-17): Phase A's demo-login 404s on the production
  standalone unless the serving instance is booted with `DEMO_MODE=true`
  (auth demo endpoints are disabled in prod mode by design — `.env.example:20`);
  boot the standalone with that var for the duration of the run, then restart
  clean. Phase B/C are unaffected (public widget paths).

## 4. Security checklist (ISSUE-012/013/009/025/011) — ✅ PASS

- **Webhooks** (ISSUE-012): `docs/security-endpoint-audit.md` — 86 routes
  triaged (2026-11-13), zero unverified-payload mutations; routes added since
  (job-queue/outbox era) are unaudited — re-triage filed as ISSUE-127;
  WhatsApp replay pins (`tests/integration/whatsapp-replay.test.ts`).
- **Auth cookies** (ISSUE-013): **D30** — bearer fallback removed, cookie-only
  session; threat model `docs/security-threat-model.md` §3–5; regression pins in
  `tests/integration/session-management.test.ts`.
- **CSP** (ISSUE-009/025): nonce + `'strict-dynamic'`, no unsafe-inline
  (`src/lib/csp.ts`; probe re-verified 2026-11-16, 4 pins green in
  `tests/unit/csp.test.ts`).
- **Secrets** (ISSUE-011): `.env*` git-ignored except `.env.example`; no secret
  patterns in the example; `SECURITY.md` (PVR) + Dependabot + weekly report-only
  `bun audit`. Residuals: real disclosure email + first Dependabot run deferred
  to first GitHub sync (tracked in ISSUE-036 notes).

## 5. Backups drill evidence (ISSUE-016) — ✅ PASS

- D22 drill: restore **9ms**, boot-to-health **3s**, RPO 6h
  (`docs/runbooks/backup-restore-runbook.md`, GATE-08, EV-26-1).

## 6. Runbooks exist (ISSUE-021) — ✅ PASS

- `docs/runbooks/`: server-down, gateway-5xx, db-locked-migration,
  memory-pressure, rollback, backup-restore (+ index). Production runbook
  values (URLs) land with the deploy hop (GATE-06).

## 7. API contract published (ISSUE-033) — ✅ PASS

- `docs/api/`: `public-v1.yaml` + `widget.yaml` + README, linked from the
  README documentation table.

## 8. External-blocker status table — 🔴 ALL BLOCKED (honest reds)

| Issue | Blocker | Status | Exact missing prerequisite |
|---|---|---|---|
| ISSUE-027 | Live Saudi PSP (BLK-2) | **blocked** | Moyasar/PayTabs/Tap credentials (test keys + live account) |
| ISSUE-028 | ZATCA e-invoicing | **blocked** | Legal/tax review + ZATCA sandbox credentials; Phase 1-vs-2 scope decision |
| ISSUE-029 | PDPL compliance (BLK-6) | **blocked** | Data-map doc + legal sign-off (machinery shipped) |
| ISSUE-030 | WhatsApp live (BLK-3) | **blocked** | Meta app review, WABA production number, permanent token, approved templates |
| ISSUE-014 | Postgres migrations (BLK-7) | **blocked** | Provision Postgres staging (depends BLK-1) |
| ISSUE-015 | Object storage (BLK-5) | **blocked** | Bucket + credentials (raw uploads currently parse-to-chunks only) |
| ISSUE-094 | Platform deploy hop (BLK-1, **critical**) | **blocked** | Platform-side fix of instant-500 on publish (repo chain proven healthy) |

## 9. DECISIONS entries (ADR log) — ✅ PASS

- `docs/decisions/DECISIONS.md`: **D1–D38** (D37 reserved-never-issued) —
  every architectural change in the backlog has an ADR; latest D38 (durable
  job queue + transactional outbox, ISSUE-126).

## 10. Type/lint strictness + container hardening (ISSUE-032/034) — ✅ PASS (harness) / ⬜ UNVERIFIED (container)

- `@typescript-eslint/no-explicit-any: error`, strict TS5, verify chain green
  (item 2). Container: Dockerfile `USER bun` + `HEALTHCHECK /api/health` +
  `BOOTSTRAP_DB` opt-in; D33 lifecycle harness-verified (drain→exit 0,
  crash→exit 1) — **implemented-not-verified at container level** (no Docker
  daemon in sandbox; first CI/local docker run is the validator).

---

## Gate cross-reference (mission/state.json, 2026-11-17)

| Gate | Mandatory | Status | Checklist item |
|---|---|---|---|
| GATE-01 Requirements | yes | pass | — |
| GATE-02 Critical journeys | yes | pass | — |
| GATE-03 Suite green | yes | pass | §2 |
| GATE-04 Security | yes | pass | §4 |
| GATE-05 Performance | yes | **pass** | §3 + `perf:budget` 159.0/190KB shared, 1083.7/1150KB client (EV-17-2/EV-21-1) |
| GATE-06 Prod infra & deploy | yes | **fail** | §8 (BLK-1) |
| GATE-07 Monitoring | yes | unverified | Sentry wired (ISSUE-019); live-DSN drill pending |
| GATE-08 Backups | yes | pass | §5 |
| GATE-09 Legal & privacy | yes | unverified | §8 (028/029) |
| GATE-10 Docs (non-mandatory) | no | pass | §6, §7 |
| GATE-11 Revenue & messaging | yes | **fail** | §8 (027/030) |

**Readiness: 6/10 mandatory gates pass.**

> **Refresh note (2026-11-20, ISSUE-129):** counts above re-measured (54 test
> files / 512 passed); gate statuses re-read from `mission/state.json` —
> unchanged (6 pass / 2 fail / 2 unverified). Follow-ups filed: ISSUE-127
> (route re-triage), ISSUE-128 (a11y re-run runners). Verdict stands.

## Verdict — **NO-GO** (honest, per ISSUE-036's own law)

Blocking for production: **BLK-1 platform deploy hop (critical)** + the six
external prerequisites in §8 + GATE-07 (live-DSN drill) + §1 CI observation +
§10 container-level verification. **None of these are resolvable inside this
sandbox**; every sandbox-resolvable item is green with linked evidence. The
gate re-runs from ISSUE-036's text once BLK-1 clears and external credentials
land — a no-go verdict with precise blockers is a successful completion of
this issue.
