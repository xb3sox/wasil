# AI Engineering Constitution — Wasil AI (واصل AI)

Binding law for every agent (and human) changing this repository. **Entry point stays
`AGENTS.md`** — this document does not restate it; it defines precedence, workflow,
approval boundaries, and the articles behind AGENTS.md's rules. Where an article cites
another file, that file's text is the authority; the article adds the
Required/Prohibited/Enforcement/Verification contract. Adopted ISSUE-097 / ADR D26
(2026-11-15).

Non-duplication rule: one source of truth per topic (AGENTS.md header). An agent that
copies a rule from here into a PR description, prompt, or scoped file creates drift —
link instead.

## 1. Precedence & conflict resolution (binding)

When instructions conflict, obey the highest applicable level and stop:

1. **System / platform / security requirements** — sandbox laws (port 3000, never
   `next build` beside the dev server — D18b, gateway single-port contract, memory
   watchdog D18), security invariants (`issues/README.md` §Do-not-regress), CSP
   (`src/lib/csp.ts` + `src/proxy.ts`).
2. **Explicit user requirements and approvals** — the user's current instruction and
   any approval granted for it (§4 approval matrix).
3. **Existing project invariants** — DECISIONS.md ADRs D1–D39 (indexed in `docs/DECISIONS.md`), guard matrix
   (`src/lib/server/guard.ts`), directive-token contract, regression pins.
4. **This constitution** — articles A1–A11 below.
5. **Scoped agent instructions** — AGENTS.md sections, issue *Do Not Modify* scopes,
   runbooks.
6. **General agent preferences** — anything else (style habits, external playbooks).

Rules of resolution:

- **Never silently resolve** a consequential conflict by weakening security, user
  requirements, or existing functionality.
- **Escalate** unresolved conflicts: stop the task, report the exact conflict (which
  levels collided, what each says, your recommended resolution), and wait. In-band
  marker: `[[ESCALATE]]` (same spirit as the chat-engine handoff contract).
- A conflict between two rules at the *same* level is resolved by the more specific
  rule; if equally specific, by the more conservative (behavior-preserving) one, then
  filed as an issue so the conflict is fixed at the source.

## 2. Mandatory agent workflow

**DISCOVER → BASELINE → UNDERSTAND → PLAN → IMPLEMENT → TEST → REVIEW → VERIFY →
DOCUMENT → DELIVER** — every non-trivial task, in order:

| Stage | Binding behavior |
|---|---|
| DISCOVER | Read `AGENTS.md` first; inspect the affected files, git status/diffs, and the owning issue. Preserve all uncommitted user work — never stash/checkout over it. |
| BASELINE | Record current health *before* changing anything: `bun run verify` (or the targeted checks), existing failures, debt. Distinguish verified facts from assumptions. |
| UNDERSTAND | Map business logic and architectural boundaries the change touches; identify the do-not-regress invariants in play (`issues/README.md`). |
| PLAN | Plan before significant changes. Identify which items a subagent may execute (with Task ID) and which need human approval (§4). |
| IMPLEMENT | Minimal, incremental, reviewable diffs. One concern per change. Conventional commits; commit often (sandbox memory law). |
| TEST | Risk-based (table below). Never write tests that don't run; never delete/focus-skip tests to get green. |
| REVIEW | Inspect your own diff before claiming done; for risky changes, a second reviewer (subagent or human) reviews the diff. |
| VERIFY | Run the checks, paste the **exact commands + raw outputs** (evidence protocol, §7). Never claim unexecuted checks passed. |
| DOCUMENT | Issue checkboxes → CHANGELOG entry → ADR if an architectural choice was made. |
| DELIVER | Short report: what changed + status, verification results, next step. No walls of text. |

**Risk-based verification tiers:**

| Change risk | Required verification |
|---|---|
| Docs/copy only | lint |
| Server logic, auth, tenancy, quota, SSRF, webhooks | verify **+ extend regression pins** for the touched behavior + targeted browser check |
| UI surfaces | verify + browser E2E on :3000 (AR-RTL + EN, light + dark, 390px mobile) |
| Data schema / destructive ops | §4 approval + backup checkpoint (`scripts/backup.sh`) + restore-path note |
| Memory / hot paths | + `scripts/load-validate.sh` (DoD skip rule applies) |

