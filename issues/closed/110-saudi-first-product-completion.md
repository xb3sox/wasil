---
name: "ISSUE-110 — Saudi-first product completion: sandbox isolation, mission restriction, commercial truth, onboarding reliability, journey QA, funnel measurement"
id: "ISSUE-110"
labels: ["epic:product-quality", "epic:security", "production-grade", "priority:critical"]
depends_on: ["ISSUE-107", "ISSUE-108", "ISSUE-109"]
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-110 — 9-phase product-completion plan (sandbox isolation → funnel measurement)

> **Directive (2026-11-18, verbatim intent):** a 9-phase codebase-specific plan
> (PHASE 0–8 + phase 9 QA) approving P0/P1 implementation, playground isolation,
> Mission Control restriction, billing/channel truth corrections, complete
> app UX/UI refinement and required regression tests. Hard bans honored:
> no deployment, no destructive data ops, no breaking migrations, no real
> payments, no live WhatsApp, no invented legal text, no `bun run build` in
> the sandbox. "Do not perform another broad audit. Implement and verify."

## Phases landed

### P1 — Playground isolation (c4e921d)
PLAYGROUND turns persist conversation+messages (onboarding/testing) but every
live side effect is suppressed: usage reservation, custom-action HTTP,
analyticsEvent rows, lead/contact/appointment creation, escalations,
notifications, webhooks, audit. Live reads exclude playground threads: inbox
list, conversations CSV, analytics overview (totals/series/channels/CSAT/
topics/per-agent), agent stats — onboarding progress still counts them.
Suspension + trial gates still apply to sandbox; widget/API/WhatsApp quotas
untouched. Regression suite `tests/integration/playground-isolation.test.ts`
feeds a directive-laden turn (`[[LEAD]]` / `[[APPT]]` / `[[ESCALATE]]`) and
pins zero side effects + zero live-read leakage (4 tests).

### P2 — Mission Control restricted to platform admins (f4447cb)
`/api/mission` guard tightened `requireUser` → `requirePlatformAdmin`
(401 unauthenticated / 403 workspace user / 200 platform admin, pinned in
`tests/integration/mission-route.test.ts`); all four chrome entry points
(sidebar, topbar, ⌘K palette, floating widget) render only when
`user.isPlatformAdmin`. ADR amendment recorded (DECISIONS.md, ISSUE-110
phase 2 note under D27).

### P3 — Billing three-state truth (94307f6)
`sandbox | live | unavailable` truth table (unit-pinned); unavailable mode:
no paid activation (503), no plan mutation, no Stripe-redirect promise,
clear status + approved sales-contact path. Sandbox remains the honest
"no charge" mode.

### P4 — Marketing claims corrected (052b529)
No "WhatsApp connected" claims anywhere; "5 minutes" scoped to the website
agent; hero/footer/metadata qualified (وضع تجربة); WhatsApp float labeled
sandbox with muted dot.

### P5 — Onboarding reliability (818e09f + this window's S0 fix)
Deep-linked checklist steps (wizard open / sole-agent tab / org fallback),
failed-source named-error toast + edit/remove/retry loop, URL normalization
at all three ingestion entry points, publish → channels-tab widget-install
landing. **S0 fix (this window):** the wizard had no draft resume — re-entering
after Preview minted a second DRAFT (each counting against plan quota).
Now: on open the wizard surfaces the newest org DRAFT ("لديك مسودة وكيل غير
مكتملة") with one-tap resume (fields prefilled from the persisted row, lands
on the knowledge step; `ensureCreated` PATCHes the same agent) or explicit
fresh start. Browser-verified end-to-end (banner → resume → prefill →
step-3 landing).

### Review-driven fixes (this window)
Three review agents (UX lead / code-correctness lead / mechanical inventory)
ran against the six commits + 18 QA screenshots:
- **[S1] Raw i18n keys in the inbox** — `chatfix.chat.copyMessage` /
  `copiedMessage` rendered as literal keys (dict merges at root; call sites
  used the module prefix). Fixed in chat-bubble + inbox panes; new
  source-scan regression lock in `tests/unit/i18n-parity.test.ts` fails any
  `t("<module>.…")` prefix on a root-merged dict.
- **[S1] Visitor widget chrome not localized** — labels keyed off page-`dir`
  at load. Config API now ships `lang` (agent.defaultLanguage); widget.js
  re-derives all chrome via `applyLang()` + a `.w-rtl` class flip (direction,
  bubbles, send-icon mirror, rating-row side). Browser-verified AR chrome on
  375px.
