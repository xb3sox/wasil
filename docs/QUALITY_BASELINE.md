# Quality baseline — tests, budgets, audits & the readiness gate

The **single living quality document** (ISSUE-131), consolidating five
point-in-time audit docs — A11Y_AUDIT, TRACEABILITY_MATRIX, READINESS_CHECKLIST,
PERF_BASELINE, SECURITY_ENDPOINT_AUDIT — plus observability (§7, absorbed from
`OBSERVABILITY.md` by ISSUE-132); originals frozen whole in `docs/archive/`
(adoption-time evidence preserved there; current truth lives
here). Sections 3 and 4 carry **append-only addenda**: ISSUE-127 appends
endpoint-triage rows, ISSUE-128 appends dated a11y results. Live machine state:
`mission/state.json` via `/api/mission` (release law D28).

## 1. Test suite (ISSUE-031)

- **Current (2026-11-29, ISSUE-135):** `bun run verify` exit 0 —
  **Test Files 66 passed | 1 skipped (67); Tests 715 passed | 2 todo (717)**
  — the vitest suite owns `tests/**/*.test.ts` only; the browser E2E
  journey suite (`tests/e2e/*.spec.ts`, MS-16/ISSUE-135) runs separately
  via `bun run e2e` (14 journeys, green 2026-11-29 — see §1a). Evidence:
  `mission/state.json` GATE-03 + EV-16-1.
- **§1a — Browser E2E journey harness (MS-16 local leg, ISSUE-135 / D46):**
  `bun run e2e` = the pinned `playwright@1.65.1` (browsers
  `~/.cache/ms-playwright`, rev 1255) against the LIVE dev server
  (`:3000`, reuse-first; never boots a build — D18b). Coverage: the
  landing matrix **AR/EN × light/dark × mobile(390px)/desktop** (lang/dir
  from the `wasil_lang` cookie, dark via the `theme` localStorage key —
  the app toggle's own mechanism — next-themes `defaultTheme="light"`
  ignores OS colorScheme for fresh visitors), a differential
  reduced-motion contract (0.01ms blanket + `animation:none` utility
  guard vs named keyframes), auth journeys (AR+EN: wrong password stays
  with a field error + no session cookie → seeded credentials → shell
  mounts), inbox triage (list → conversation → reply → send → resolve
  banner) and the public chat share page (AR desktop + mobile — real SSE
  AI turn, structural reply assert). **Memory law:** workers=1, no
  trace/screenshot artifacts, `settle()` windows between page classes —
  an un-settled first-hit inbox-view compile OOM-killed the dev server
  once (anon 2.88GB vs the watchdog's 15s samples; fixed in-harness,
  incident recorded in the issue). **CI execution BLOCKED (BLK-4
  billing)** — the workflow is deliberately untouched; wire the browser
  job only when CI can actually run it. 2FA leg out (no seeded
  authenticator account — credential law).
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
| `totalClientBudgetKB` | **1250 KB** | 1033.3 (2026-11-16) | +11.3% at adoption; re-based 2026-11-21 (see drift log). |

**Drift note (2026-11-20, ISSUE-129):** EV-21-1 (2026-11-17, commit `24b4723`)
measured the client tree at **1083.7 KB** gzip (~50 KB above baseline; the
ISSUE-116–126 wave landed between measurements) — effective headroom vs the
1150 KB ceiling is now ~6%. Re-measure and re-baseline at the next platform
publish (D18b forbids sandbox builds); move the budget only with a
same-commit justification.