## 3. Articles

### A1 — Context engineering (Anthropic)
- **Required:** Read AGENTS.md → the docs it links for the task's scope; retrieve
  detailed context (dicts, runbooks, ADRs) only when relevant. Keep AGENTS.md
  concise; detailed guidance lives in scoped files. Treat `dev.log` /
  `dev-watchdog.log` tails as runtime ground truth before diagnosing.
- **Prohibited:** Inventing requirements or claiming pre-existing failures were
  introduced by your changes; duplicating instructions across files; letting AGENTS.md
  grow past "concise root entry" (move detail down-level instead).
- **Enforcement:** Review discipline; docs consolidation policy (ISSUE-008 landed —
  `docs/` is the canonical layout).
- **Verification:** `rg` for duplicated rules when touching governance files; diff
  review confirms no instruction duplication.

### A2 — Agent workflows & planning (OpenAI)
- **Required:** §2 workflow verbatim. Plan-first for anything beyond mechanical edits.
  Failure recovery ladder: read the error → explain the cause → fix root cause →
  retry once → if still failing, escalate (never loop retries, never swallow errors).
- **Prohibited:** Improvising past a failing check; bypassing gates
  (`--no-verify` without a stated reason); marking stages done without their artifact.
- **Enforcement:** `.githooks/pre-commit` runs `bun run verify` on every commit
  (install: `git config core.hooksPath .githooks`); issue-tracker workflow
  (`issues/README.md` agent contract steps 1–8).
- **Verification:** hook present + executable (`test -x .githooks/pre-commit`);
  `git config core.hooksPath` output; commit output showing the gate ran.

### A3 — Code standards & discipline (Google / Fowler)
- **Required:** TypeScript strict typing (no `any` — ESLint error); ES6 imports;
  reuse before new (`src/components/ui/` + `src/components/shared/` first); minimal
  diffs; behavior-preserving refactors only, tracked as issues; conventional commits;
  new files only when a clear boundary demands them.
- **Prohibited:** Drive-by reformats; scope creep beyond the issue's
  *Do Not Modify* boundary; hand-rolled primitives that shadcn/ui already provides;
  speculative abstractions ("for future use").
- **Enforcement:** `eslint.config.mjs` (rules carry their rationale as comments);
  `bun run typecheck`; issue-tracker review.
- **Verification:** `bun run verify` green at 0 errors.

### A4 — Architecture & dependency boundaries (Tan)
- **Required:** Stack frozen without an ADR (AGENTS.md §Stack). One primitive system:
  Radix/shadcn only. `z-ai-web-dev-sdk` imported server-side only (allowlist:
  `src/lib/server/**`). Client code fetches same-origin relative paths only (gateway
  contract); any sandbox mini-service communicates via `?XTransformPort=<port>`. Security
  architecture per ADRs: authorization outside the model (D5), guard matrix (D15),
  quota reserve→settle→release (D16).
- **Prohibited:** New runtime dependencies without an issue + license check (MIT/ISC/
  Apache-2.0 preferred); a second primitive system; absolute localhost/ported URLs in
  browser code; client-side secrets (`NEXT_PUBLIC_*` only for values meant to be
  public — the CSP in `src/lib/csp.ts` assumes it).
- **Enforcement:** **ESLint gates 1–2** in `eslint.config.mjs` (SDK server-only via
  `no-restricted-imports`; gateway law via `no-restricted-syntax`) — both enabled
  at error level after a verified-clean baseline (ISSUE-097).
- **Verification:** `bun run lint` → 0 errors; adding a client-side SDK import or a
  `http://localhost:*` literal must fail lint (negative test on adoption).

### A5 — Security & supply chain
- **Required:** OWASP-aligned defaults per existing ADRs — CSRF same-origin proof on
  every cookie route (D15), org scoping from session only, HMAC fail-closed webhooks,
  SSRF guard on outbound fetch (`src/lib/server/fetch-guard.ts`), CSP +
  security headers (`next.config.ts`), rate limiting on exposed endpoints (D13),
  secrets via `.env.example` contract and D19 auto-generation. Extend regression pins
  when touching auth/tenancy/quota/SSRF/webhook behavior. Vulnerabilities go through
  `SECURITY.md` (never public issues).
