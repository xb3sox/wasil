# Quality baseline — tests, budgets, audits & the readiness gate

The **single living quality document** (ISSUE-131), consolidating five
point-in-time audit docs — A11Y_AUDIT, TRACEABILITY_MATRIX, READINESS_CHECKLIST,
PERF_BASELINE, SECURITY_ENDPOINT_AUDIT — whose originals are frozen whole in
`docs/archive/` (adoption-time evidence preserved there; current truth lives
here). Sections 3 and 4 carry **append-only addenda**: ISSUE-127 appends
endpoint-triage rows, ISSUE-128 appends dated a11y results. Live machine state:
`mission/state.json` via `/api/mission` (release law D28).

## 1. Test suite (ISSUE-031)

- **Current (2026-11-20, ISSUE-129 stamp 05ad252):** `bun run verify` exit 0 —
  **Test Files 53 passed | 1 skipped (54); Tests 512 passed | 2 todo (514)** —
  including the ISSUE-121–126 wave (BM25 + eval harness, inbox collaboration,
  analytics truth, agent rollback, knowledge-gap mining, durable job queue +
  outbox). Evidence: `mission/state.json` GATE-03.
- Pin-extension rule: touching auth, tenancy, quota, SSRF, or webhook behavior
  **extends the regression pins in the same change** (constitution §7, A7).
- Never raw `bun test`; never delete/focus tests to get green.

## 2. Performance budgets & baseline (ISSUE-024)

Budgets gate in CI: `bun run perf:budget` (`scripts/perf-budget.ts`) fails the
verify job on breach. **Rule (not code): a PR that moves a budget in
`perf-budgets.json` MUST update this section in the same commit.**

| Budget | Ceiling | Baseline | Headroom rationale |
|---|---|---|---|
| `sharedRootBudgetKB` | **190 KB** | 159.0 (2026-11-16) | +19.5%: absorbs React/Next framework churn and root-layout client additions; tight enough that a heavyweight client dep in the root layout turns CI red. |
| `totalClientBudgetKB` | **1150 KB** | 1033.3 (2026-11-16) | +11.3% at adoption (~117 KB ≈ one medium feature chunk). |

**Drift note (2026-11-20, ISSUE-129):** EV-21-1 (2026-11-17, commit `24b4723`)
measured the client tree at **1083.7 KB** gzip (~50 KB above baseline; the
ISSUE-116–126 wave landed between measurements) — effective headroom vs the
1150 KB ceiling is now ~6%. Re-measure and re-baseline at the next platform
publish (D18b forbids sandbox builds); move the budget only with a
same-commit justification.

### Method & environment (comparability contract)

- **Build**: production `bun run build` (Next.js 16.1.3, Turbopack, React 19,
  Bun 1.3.14), `DATABASE_URL=file:./baseline-build.db`, `DEMO_MODE=false`,
  dev server stopped first (D18b). **Metric**: gzip transfer estimate —
  `zlib.gzipSync` over each chunk, summed. **Reproduce**: stop dev/watchdog →
  `bun run build` → `bun run perf:budget` (CI runs the same script after its
  own build — the live gate).
- **Why these two metrics:** Next 16 Turbopack emits neither a per-route
  First-Load-JS table nor `app-build-manifest.json`, so the gate measures
  artifacts directly: the shared root floor (guards framework/layout bloat)
  and the total client tree (any route's regression trips it — the practical
  D2 single-route-SPA guard). Per-route attribution is unavailable on this
  toolchain; extend the script when Next restores a per-route manifest —
  never bypass the gate.
- **Lab metrics (LCP/INP/CLS):** no throttled-browser run exists in this
  environment — **no numbers recorded, none invented**. First-run procedure:
  serve the standalone (`bun .next/standalone/server.js`, dev off), Chrome
  DevTools 4× CPU + Fast 3G (landing) / no throttle (dashboard via demo
  login), 3 samples each, medians for `/`, `/chat/public-demo`, `/help`,
  dashboard shell. Indicative budgets: LCP ≤ 2.5 s, CLS ≤ 0.1, INP ≤ 200 ms.