**Budget move (2026-11-21, ISSUE-127 P10):** `totalClientBudgetKB` 1150 →
**1250 KB** (+8.7%), same-commit with this doc + `perf-budgets.json`.
Measured **1204.3 KB** on the 2026-11-21 03:11 platform artifact (P9-era
code, 55 chunks) — the 2026-11-17→21 growth (1083.7 → 1204.3, +120.6 KB)
comes from the ISSUE-116–133 feature waves (dashboard capabilities + the
ISSUE-127 marketing/instrument rework), not from any new heavyweight client
dependency: `sharedRoot` stayed at 158.9 KB and no new client packages were
added (the P7–P10 diffs are React-state + CSS only). New headroom ≈ 3.8% —
the next feature that adds a client dep of consequence must trim or split
chunks, not drift the ceiling again. Re-measure at the next platform publish
(the artifact for P10+ will carry the true post-P10 number; the P10 delta
is ~1 KB gzip of React-state code).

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
`axe-core` injected inline. **Runner scripts (ISSUE-128, in-repo):**
`scripts/a11y/{axe-audit,axe-auth,icon-sweep}.mjs` (+ `_lib.mjs`) — ESM,
run with plain `node`; devDependencies `playwright` + `axe-core`; browsers
via `bunx playwright install chromium` once per machine
(`PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1` in CI — the a11y suite does not run
there). Memory law (D18b): first-hit route compilation raises dev-server
RSS — scan dashboard views in batches of ≤4 and let the watchdog settle
between batches; `A11Y_SETTLE=2500` avoids transient contrast hits on
surfaces with entrance animations (the hero's FloatBadge fade).

```bash
node scripts/a11y/axe-audit.mjs http://localhost:3000            # landing
node scripts/a11y/axe-auth.mjs workspace-admin@wasil.ai demo1234 "/" "/?view=inbox" "/?view=agents" "/?view=settings" "/?view=channels" "/?view=knowledge" "/?view=leads" "/?view=appointments" "/?view=analytics" "/?view=billing"
node scripts/a11y/axe-audit.mjs http://localhost:3000/login
node scripts/a11y/axe-audit.mjs http://localhost:3000/help
node scripts/a11y/axe-audit.mjs http://localhost:3000/chat/public-demo
node scripts/a11y/icon-sweep.mjs workspace-admin@wasil.ai demo1234 # icon-button labels
# dark mode: prefix A11Y_DARK=1 (theme-aware surfaces)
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

**Addendum — 2026-11-21 full re-run (ISSUE-128, runners now in-repo).**
First scan post-ISSUE-116–126 wave and axe 4.14 surfaced 7 violation
classes across the matrix; all fixed in the same issue, then re-scanned
clean:

| Surface | Light (WCAG 2.x A/AA) | Dark |
|---|---|---|
| `/` landing (AR-RTL SSR) | **0** violations | **0** |
| `/login` · `/help` · `/chat/public-demo` | **0** each | **0** each |
| All 10 dashboard views (`/?view=*`) | **0** each | **0** each |
| Icon-only button sweep (14 surfaces) | **0** unnamed | — |

**Total: 0 critical/serious, light + dark, all surfaces, axe 4.14**
(runner: `scripts/a11y/*.mjs`). Fixes that landed (all in ISSUE-128):

- `aria-required-children` (critical): kit `ItemGroup` dropped `role="list"`
  (plain div — Item is used inside dropdown menus where list semantics are
  wrong; real lists use `<ul>`).
- `nested-interactive`: hero chat mock's composer `<input readOnly
  tabIndex={-1}>` under the `role="img"` mock → plain div (pure chrome).
- `label-content-name-mismatch`: language toggles (marketing header, login,
  chat header) compose `aria-label` as `${visibleText} — ${description}`;
  the ⌘K command-palette trigger drops its custom label (rendered content
  IS the name — a custom label without the visible ⌘K trips the rule);
  leads-table row buttons drop `aria-label` (name = row text; dead
  `leads.viewAria` dict keys removed both locales).
- `aria-prohibited-attr`: Recharts pie `Cell`s gain `role="img"` beside
  `aria-label` (overview + analytics).
- `aria-hidden-focus`: stat-card sparkline wrapper no longer `aria-hidden`
  (Recharts' internal `tabindex="-1"` layers under aria-hidden trip the
  rule; unlabeled silent layers are harmless exposed).
- `color-contrast`: kit tabs inactive trigger `text-foreground/60` →
  `text-muted-foreground`; kit alert descriptions `…/90` → full semantic
  color (info/warning/success); chat share page status line + timestamps
  `gray-400` → `gray-500` (fixed-light palette).
- Landing hero FloatBadge mid-fade contrast hit = scan-timing artifact
  (documented in the runner header: `A11Y_SETTLE=2500`).

Visual QA (audit/issue-128/): settings tabs light+dark, billing alert
light+dark, chat header, landing hero — VLM-reviewed intact/aligned;
impeccable detector: zero detections on all 13 changed files.

**Addendum — 2026-11-27 full re-run (ISSUE-107 P3-6, a11y R2 sweep).**
First scan post-ISSUE-127/122/133 waves surfaced 4 violation classes; all
fixed in the same pass, then re-scanned clean:

| Surface | Light (WCAG 2.x A/AA) | Dark |
|---|---|---|
| `/` landing · `/login` · `/help` · `/chat/public-demo` | **0** each | **0** each |
| All 10 dashboard views (`/?view=*`) | **0** each | **0** each |
| Icon-only button sweep (14 surfaces) | **0** unnamed | — |
| Focus-trap audit — all 6 app sheets | **pass** (see below) | — |

**Total: 0 critical/serious, light + dark, all surfaces, axe 4.14.**
Fixes that landed (all in ISSUE-107 P3-6):

- `aria-hidden-focus` (serious, landing): the features-bento usage chart
  wrapper was `aria-hidden` while Recharts' internal `tabindex="-1"` layers
  stayed focusable — the exact ISSUE-128 kpi-tile class. Wrapper exposed;
  the sr-only span above keeps the chart described.
- `aria-valid-attr-value` (critical, inbox): the ISSUE-127 C1 status
  segment used kit Tabs with NO TabsContent — every trigger emitted a
  dangling `aria-controls` idref. Replaced with the shared `FilterChips`
  primitive (ToggleGroup single = radiogroup semantics + roving tabindex;
  also unifies the filter grammar with agents/leads/appointments/knowledge/
  audit; `itemClassName="px-2.5"` keeps the narrow-pane wrap at tab-era
  height — default padding wrapped to 5 lines in the ~200px pane).
- `label-content-name-mismatch` (serious, sidebar): org-switcher +
  user-menu triggers carried aria-labels that cannot embed the visible
  identity (the DOM spans concatenate without separators — "…للعطورGrowth…"
  — and axe word-tokenizes, so any composed label breaks token
  contiguity; sandbox headless Chromium additionally lacks Arabic fonts,
  so the pixel-ligature check drops Arabic text nodes from visible text,
  making the two environments disagree). Fix: name-from-content in
  expanded/mobile (rule no longer applies — WCAG 2.5.3 satisfied by
  construction), aria-label only when the rail clips the identity to zero
  width (`state === "collapsed"`).
- `color-contrast` (serious ×2): ErrRetry's outline Button inherited
  `text-destructive` from the destructive Alert (4.43:1 at 12.8px) →
  `text-foreground` (the retry action is not a warning label); KPI
  DeltaChip label `opacity-75` inside tinted chips (2.97–3.13:1 at 12px) →
  full `text-muted-foreground` (passes on all /10 tints both themes).

**Focus-trap audit (6 sheets — leads, contacts, appointments, mission
panel, agent source-preview, inbox mobile details):** each opened via its
real trigger, initial focus landed inside the sheet content, 15 Tab presses
never escaped the trap, Escape closed the sheet, and focus returned
outside. All 6 pass. (Scripted probes were session-temporary and removed;
runner scripts `axe-audit/axe-auth/icon-sweep` remain the §3 contract.)

Known non-a11y observation (pre-existing, ISSUE-122 vintage, NOT a
regression): at pane widths < ~230px the inbox queue segment
(Mine/Unassigned/All) overflows by ~29px (nowrap + shrink-0 buttons);
fits at the 288–320px design width. Recorded for a future layout pass.

## 4. Security endpoint triage (ISSUE-012 · re-triage — ISSUE-127)

Every route accepting payloads from callers outside the authenticated
dashboard session. **100 of 100 `route.ts` files triaged** — 86 on
2026-11-13; the 14 added since re-triaged 2026-11-21 (addendum below).
**Conclusion (2026-11-13 triage, reaffirmed 2026-11-21): zero endpoints
mutate state on unverified payloads.** Companion: root `SECURITY.md` — threat
model §1–§8 (trust boundaries; it does not duplicate this table).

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

**Addendum — 2026-11-21 re-triage (ISSUE-127): routes 87–100.** All 14 route
files added since the 2026-11-13 triage (git `--diff-filter=A` archaeology:
commits 053a934, 1c5bb44, d082f38, 6ef3424, fbe3fc8, 6b8dd37, 07b1b07),
classified against the same external-payload bar. **Zero new unauthenticated
mutation surfaces** — every route sits behind the T1 dashboard-session
boundary (`requireAuth`/`requireUser`/`requirePlatformAdmin` + CSRF proof
D15 + server-side org scoping). Five routes the re-triage found without
direct regression pins gained them: `tests/integration/retriage-pins.test.ts`
(+18 tests — access matrices, tenant isolation, validation, and the
invite-replay fail-close on `/api/team/accept`: a burned invite re-accept is
an honest 404, never a second membership mint).

| Endpoint | Caller | Credential mechanism | Verdict / action |
|---|---|---|---|
| `POST /api/team/accept` (ISSUE-107) | Signed-in invitee | Session + invite token hash-at-rest (`sha256Field`); email-binding (forwarded token → 403); plan cap; 10/h rate limit; burned-invite replay → 404 | Verified fail-closed; **pinned** |
| `POST /api/conversations/[id]/rate` | Staff | SUPPORT_AGENT session + org-scope + zod; AI-messages-only rule | Verified; **pinned** |
| `POST /api/agents/[id]/retrain` | Managers | AGENT_MANAGER session + org-scope + `kadd` 20/min; URL re-fetch SSRF-guarded (`fetchPublicPage`) | Verified; **pinned** |
| `GET /api/contacts` | Staff | SUPPORT_AGENT session + org-scope; bounded search/pagination params | Verified; **pinned** |
| `GET /api/platform/funnels` (ISSUE-110 P7) | Platform staff | `requirePlatformAdmin`; read-only; demo orgs excluded | Verified; **pinned** |
| `GET /api/mission` (ISSUE-098) | Platform staff | `requirePlatformAdmin`; read-only snapshot, `no-store`; no route mutations (state via repo + reconcile) | Verified; pinned (`mission-route.test.ts`) |
| `GET/POST /api/labels` · `PATCH/DELETE /api/labels/[id]` (ISSUE-122) | Staff / managers | SUPPORT_AGENT / AGENT_MANAGER sessions + org-scope + zod + 50/org cap + P2002→409 | Verified; pinned (`inbox-collab.test.ts`) |
| `GET /api/conversations/assignees` (ISSUE-122) | Staff | SUPPORT_AGENT session + org-scope; least-privilege id+name projection, VIEWER excluded | Verified; pinned (`inbox-collab.test.ts`) |
| `GET /api/agents/[id]/versions` + `/[version]` · `POST /api/agents/[id]/rollback` (ISSUE-124) | Managers | AGENT_MANAGER session + org-scope; stored-snapshot re-validation (`validateForPublish`); P2002 retry arbitration | Verified; pinned (`agent-rollback.test.ts`) |
| `GET` · `DELETE /api/auth/sessions(/[id])` (ISSUE-046) | The user themselves | `requireUser`; rate-limited; revoke scoped `{id,userId}`; no `tokenHash` exposure | Verified; pinned (`session-management.test.ts`) |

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
| Data integrity / migrations / rollback | A6; D22; `docs/RUNBOOKS.md` (§DB_LOCKED_MIGRATION, §ROLLBACK); `scripts/{backup,restore}.sh` | §4 approval matrix **P**; backup-first |
| Performance / release engineering | §2 risk tiers; D18/D23; load-validate gate (§7 DoD) | `scripts/load-validate.sh` **A** (hot paths) |
| Accessibility | A9; §3 above; DoD axe gate | Browser E2E + detector **P** |
| Compatibility (AR-RTL / EN-LTR, 390px) | A9; AGENTS.md styling laws; D11 | Browser E2E AR+EN light/dark mobile **P** — `tests/e2e/` local leg shipped (ISSUE-135/D46, EV-16-1); CI tier blocked (BLK-4) |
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
> marketing-honesty article added) · ISSUE-127 (§4 re-triage addendum —
> routes 87–100; suite 55 files / 530 passed / 2 todo).

## 6. Production readiness gate (ISSUE-036 — living gate surface)

Maintained going forward here (absorbed from READINESS_CHECKLIST, ISSUE-131);
re-runs from ISSUE-036's text. Machine state: `mission/state.json` (11 gates,
D28) via `/api/mission`. **An unchecked box is a valid, honest gate outcome —
a false go is a failure.**

**Baseline: 2026-11-17 (counts refreshed 2026-11-28 @ 9b4afd6): verify exit 0 (63
files, 693 passed / 2 todo) · `/api/health` 200 · readiness 6/10 mandatory
gates · verdict: NO-GO.**

- [ ] **1. CI green incl. build (ISSUE-004)** — 🔴 BLOCKED BY ACCOUNT BILLING:
  repo is on GitHub (`xb3sox/wasil`) and `ci.yml` triggers on every push
  (i18n → lint → typecheck → build → perf:budget → Sentry sourcemaps →
  artifacts; test; e2e-smoke 12 Phase-A targets; BUN 1.3.14 pinned) — but
  **every CI run dies at runner start** with the platform billing error
  ("payments failed or spending limit", 2026-11-29 API diagnosis: 34/34
  failed, zero steps executed; Dependabot's GitHub-hosted runs pass 15/15 —
  account billing, not the workflow). CI has never been green here. Fix:
  Billing & plans → re-run latest on main; draft PR #15
  (`nox/ci-minute-savings`, 3 jobs → 1 runner) cuts spend. Local builds stay
  banned (D18b).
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
  6h (D22, GATE-08, EV-26-1; runbook `docs/RUNBOOKS.md` §BACKUP_RESTORE_RUNBOOK).
- [x] **6. Runbooks exist (ISSUE-021)** — 6 playbooks in one file
  (`docs/RUNBOOKS.md`, merged ISSUE-132); production URL values land with the
  deploy hop.
- [x] **7. API contract published (ISSUE-033)** — `docs/api/` (`public-v1.yaml`
  + `widget.yaml` + README), linked from the README docs table.
- [ ] **8. External blockers — 🔴 LIVE-CREDENTIAL/LEGAL LEGS (issues closed,
  legs honest red):** ISSUE-027 **closed** — PSP adapter shipped (D43:
  Stripe byte-parity + Moyasar Saudi PSP); live PSP credentials absent →
  revenue leg stays blocked (BLK-2) · ISSUE-028 ZATCA (legal review +
  credentials; adapter prereqs 014 ✅ 027 ✅ now clear) · ISSUE-029 PDPL
  (data-map doc + legal sign-off; machinery shipped) · ISSUE-030 WhatsApp
  live (Meta review, WABA, permanent token) · ISSUE-014 **closed** —
  Postgres migration path shipped (D41; sqlite leg verified, pg legs
  executed-in-CI pending allowance/staging, BLK-4/7) · ISSUE-015 **closed**
  — storage interface shipped (D42; local backend verified E2E, s3
  provisioning = deploy-time config; BLK-5 resolved) · ISSUE-094 platform
  deploy hop (BLK-1, critical — repo chain proven healthy).
- [x] **9. DECISIONS entries (ADR log)** — D1–D43 (D37 reserved-never-issued);
  latest D43 (payments provider adapter — Stripe parity + Moyasar PSP,
  ISSUE-027); also D41 Postgres provider-per-environment (014), D42 storage
  interface (015).
- [ ] **10. Type/lint strictness + container hardening (032/034)** — strict
  TS5 + `no-explicit-any: error` green (harness); container `USER bun` +
  `HEALTHCHECK` + D33 lifecycle harness-verified — **implemented-not-verified
  at container level** (no Docker daemon in sandbox; first CI/local docker
  run is the validator).

**Gate cross-reference (mission/state.json, 2026-11-17; reconciled
  2026-11-28 — MS-25 → implemented, BLK-5 → resolved, BLK-4 re-scoped to
  Actions allowance):** GATE-01 Requirements ✅ · GATE-02 Critical journeys ✅ ·
  GATE-03 Suite ✅ (§1) · GATE-04 Security ✅ (§4) · GATE-05 Performance ✅ (§2
  + budget run 159.0/190 · 1083.7/1150) · GATE-06 Prod infra ❌ (BLK-1) ·
  GATE-07 Monitoring ⬜ (Sentry wired, live-DSN drill pending) · GATE-08
  Backups ✅ · GATE-09 Legal ⬜ (028/029) · GATE-10 Docs (non-mandatory) ✅ ·
  GATE-11 Revenue ❌ (027 closed but BLK-2 PSP creds; 030 BLK-3).

**Verdict — NO-GO (honest, per ISSUE-036's own law).** Blocking: BLK-1
platform deploy hop (critical) + the six external prerequisites (§8) +
GATE-07 live-DSN drill + CI observation + container-level verification. None
resolvable inside this sandbox; every sandbox-resolvable item is green with
linked evidence. A no-go verdict with precise blockers is a successful
completion of the gate.

**Re-run 2026-11-29 @ 7e8e6cf (CI diagnosis, token-authenticated API):** the
Actions allowance narrative is now precise — workflows trigger on every push
but **every CI job dies at runner start** ("recent account payments have
failed or your spending limit needs to be increased"). 34/34 CI runs failed
with zero steps executed; the 15 green runs are Dependabot's GitHub-hosted
jobs (free tier), proving the workflow file is fine — it is account billing.
**CI has never been green on this repo.** Single unblocking action (account
owner): GitHub Settings → Billing & plans → fix payment / raise limit →
re-run latest CI on main; merge draft PR #15 first to cut spend. Verdict
unchanged: **NO-GO** (BLK-1 critical + live PSP/WhatsApp/ZATCA/PDPL legs +
GATE-07 drill + this billing block + container verification).

**Re-run 2026-11-28 @ 9b4afd6 (post 014/015/107/027 wave):** verify exit 0
(693 passed / 2 todo, 63 files) · lint 0 errors · typecheck exit 0 ·
`/api/health` 200 · mission reconcile 0 warnings (MS-25 → implemented EV-25-1,
BLK-5 → resolved, BLK-7 re-scoped, BLK-4 → Actions-allowance-exhausted).
Verdict unchanged: **NO-GO** — BLK-1 (critical) + live PSP/WhatsApp/ZATCA/
PDPL legs + GATE-07 live-DSN drill + CI run (allowance) + container-level
verification. Sandbox-resolvable items: all green.

### Addenda (append-only)

_Gate re-runs append dated verdict blocks below (ISSUE-036 re-runs from its
own text once BLK-1 clears)._

## 7. Observability — health probes, error tracking & alert policy

Absorbed from `docs/OBSERVABILITY.md` by ISSUE-132 (which had merged
`observability/UPTIME.md` ISSUE-020 + `observability/SENTRY.md` ISSUE-019 by
ISSUE-131; originals frozen whole in `docs/archive/`). Consumers of §7.1:
`scripts/dev-watchdog.sh`, `scripts/load-validate.sh`, external uptime
monitors, restart orchestrators.

### 7.1 Uptime & health probes — liveness/readiness contract

#### Endpoints

| Endpoint        | Kind      | Status           | Body keys (frozen)                              | DB access |
| --------------- | --------- | ---------------- | ----------------------------------------------- | --------- |
| `GET /api`      | Liveness  | always `200`     | `ok`, `service`                                 | never     |
| `GET /api/health` | Readiness | `200` up / `503` down | `ok`, `service`, `checks.db`, `latencyMs` (+ additive keys only) | `SELECT 1` every call |

- **Liveness** answers "is the process up?" — reserved for restart orchestrators
  (Kubernetes `livenessProbe`, Docker healthcheck). It never gates traffic and never
  touches the DB, so it cannot flap.
- **Readiness** answers "can this instance serve?" — the DB round-trip decides
  `200`/`503`. A briefly busy DB makes the instance read as not-ready (correct:
  monitors stop sending traffic; orchestrators do **not** restart on readiness
  failures).
- Both endpoints send `Cache-Control: no-store` — probes must never be served from a
  cache.

#### Deep check (opt-in)

`HEALTH_CHECK_AI=1` adds an additive `checks.ai` key (`"up" | "down"`) to
`/api/health`: a bounded chat-completion probe (≤2s hard timeout via abort + race,
default OFF). **Do not enable it on monitors that poll readiness every 60s and page on
failures** — a provider hiccup would then page humans even though the app is healthy.
Use it for dashboards/demos where you want provider visibility in the same payload.

The existing keys and status semantics are frozen; additive keys only, never renamed
(`scripts/dev-watchdog.sh` and `scripts/load-validate.sh` parse these responses).

#### External uptime monitoring (vendor-neutral recommendation)

- Any HTTP monitor that can poll a URL and alert on status codes works
  (e.g. UptimeRobot/Better Uptime/self-hosted Gatus — no vendor lock-in required).
- Poll **`GET /api/health`** (readiness) every **60s** from outside the network.
- **Alert after 2 consecutive non-200 responses** (one missed poll must not page).
- Poll **`GET /api`** (liveness) from restart orchestrators only — not from alerting.
- Do not enable `HEALTH_CHECK_AI=1` on paging monitors (see above).

#### Status logic (unchanged from pre-ISSUE-020)

- `/api/health`: DB `SELECT 1` ok → `200 {ok:true, checks.db:"up"}`; DB error →
  `503 {ok:false, checks.db:"down"}`. `latencyMs` = round-trip duration.
- Non-fingerprinting payload holds (F-20): no version, no uptime seconds.

### 7.2 Sentry wiring, release tagging & alert policy (ISSUE-019)

Server/client error tracking is **inert unless a DSN is set** — dev,
self-host and sandbox run with zero SDK work. Every statement below reflects
the code as wired; nothing about real dashboard behavior is claimed from a
sandbox that has no DSN (the test-event drill in §7.2 below documents what must be
pasted once a DSN exists).

#### What is wired today

| Surface | File | Gate | Behavior |
|---|---|---|---|
| Server init | `src/instrumentation.ts` | `SENTRY_DSN` set | `Sentry.init` with `release` (`SENTRY_RELEASE`), `environment`, `tracesSampleRate: 0.1`; request-error hook (`onRequestError`) captures route failures (OBS-1) |
| Client boundary init | `src/app/error.tsx`, `src/app/global-error.tsx` | `NEXT_PUBLIC_SENTRY_DSN` set | lazy `Sentry.init` (+ `release` = `NEXT_PUBLIC_SENTRY_RELEASE`) then `captureException(error)` |
| CSP | `src/lib/csp.ts`, `next.config.ts` | `NEXT_PUBLIC_SENTRY_DSN` set | `connect-src` gains `https://*.sentry.io` **conditionally** — CSP is byte-identical when the DSN is absent (verified: `rg -n "sentry.io" next.config.ts src/lib/csp.ts` shows both gates) |
| Retention / lifecycle | `src/instrumentation.ts` + `src/lib/server/lifecycle.ts` | — | untouched by Sentry (D33, OBS-4) |

#### Source-map strategy (CI-only, req 1)

`next build` runs on GitHub runners only (D18b bans local builds beside the
dev server), so source maps upload in the CI `verify` job right after Build:

- Step "Upload Sentry source maps" runs `bunx @sentry/cli sourcemaps upload
  --org … --project … --release <git sha> .next/static`
- **Strictly additive**: without the `SENTRY_AUTH_TOKEN` repo secret the step
  prints a skip line and exits 0 — tokenless builds succeed unchanged.
- Secrets: `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` are GitHub
  repo secrets, never runtime env (documented in `.env.example`).

#### Release tagging (req 2)

`SENTRY_RELEASE` = **git sha** everywhere, one value across three surfaces:

1. Server boot: `SENTRY_RELEASE` env read in `instrumentation.ts`
2. Client init: `NEXT_PUBLIC_SENTRY_RELEASE` env (same value, public side)
3. CI upload: `${{ github.sha }}` — identical sha

Naming is consistent with the release flow (ISSUE-005): tags are `vX.Y.Z`,
images are tagged `X.Y.Z`/`X.Y`/sha — Sentry groups on the **sha** because
deploys are image-digest-addressed; the GitHub Release body carries the same
sha. Set `SENTRY_RELEASE=$(git rev-parse HEAD)` and
`NEXT_PUBLIC_SENTRY_RELEASE=$(git rev-parse HEAD)` in the deploy environment
at boot (documented in `.env.example`).

#### Alert policy (req 3)

Thresholds below are the **starting policy** — tune after the first month of
real signal. Vendor wording kept factual; exact UI paths differ per Sentry
version.

| Alert | Condition (starting point) | Why this shape | Lands where |
|---|---|---|---|
| Error-rate spike | > 50 issues/hour **or** 5× the trailing 7-day hourly median for 15 min | Catches incidents (bad deploy, provider outage) that many small alerts would bury; 7-day median self-adjusts to traffic | Ops email/Slack channel; owner: platform on-call |
| New issue notification | every new issue with ≥ 3 events in 24h | Low-noise gate — one-off noise (bots, extensions) never alerts, real defects repeat | Same channel; owner: platform on-call |
| p95 latency (traces) | p95 > 2 s over 30 min on money routes (`/api/conversations`, widget message, `/api/auth/*`) | Ties to the product promise (24/7 customer service); per-route not global so a slow admin page never pages | Same channel; owner: platform on-call |
| New release health | crash-free session rate < 99% in the hour after a deploy | Deploys are the highest-risk moments (ISSUE-005 flow); an immediate check catches regressions within the hour | Same channel; owner: deployer |

Owner placeholder: **platform on-call** (single-team project; revisit when a
second team exists). All alerts target the same ops channel to keep one
triage surface.

#### Test-event drill (req 4 — documented, requires a real DSN)

Run this once after setting the DSNs in a non-sandbox environment, and paste
both dashboard links into the release PR:

1. **Server throw**: with `SENTRY_DSN` + `SENTRY_RELEASE=$(git rev-parse HEAD)`
   set, boot the production standalone, then trigger any route that surfaces an
   unhandled error (e.g. call a dev-gated throwing route or temporarily
   add `throw new Error("sentry-drill")` behind a feature flag) — expect the
   issue in the dashboard with environment = `production` and release = the
   booted sha.
2. **Client throw**: with `NEXT_PUBLIC_SENTRY_DSN` +
   `NEXT_PUBLIC_SENTRY_RELEASE` set, open the app, force the error boundary
   (same drill flag client-side) — expect the capture from
   `src/app/error.tsx` with the same release value.
3. **CSP check (req 5)**: with the public DSN set, confirm zero
   `connect-src` violations in the console while events send; with it unset,
   diff the served CSP against the DSN-less baseline — must be
   byte-identical (the gate is conditional at both build sites).

**Sandbox honesty**: no DSN here, so the drill above has never been executed; the wiring
is verified structurally (grep/typecheck) and the drill is the first
post-DSN step.

#### Self-verification (executed 2026-11-16)

```
rg -n "SENTRY_DSN|SENTRY_RELEASE" src/instrumentation.ts src/app/error.tsx .env.example
rg -n "sentry.io" next.config.ts src/lib/csp.ts     # conditional gates intact
rg -n "sourcemaps|AUTH_TOKEN" .github/workflows/ci.yml
bun run lint && bun run typecheck
```

### Related

- Runbooks consuming §7.1: `docs/RUNBOOKS.md` (ISSUE-021 — gateway-5xx,
  server-down drills). Gate re-check: ISSUE-036 (§6 above).
  Logger tags health 503s: ISSUE-018.