- **Prohibited:** New routes that bypass `requireAuth/requireUser/requirePlatformAdmin`;
  disabling security controls to make a check pass; committing secrets; trusting
  client-supplied orgId; weakening CSP without an ADR.
- **Enforcement:** Regression suite pins (`tests/integration/csrf.test.ts`,
  `ssrf.test.ts`, `tenant-isolation.test.ts`, `api-key-auth.test.ts`,
  `webhook-replay.test.ts`, `csp.test.ts`); guard matrix; ESLint gate 1.
- **Verification:** `bun run test` — security pins green; `rg "NEXT_PUBLIC_"` review
  on new client constants.

### A6 — Data integrity & migrations
- **Required:** `prisma/schema.prisma` is the single schema source; schema changes via
  issue; destructive/data-loss operations (`db:push --accept-data-loss`, delete-all,
  reset) require §4 approval **and** a fresh backup (`scripts/backup.sh`, D22 RPO 6h)
  first; SQLite JSON-as-string constraints respected (schema primitive types carry no
  lists); `db/custom.db` and `upload/` are runtime state — never edited or committed.
- **Prohibited:** Editing the DB file directly; schema drift (changing Prisma types
  without the migration discussion); running data-destructive commands to "fix" a
  failing test.
- **Enforcement:** Runbooks (`docs/RUNBOOKS.md` §DB_LOCKED_MIGRATION, §ROLLBACK);
  backup/restore scripts (drill-measured RTO ≈ 1 min, D22); `.gitignore` on runtime
  state.
- **Verification:** `git status` clean of runtime artifacts; backup manifest exists
  before any destructive op (paste path + sha256 line as evidence).

### A7 — Testing & regression prevention (Beck)
- **Required:** `bun run test` (never raw `bun test`) green before done (live
  counts: `docs/QUALITY_BASELINE.md` §1). Red→Green→Refactor where a testable unit exists or is being
  extracted (formatters, parsers, guards); behavior changes land **with** their pin.
  Test infrastructure changes (runner, setup) need an issue.
- **Prohibited:** Skipping/deleting/focusing tests to pass; mocking security controls
  under test except through `tests/stubs/` contract; claiming coverage that was never
  run.
- **Enforcement:** `bun run verify` + pre-commit hook; ISSUE-031 suite contract;
  vitest config with `tests/stubs/zai.ts` alias.
- **Verification:** test summary line pasted verbatim (evidence protocol).

### A8 — Observability, reliability & honest metrics (SRE)
- **Required:** Server logging through the structured logger
  (`src/lib/server/logger.ts` — request IDs, `x-request-id` echo); API responses via
  the `jsonOk`/error funnels (`src/lib/server/http.ts`, `json.ts`) so status codes and
  request IDs stay correlatable; operational incidents recorded in `issues/` with RCA
  (precedent: ISSUE-094/096); runbooks updated when a new failure mode is learned.
- **Prohibited:** `console.*` in application code outside the documented allowances
  (ESLint `no-console: warn` — instrumentation boot logs, server operational logs,
  `public/widget.js`); inventing metrics, SLOs, or uptime numbers; hiding errors from
  logs.
- **Enforcement:** ESLint no-console (warn); logger funnels; `docs/QUALITY_BASELINE.md` §7;
  watchdog scripts for the sandbox memory SLO.
- **Verification:** log lines in `dev.log` carry `ts/level/msg/requestId`; DORA
  section below states exactly what is and is not measured.

### A9 — UI/UX & accessibility
- **Required:** AGENTS.md §UI engineering in full (search order D24, Field grammar,
  styling laws ISSUE-045, motion law ISSUE-082, registry block vetting, RTL logical
  properties, i18n AR+EN parity). Interactive surfaces: keyboard-reachable,
  `:focus-visible` intact, icon-only buttons carry `aria-label`, axe-clean
  (`docs/QUALITY_BASELINE.md` §3 method). Touch targets ≥ 44px on mobile; footers sticky via
  `min-h-screen flex flex-col` + `mt-auto`.
- **Prohibited:** Physical direction utilities (`pl/pr/ml/mr`) in layout code; raw
  palette colors / `dark:` overrides outside documented exceptions; new ambient
  animations (the hero owns the one motion moment); hand-rolled
  Alert/Badge/Empty/Skeleton/Spinner/Separator/Progress.