- **Assets:** fonts are self-hosted via `next/font` (D29, ISSUE-035 landed —
  `src/app/layout.tsx:3,8`); the historical Google-Fonts-link + subsetting
  handoff is resolved. Images: 3 raw `<img>` with alt text, zero `next/image`
  usage, largest public assets icons/logos under ~40 KB (2026-11-13 record).
  Re-baseline after the next platform publish.

## 3. Accessibility (ISSUE-023 · re-run contract — ISSUE-128)

**Method:** the sandbox `@axe-core/cli` cannot run (no Chrome for Selenium);
the equivalent engine runs headless via Playwright + the project's
`node_modules/axe-core` injected inline. **Runner-script status (ISSUE-129):**
the original runners lived outside the repo (`/home/z/.scripts-tmp/`) and no
longer exist — recreate them inside the repo (`scripts/a11y/`) and re-run:
**ISSUE-128 (open)**.

```bash
# Preserved procedure (paths recreated by ISSUE-128):
node scripts/a11y/axe-audit.js http://localhost:3000            # landing
node scripts/a11y/axe-auth.js workspace-admin@wasil.ai demo1234 "/" "/?view=inbox" "/?view=agents" "/?view=settings" "/?view=channels" "/?view=knowledge" "/?view=leads" "/?view=appointments" "/?view=analytics" "/?view=billing"
node scripts/a11y/axe-audit.js http://localhost:3000/login
node scripts/a11y/axe-audit.js http://localhost:3000/help
node scripts/a11y/axe-audit.js http://localhost:3000/chat/public-demo
node scripts/a11y/icon-sweep.js                                 # icon-button labels
```

**Status (2026-11-13 scan — pre-dates the ISSUE-116–126 wave):**

| Surface | Light (WCAG 2.x A/AA) | Dark |
|---|---|---|
| `/` landing (AR-RTL SSR) | **0** violations (24 passes) | **0** (24) |
| `/login` · `/help` · `/legal/*` · `/chat/public-demo` | **0** each | **0** (login) · standalone pages always light |
| All 10 dashboard views (`/?view=*`) | **0** each | **0** across all 12 theme-aware surfaces |

**Total: 0 critical/serious, light + dark, all surfaces.** Fixes that landed:
login contrast 4.26→~4.9:1 (`/90` alpha); Recharts pie sectors `Cell
aria-label` (keyboard-navigable + named — `aria-hidden` wrapper was wrong);
settings `<dl>` illegal Separator children → `border-t` (HTML validity >
primitive dogma, ISSUE-072 precedent); channels embed-snippet `<pre>`
`tabIndex={0}` + focus ring + `ch.snippetAria` label.

**Keyboard walkthroughs (2026-11-13, per-stop focus evidence):** landing
skip-link + anchor-nav focus management; login (autoFocus, full Tab order,
Enter submits); 2FA challenge (armed + walked + disarmed via the real API);
inbox triage (list → takeover → reply → resolve with AlertDialog); public chat
send end-to-end. No traps; every stop focus-visible.

**Icon-only buttons:** 41 `size="icon"` callsites checked — 38 carry
`aria-label`; 3 verified false positives (anchor child with label+title;
calendar day-button text content; never-imported kit SidebarTrigger).

**Focus-visible baseline (deliberate non-change):** no global `:focus-visible`
rule — `* { outline-ring/50 }` colors the default outline on every element
plus 57 component-level `focus-visible:ring-*` rules; a global rule would
double-ring. Revisit at the next focus-CSS pass.

**Waivers: none.**

### Addenda (append-only — ISSUE-128 target)

_New dated results sections append below this line; never edit recorded
results._

## 4. Security endpoint triage (ISSUE-012 · re-triage — ISSUE-127)

Every route accepting payloads from callers outside the authenticated
dashboard session. **86 of 100 `route.ts` files triaged (2026-11-13)**; the
untriaged remainder are session/CSRF-guarded dashboard routes (`guard.ts`
D15, org scoping server-side only) plus routes added after the triage
(job-queue/outbox era + mission surfaces — **unaudited: re-triage filed as
ISSUE-127**). **Conclusion (2026-11-13 triage): zero endpoints mutate state on
unverified payloads.** Companion: `SECURITY_THREAT_MODEL.md` (trust
boundaries; it does not duplicate this table).