- **[S2] Console batch** — publish toast moved top-center + width-capped
  (no longer covers the setup summary / clips off-edge); agent header has
  ONE filled primary (Publish); billing sandbox banner gated on
  `plans.isSuccess`; unavailable-mode TRIAL dialog got honest copy
  (`bl.confirmDescUnavailable`); plan/Contact buttons h-10; internal-note
  switch ≥44px; conversation pane aria-label state-bound; mission panel
  command token wrapped `dir="ltr"` (was bidi-scrambled across 3 lines),
  labeled skeletons replace the mid-load blur, chip heights normalized;
  leads/contacts `TableSkeleton` renders caller headers verbatim (fixed
  React `<th>`-in-`<th>` nesting warnings flagged by the dev overlay).
- **[S2] Marketing/auth batch** — hero mockup feed height/bubble width/card
  offsets (no clipped demo copy); H1 accessible-name spacing; login fields
  unified 44px + forgot/signup/legal links ≥44px hit areas; auth-panel
  switch links same treatment; help-FAQ Stripe promise rewritten mode-aware;
  pricing self-serve note softened to "manage plans".
- **Server hygiene (R2 findings)** — belt-and-suspenders PLAYGROUND exclusion
  on /api/leads (+export) and /api/appointments (null-conversation rows kept
  visible); PDPL full JSON export documented as intentionally including
  playground threads (data-subject completeness) with the live CSV still
  excluding them.

### PHASE 7 — Funnel measurement (this window)
`src/lib/server/analytics-events.ts` — best-effort `emitAnalyticsEvent` +
org-scoped `isFirstOccurrence`. Events wired: `signup_completed` (register),
`first_source_added` (shared knowledge create), `source_processing_failed`
(ingest FAILED flip), `first_grounded_answer` (cited live answer),
`agent_published` (version-minting publishes only), `widget_installed` +
`first_live_conversation` (widget handshake), `handoff_requested` (engine
escalation) / `handoff_accepted` (takeover) / `handoff_completed` (resolve of
a human-owned thread only), `limit_reached` (quota walls, live turns only),
`upgrade_started` / `upgrade_completed` (subscribe + billing webhook; sandbox
apply completes locally — honest, no charge). Sandbox turns emit nothing
(isolation law holds). Funnel surfaces:
- tenant: analytics overview `journey` block + "رحلة إعداد المنتج" card
  (6 steps with first-occurrence dates, AR+EN);
- platform: `GET /api/platform/funnels` (requirePlatformAdmin) — 5 funnels
  as distinct-org step counts, demo orgs excluded; `visit_to_signup`
  honestly reported unavailable (`NO_VISIT_INSTRUMENTATION` — no marketing
  beacon exists; nothing fabricated).
- `signup_started` is documented as folded into `signup_completed`
  (single-step registration; separate moment needs a schema change —
  avoided by policy).
- Demo seed tells the intended story (6 journey rows inside the fresh-org
  path, idempotent). 7 new regression tests
  (`tests/integration/funnel-events.test.ts`).

## PHASE 9 — Verification (this window, final state)

- `bun install --frozen-lockfile` — no-op
- `bun run verify` — exit 0: eslint 0 errors / 20 pre-existing warnings,
  `tsc --noEmit` clean, vitest **392 passed / 2 todo** (was 385 — +7 new)
- `bun run i18n:check` — OK, 1648 = 1648 (was 1631)
- `bun run tracker:verify` — PASS (109 rows; 108/109 index rows repaired)
- Browser QA (agent-browser, this window): landing AR 375/1440, widget AR
  chrome + message round-trip, login 375, demo login → analytics journey
  card (AR dates + EN), leads single-control rows, billing banner/meters,
  inbox copy aria (`نسخ الرد`) + 44px note switch + zero `chatfix.` keys in
  DOM, appointments + settings evidence captured, Mission Control (platform
  admin only; bidi token clean), publish/copy toast top-center, wizard
  draft-resume golden path, EN spot-checks. Evidence in `audit/mission-110/`
  (25 files incl. the pre-existing 18-shot pass).
- Dev-overlay "2 issues" (React `<th>` nesting) reproduced and fixed.
- Zero horizontal overflow measured at 375px on all checked surfaces.

## Remaining external blockers (unchanged, documented)

- Live payments — Saudi PSP credentials (BLK-2/GATE-11); billing fails
  honestly in unavailable mode.
- WhatsApp production — Meta app review + WABA + permanent token
  (BLK-3/GATE-11); sandbox simulator runs the exact production pipeline.
- Platform deploy hop 500 (ISSUE-094/096, GATE-06) — repo-side chain proven.
- Legal (PDPL/ZATCA) review — pages marked pending, no invented text
  (GATE-09).
- Visit→signup funnel — needs a client-side marketing beacon (explicitly
  reported unavailable by the API).