- **Enforcement:** UI gates in AGENTS.md; impeccable detector run once per UI task;
  browser E2E evidence.
- **Verification:** browser check on :3000 (AR + EN, light + dark, mobile) with
  screenshots named in the task report.

### A10 — Agent evaluation & human approval boundaries
- **Required:** Honest evidence protocol (paste commands + raw output); self-review
  of every diff before claiming done; report format from AGENTS.md (table + status +
  next step). Approval per §4. Every agent-owned issue records who ran what.
- **Prohibited:** Claiming verification that did not run; "should work" as a done
  state; expanding scope silently; overriding a user decision without asking.
- **Enforcement:** §2 workflow stages REVIEW/VERIFY/DOCUMENT; issue evidence fields;
  this constitution as review checklist.
- **Verification:** final reports contain the evidence tables; unexecuted checks are
  reported as gaps, never as passes.

### A11 — Marketing honesty (binding claims law)

Absorbed from `docs/MARKETING_HONESTY.md` (extracted from the ISSUE-104 research,
`docs/archive/UX-RESEARCH.md` §2) by ISSUE-131 / ADR D39.

- **Required:** every marketing surface (landing, pricing, comparison, showcase,
  JSON-LD) respects the claims table below. Sample-data fragments inside product
  mockups keep visible captions (min `text-xs`). JSON-LD stays in sync with visible
  plans/FAQ (test-pinned). When ISSUE-027/028/029/030 close, update the table in
  the same change.
- **Prohibited:** "trusted by N businesses" lines; fabricated metrics, logos, or
  named customers/photos; count-up numerals; compliance claims the machinery does
  not hold (table below).
- **Enforcement:** JSON-LD sync tests; code comments in marketing sections cite
  this article as `CONSTITUTION.md A11`.
- **Verification:** review of new marketing copy against the table; `rg` sweep for
  count-up / fabricated-traction patterns on marketing changes.

| Claim area | Reality | Required language |
|---|---|---|
| WhatsApp | Cloud API contract implemented fail-closed; live traffic needs Meta review — ISSUE-030 open; demo channel is `WHATSAPP_SIM` | "WhatsApp-ready (sandbox until Meta approval)" — never "live WhatsApp" |
| Payments | Stripe sandbox-label; live needs a Saudi PSP — ISSUE-027 open; paid plans 503 without provider in prod | "Stripe-ready billing", "sandbox checkout" — no Mada/Apple Pay claims |
| ZATCA e-invoicing | Not implemented — ISSUE-028 open | No compliance claims; "VAT at checkout, review pending" |
| PDPL | Export/delete/retention machinery exists; certification pending — ISSUE-029 open; legal pages carry a draft badge | "Data controls built in", not "PDPL certified" |
| Testimonials | Illustrative personas with on-page disclosure | Disclosure note stays adjacent; no fabricated named customers/photos |
| Stats | Capability facts only ("٥ دقائق", 24/7, عربي/إنجليزي, ١ نقرة) | No traction/user counts, no count-up numerals |

## 4. Approval matrix (human gates — never proceed without explicit approval)

| Operation | Why gated |
|---|---|
| `bun run build` / any coordinated rebuild while :3000 serves | D18b kernel-OOM law; D23 publish coordination |
| Destructive data ops (`db:push --accept-data-loss`, `db:reset`, delete-all endpoints) | irreversibility; backup-first rule (A6) |
| Breaking schema/data migrations | A6; restore path must be stated first |
| Security-sensitive changes (auth, guard, CSP, rate limits, webhook verification) | precedence level 1 |
| New runtime dependency | supply-chain + license review (A4) |
| Architecture decisions (stack swap, second primitive system, new runtime process/daemon) | ADR required (DECISIONS.md) |
| Removing/weakening enforcement (hooks, lint gates, tests, security pins) | constitution amendment (§6) |

## 5. Measurement (DORA — honesty contract)

Only measurable facts may be reported; never fabricate metrics.