**Raw-body requirement (binding on all future webhooks):** signatures are
computed over the **exact received bytes** — `await req.text()` into a
variable BEFORE any JSON parsing; verify over that string. Proof:
`billing/webhook/route.ts` (:69 precedes `constructEventAsync` :72),
`webhooks/whatsapp/route.ts` (:123 precedes HMAC :124-128); both refuse > 1 MB
before buffering (413).

| Endpoint | Caller | Credential mechanism | Verdict / action |
|---|---|---|---|
| `POST /api/billing/webhook` | Stripe | HMAC over raw bytes via `constructEventAsync` (billing/webhook/route.ts:72, `STRIPE_WEBHOOK_SECRET`); 400 on bad sig :75-77; 503 unconfigured :57-58; 413 oversize :66 | Verified fail-closed. No code change. |
| `POST /api/webhooks/whatsapp` | Meta Cloud API | `X-Hub-Signature-256` HMAC, constant-time compare (webhooks/whatsapp/route.ts:122-128); 401 missing/bad :117,:128; 503 unconfigured :112-114; 413 :121 | Verified fail-closed + replay tolerance (below). |
| `GET /api/webhooks/whatsapp` | Meta handshake | timing-safe `hub.verify_token` match via `verifyTokenHash` SHA-256 (:31-42) + legacy timing-safe compare (:57-63); rate-limited 30/60s (:31); 403 otherwise | Verified. |
| `POST /api/v1/messages` | External API consumers | Bearer `wasil_` key — hashed lookup, org resolution, scope + suspension gate in `requireApiKey` (integrations.ts:32+; route:43) | Verified. |
| `POST /api/widget/[publicId]/messages` | Website visitors | 64-hex session token, hash-at-rest — conversation row matched on `sessionTokenHash` (widget/[publicId]/messages/route.ts:60); publicId-scoped agent | Verified. |
| `GET|POST /api/widget/[publicId]/config|rate` | Website visitors | publicId read-only config; CORS `assertAllowedOrigin` (agent-utils.ts:159); rate POST bound to an existing tokened conversation | Verified. |
| `POST /api/cron/retention` | Scheduler | Timing-safe `CRON_SECRET` compare (cron/retention/route.ts:29-33); 404 missing/mismatch; disabled in production without secret; DEMO_MODE exemption removed (R3) | Verified. |
| `GET /api/health` · `/api/config` · `/api/billing/plans` | Anonymous | None — read-only, no state mutation, no PII | Safe by construction. |

**Replay posture:** Stripe — naturally idempotent (event ids + applied-state
skip + R3 stale-event guards; redelivery is a no-op). WhatsApp — three layers:
window skip (`REPLAY_WINDOW_SEC` 300 s), seen-id cache on the success path
(transient skips stay unmarked so Meta redelivery still processes), and
`Message.providerMessageId` unique dedupe as permanent backstop. Pins:
`tests/integration/whatsapp-replay.test.ts`. **Known limitation:** seen-cache
is per-instance memory (single-node truth; DB dedupe makes multi-instance
drift harmless) — Redis unification is ISSUE-010/017.

### Addenda (append-only — ISSUE-127 target)

_New verified triage rows append below this line with a date stamp; never
edit recorded rows._

## 5. Traceability — philosophies → controls → evidence

Maps the eight source philosophies of the constitution (ISSUE-097 / D26) to
implemented rules, enforcement, and adoption-time evidence (2026-11-15;
refreshed ISSUE-131). **A** = automated · **P** = protocol/review.

| # | Philosophy | Constitution | Implemented rules & files | Enforcement |
|---|---|---|---|---|
| 1 | **Lauren Tan — Deterministic Engineering** | §1 ladder; A3, A4 | `eslint.config.mjs` (rationale comments; A4 boundary gates 1–2), strict TS, stack freeze (D1) | **A** lint errors block; **A** pre-commit hook |
| 2 | **Anthropic — Context Engineering** | A1 | concise `AGENTS.md`, `docs/DECISIONS.md` D1–D39, `issues/` tracker, runbooks, non-duplication rule, docs map (D27) | **P** review discipline; duplicate-rule `rg` sweep on governance edits |
| 3 | **OpenAI — Agent Workflows** | §2; A2, A10 | stage table + risk tiers; agent contract 1–8; failure ladder (explain→fix→retry once→escalate) | **A** `.githooks/pre-commit` runs `bun run verify`; **P** issue evidence fields |
| 4 | **Google — Engineering Discipline** | A3, A10 | conventional commits; minimal diff + Do-Not-Modify scopes; CODEOWNERS (`* @z`); self + second review | **P** PR/issue review; **A** lint/typecheck floor |
| 5 | **DORA — Systems Thinking** | §5 | honest-metrics contract (sources named; uninstrumented declared, never estimated); publish-failure RCAs | **P** honesty contract; tracker as data source |
| 6 | **Kent Beck — TDD** | A7 | vitest suite (54 files incl. security pins); extend-pins rule; `tests/stubs/zai.ts` contract | **A** verify includes suite; **P** pin-extension review |
| 7 | **Martin Fowler — Refactoring** | A3 | behavior-preserving-only; refactor debt as issues; one concern per change | **P** issue scoping; **A** tests prove preservation |
| 8 | **Google SRE — Reliability** | A8; §4 gates | structured logger + request IDs; JSON funnels; watchdog + memory law (D18/D18b); backups D22; runbooks; approval gates | **A** scripts + no-console warn; **P** incident RCA |

**Cross-cutting domains:**

| Domain | Binding file(s) | Enforcement |
|---|---|---|
| Security / threat modeling / OWASP | A5; `SECURITY.md`; CSP (`src/lib/csp.ts` + `src/proxy.ts`); `guard.ts`/`fetch-guard.ts`/`ratelimit*.ts`; §4 above | Regression pins **A** |
| Data integrity / migrations / rollback | A6; D22; `runbooks/{DB_LOCKED_MIGRATION,ROLLBACK}.md`; `scripts/{backup,restore}.sh` | §4 approval matrix **P**; backup-first |
| Performance / release engineering | §2 risk tiers; D18/D23; load-validate gate (§7 DoD) | `scripts/load-validate.sh` **A** (hot paths) |
| Accessibility | A9; §3 above; DoD axe gate | Browser E2E + detector **P** |
| Compatibility (AR-RTL / EN-LTR, 390px) | A9; AGENTS.md styling laws; D11 | Browser E2E AR+EN light/dark mobile **P** |
| Human–agent collaboration | §4 approval matrix; A10; `[[ESCALATE]]` | Issue evidence + report format **P** |
| Marketing honesty | A11 (absorbed ISSUE-131); JSON-LD sync tests | Test pins + review **P/A** |

**Honest limitations:** implemented + verified — ESLint gates 1–2, `verify`
script, pre-commit hook (live-run at adoption). Protocol-only — browser E2E
tiers, axe gate, ADR requirement, approval matrix. Not instrumented — CI
runner observation (sandbox has none), coverage %, uptime percentiles
(declared in constitution §5; never estimated).

> Refreshes: ISSUE-102 (D27–D28 postdate snapshot; mission state
> machine-checkable via `bun run mission:reconcile --with-tests`, pinned by
> `mission-compute.test.ts` + `mission-route.test.ts`) · ISSUE-129 (D1–D38;
> suite 54 files / 512 passed / 2 todo; CSP single-sourced `src/proxy.ts`
> post-ISSUE-119 rename) · ISSUE-131 (this consolidation; ADR D39; A11
> marketing-honesty article added).

## 6. Production readiness gate (ISSUE-036 — living gate surface)

Maintained going forward here (absorbed from READINESS_CHECKLIST, ISSUE-131);
re-runs from ISSUE-036's text. Machine state: `mission/state.json` (11 gates,
D28) via `/api/mission`. **An unchecked box is a valid, honest gate outcome —
a false go is a failure.**

**Baseline: 2026-11-17 (counts refreshed 2026-11-20): verify exit 0 (54
files, 512 passed / 2 todo) · `/api/health` 200 · readiness 6/10 mandatory
gates · verdict: NO-GO.**