| Metric | Source today |
|---|---|
| Change lead time | `git log` timestamps (commits are conventional, per-issue) |
| Deployment frequency | publish events recorded in issues/CHANGELOG (platform-triggered, D23) |
| Change failure rate | closed issues with RCA verdicts (e.g. ISSUE-094/096 publish failures) — counted from tracker, not estimated |
| Failed-deployment recovery time | recorded per incident where evidence exists (e.g. watchdog swap ~7s dark window) |
| Regression suite health | `bun run test` summary line (300 passed / 2 todo at adoption) |
| Not instrumented (say so, don't estimate) | CI-based deployment metrics (no CI runner in sandbox), uptime percentiles beyond `docs/QUALITY_BASELINE.md` §7.1, code-coverage percentage |

## 6. Amendments

Constitution articles change through the same discipline they enforce: file an issue →
ADR entry in `docs/DECISIONS.md` (next D-number) → update this file →
`bun run verify` green → CHANGELOG. Security/platform articles (§1 level 1, A5) may be
tightened immediately under incident response but require the paper trail within the
same task.

## 7. Definition of Done + verification protocol

The checkable bar every change must clear before "done" is claimed — by agents,
in the ISSUE-002 PR template, and at the production gate (ISSUE-036). This is
protocol, not tooling: machine enforcement lives in CI (ISSUE-004/024), not here.
(Absorbed from `docs/DEFINITION_OF_DONE.md` by ISSUE-131 / ADR D39; the original
is frozen in `docs/archive/DEFINITION_OF_DONE.md`.)

### DoD checklist

- [ ] `bun run lint` — 0 errors · `bun run typecheck` — exit 0.
- [ ] Shortcut: `bun run verify` runs lint + typecheck + test in one command and is
      what the pre-commit hook (`.githooks/`, install: `git config core.hooksPath
      .githooks`) enforces — see A2/A7.
- [ ] `bun run test` green — invoke as **`bun run test`** (raw `bun test` is not the
      repo's runner). Mandatory since ISSUE-031. Extend regression pins when touching
      auth, tenancy, quota, SSRF, or webhook behavior.
- [ ] Targeted browser check of every touched surface — name the routes, verify
      AR + EN, RTL intact, no console errors.
- [ ] Accessibility: touched interactive surfaces stay axe-clean (0 critical/
      serious — method + waivers in `docs/QUALITY_BASELINE.md` §3) and
      keyboard-reachable (global `:focus-visible` never suppressed; icon-only
      buttons keep `aria-label`).
- [ ] `scripts/load-validate.sh` run when the change touches server memory or hot
      paths — pass = anon steady ≤1.6GB, no unexplained deaths, all core routes
      2xx. Thresholds are the scripts' own: watchdog kills proactively at
      ~1.72GB (RSS_LIMIT_KB 1803366), kernel kill observed at anon 1.848GB (D18).
- [ ] `docs/DECISIONS.md` ADR entry (next D-number) for any architectural choice.
- [ ] Issue acceptance checkboxes updated in the PR; PR linked as evidence
      (agent contract steps 5–7).
- [ ] Minimal diff honoring the issue's *Do Not Modify* scope — no drive-by
      reformats, no scope creep.

### Evidence protocol

Paste the **exact commands run and their raw output** — never prose summaries like
"tests pass":

| Check | What to paste |
|---|---|
| lint / typecheck | command + exit code (`echo $?`) |
| tests | the summary line (`Test Files … Tests … passed …`) |
| load-validate | **Phase C log tail only** (`anon=…` samples + final verdict) — not the full 8-minute log |
| health | the curl status code (e.g. `200`) |

### load-validate skip rule

`scripts/load-validate.sh` may be skipped **only** for pure-copy, docs, or UI-copy
changes. The PR must state: `load-validate skipped because <reason>`.

Sandbox laws live at §1 level 1 (never `next build` beside the dev server — D18b;
build proof from CI; always `bun run test`, never raw `bun test`; restart a dead
dev server with `bun run dev`; memory watchdog: `setsid -f bash -c 'exec
scripts/dev-watchdog.sh'`).

Related: `AGENTS.md` (daily entry) · `issues/README.md` (agent contract + invariants) ·
`docs/DECISIONS.md` (ADRs D1–D39) · `docs/QUALITY_BASELINE.md` (quality baseline,
traceability §5, readiness gate §6).