- [ ] **1. CI green incl. build (ISSUE-004)** — ⬜ UNKNOWABLE HERE: workflows
  on disk (`ci.yml`: i18n → lint → typecheck → build → perf:budget → Sentry
  sourcemaps → artifacts; test; e2e-smoke 12 Phase-A targets; BUN 1.3.14
  pinned); no git remote/`gh` in sandbox, D18b bans local builds — first
  GitHub Actions run is the designated validator.
- [x] **2. Test suite green (ISSUE-031)** — §1 above.
- [x] **3. Load-validate green (D18/D18b)** — Phase A 12 warm routes `A_fail=0`,
  Phase B 4 real Arabic AI turns `B_fail=0`, Phase C 8×60s anon RSS steady
  1.35–1.57GB ≤ 1.6GB, 0 kernel kills (last run 2026-11-16, EV-17-1). Re-run
  recipe: boot standalone with `DEMO_MODE=true` for Phase A's demo-login, then
  restart clean.
- [x] **4. Security checklist (012/013/009/025/011)** — §4 above + D30
  cookie-only sessions (threat model §2–5) + nonce CSP 4 pins green +
  `.env` hygiene + `SECURITY.md`/Dependabot (first runs deferred to first
  GitHub sync).
- [x] **5. Backups drill (ISSUE-016)** — restore 9ms, boot-to-health 3s, RPO
  6h (D22, GATE-08, EV-26-1; runbook `docs/runbooks/BACKUP_RESTORE_RUNBOOK.md`).
- [x] **6. Runbooks exist (ISSUE-021)** — 6 playbooks + index
  (`docs/runbooks/`); production URL values land with the deploy hop.
- [x] **7. API contract published (ISSUE-033)** — `docs/api/` (`public-v1.yaml`
  + `widget.yaml` + README), linked from the README docs table.
- [ ] **8. External blockers — 🔴 ALL BLOCKED (honest reds):** ISSUE-027 live
  Saudi PSP (PSP credentials) · ISSUE-028 ZATCA (legal review + sandbox
  credentials) · ISSUE-029 PDPL (data-map doc + legal sign-off; machinery
  shipped) · ISSUE-030 WhatsApp live (Meta review, WABA, permanent token) ·
  ISSUE-014 Postgres (staging provisioning, depends BLK-1) · ISSUE-015 object
  storage (bucket + credentials) · ISSUE-094 platform deploy hop (BLK-1,
  critical — repo chain proven healthy).
- [x] **9. DECISIONS entries (ADR log)** — D1–D39 (D37 reserved-never-issued);
  latest D39 (docs core-merge, ISSUE-131).
- [ ] **10. Type/lint strictness + container hardening (032/034)** — strict
  TS5 + `no-explicit-any: error` green (harness); container `USER bun` +
  `HEALTHCHECK` + D33 lifecycle harness-verified — **implemented-not-verified
  at container level** (no Docker daemon in sandbox; first CI/local docker
  run is the validator).

**Gate cross-reference (mission/state.json, 2026-11-17; re-read 2026-11-20 —
unchanged):** GATE-01 Requirements ✅ · GATE-02 Critical journeys ✅ · GATE-03
Suite ✅ (§1) · GATE-04 Security ✅ (§4) · GATE-05 Performance ✅ (§2 + budget
run 159.0/190 · 1083.7/1150) · GATE-06 Prod infra ❌ (BLK-1) · GATE-07
Monitoring ⬜ (Sentry wired, live-DSN drill pending) · GATE-08 Backups ✅ ·
GATE-09 Legal ⬜ (028/029) · GATE-10 Docs (non-mandatory) ✅ · GATE-11 Revenue
❌ (027/030).

**Verdict — NO-GO (honest, per ISSUE-036's own law).** Blocking: BLK-1
platform deploy hop (critical) + the six external prerequisites (§8) +
GATE-07 live-DSN drill + CI observation + container-level verification. None
resolvable inside this sandbox; every sandbox-resolvable item is green with
linked evidence. A no-go verdict with precise blockers is a successful
completion of the gate.

### Addenda (append-only)

_Gate re-runs append dated verdict blocks below (ISSUE-036 re-runs from its
own text once BLK-1 clears)._
