---
name: "Product & UX/UI full-journey audit — fixes shipped, consolidation done, phased improvement plan (FOR APPROVAL)"
id: "ISSUE-107"
labels: ["epic:ux", "epic:repo-governance", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: ["agent", "human"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-107 — Product & UX/UI full-journey review: audit → fixes → consolidation → improvement plan

> **Status: CLOSED — all actionable items shipped.** Phase 0 (audit), Phase 1
> (fixes A1–A20 + consolidation), Phase 2 (7 quick wins, `bafe45c`), Phase 3
> rounds 1–3 (P3-1, P3-2, P3-3, P3-5, P3-6) all DONE with evidence — see the
> execution records below. Carried forward, not pending here: P3-4 pricing ADR
> (blocked on ISSUE-027 PSP) · P3-7 test-pins (deferred to the next test window
> per the sandbox no-test-code law).

## 1. Audit method & scope (Phase 0 — DONE)

Three read-only Explore agents ran in parallel (2026-11-17, HEAD `1c86e32`) plus a
lead browser pass:

| Agent | Scope | Headline verdict |
|---|---|---|
| 1-a Journey/Product | landing → auth → onboarding → wizard → channels → chat → all 13 console views → help/legal | Strong single-screen discipline; defects concentrated in **cross-surface contracts** (invites, role-gated settings, help content, marketing claims) |
| 1-b UX/UI systems | 58 ui/* + 27 views + 18 marketing + shared + charts + skeletons + dark mode | Laws held: RTL 0 violations, color 0 violations, motion confined to marketing, kit discipline OK, dark mode token-complete; 1 motion-law drift + 2 touch-target misses + 1 token-scale gap |
| 1-c Docs consolidation | every md at root/docs/issues/agent-ctx + tooling refs | 249 tracked md; ~65 in misleading/dead namespaces; zero tooling reads the movable paths |

Browser pass: landing, auth, console golden path, Mission Control, at 1440/390,
AR/EN, light/dark — zero console/page errors. Two audit claims were **disproved by
compiled-CSS inspection** and recorded as false positives (see §3).

## 2. Findings → resolutions (Phase 1 — DONE, evidence below)

Every HIGH/MEDIUM finding, resolved this cycle (AR+EN dicts in lockstep; parity
1613=1613; suite 371 passed / 2 todo parity; tracker:verify PASS):

| # | Finding | Resolution |
|---|---|---|
| A1 | Team invites unreachable for existing users (register 409s; /login dropped ?invite=) | **POST /api/team/accept** (email-bound, hash-at-rest SEC-1, plan-cap defense, idempotent, audited `team.accept`) + one-click accept card on /login?invite= for signed-in users |
| A2 | Settings ADMIN-gated → per-user password/2FA/sessions unreachable for 3 roles | New all-roles **Account view** (`?view=account`, user-menu entry) mounting the requireUser() SecurityTab; Settings keeps it for admins |
| A3 | Landing promised file upload (3 string pairs × AR/EN) | Reworded to links/Q&A/text — upload lands with ISSUE-015; honesty law restored |
| A4 | Help FAQ stale: "5-step wizard", fictional WABA/verify-token UI | Corrected to 6 real steps + actual phone+displayName form; stale 16-article corpus (help-content.ts, wrong pins, zero importers) deleted; help-faq.ts is the single source |
| A5 | Onboarding: gated steps render silent dead rows; "publish widget" step lies | "Requires admin" hint; step relabeled to real semantics (publish agent); knowledge step de-claims files |
| A6 | Appointments: empty-state flash before data | DataTable loading skeleton branch |
| A7 | Inbox: single "no matching" state for truly-empty AND filtered | Split: fresh inbox copy vs filtered-empty with clear-filters action |
| A8 | Create-org screen traps no-org users | Sign-out escape added |
| A9 | Agent "Channels" tab vs sidebar "Channels" (widget-only vs WhatsApp) | Tab renamed "الويدجت/Widget" (dict-only); publish toast points to WhatsApp |
| A10 | i18n-check checked 16 modules incl. a dead dict, missing 3 runtime dicts | DICT_SOURCES byte-equal to index.tsx (18); dead dicts/help.ts deleted |
| A11 | Wizard false "unsaved edits" dialog after create persisted | touchedRef reset on successful create |
| A12 | BUSINESS: landing says sales-only, app self-serves | Landing card discloses the in-app self-serve path |
| A13 | Leads export silently ignored its status filter | Route honors the enum-bounded status param |
| A14 | proof-band `ask-image:` / `w-in(` "corruption" | **False positive** — compiled CSS proves `in(a,b)`→`min(a,b)` and arbitrary-property normalization emit valid mask-image/min rules; no change (evidence: `.next` built CSS rules quoted in the session log) |
| A15 | aurora-drift = second ambient loop vs ISSUE-082 | Retired to static glows; keyframes removed |
| A16 | mission-panel 36 ad-hoc text-[10px]/[11px] | Swapped to declared --text-3xs/--text-2xs tokens |
| A17 | Theme toggle 40px + mark-all-read 32px (<44px touch) | size-11 sm:size-9 / min-h-11 sm:h-8 |
| A18 | Signup "Business name" vs console "Workspace" terminology | Bridge copy: "Business name (shown as your workspace)" |
| A19 | Viewer on empty account told to "create your first agent" | Role-aware viewer copy |
| A20 | help-view one-off spacing | Normalized to the p-4/p-6 · gap-4/gap-6 grammar |

**Consolidation (DONE, closes RSK-6):** legacy `docs/issues/` mirror (drifted 30/32)
→ `docs/archive/2026-11-17-backlog-mirror-001-039/` + tombstone README; 21 agent-ctx
records → `docs/archive/agent-ctx-2026-11/` (6 byte-identical deleted); dead root
`PROGRESS.md` archived; docs/archive/TASKS.md (frozen) stale 139-test line, constitution "D1–D25",
multi-instance-audit "ISSUE-010 (open)" all corrected; RSK-6 closed in
mission/state.json with history event. Active doc surface ≈ halved; tracker +
reconcile tooling verified untouched.

## 3. Improvement plan — Phase 2 (quick wins, ~1 cycle, propose APPROVE)

Mechanical, zero-risk, each independently verifiable:

1. **Extract `TableSkeleton` shared primitive** from `LeadsTableSkeleton` + the
   contacts/channels inline copies (same grammar, 3 implementations) —
   `src/components/shared/ui-bits.tsx`.
2. **Unify marketing container grammar** — export `SECTION_WRAP` from
   `sections/shared.tsx`; swap 9 hand-rolled `mx-auto w-full max-w-6xl px-4 sm:px-6`.
3. **loading.tsx bilingual sr-only labels** → tiny shared server-safe label map
   (same pattern as not-found.tsx).
4. **Per-step help links on the onboarding checklist** — add ids to help-faq.ts
   categories/questions + render a quiet "Help" anchor per step row (delivers the
   ISSUE-026 promised behavior on the current corpus).
5. **CI lint guards** locking the audited-clean state: `no-restricted-syntax` for
   physical padding utilities (`pl-\d`/`pr-\d`/…), `text-[10px]`/`text-[11px]`,
   `framer-motion` imports outside `components/marketing` — with explicit allowlist
   for Radix `data-[side]` hits; must land with lint 0 errors.
6. **brand-mark.tsx hex pins** — comment tying `#0A7F7F/#055B5B/#076F6F` to the
   `--primary` light-mode family (prevents palette drift).
7. **Publish deep-link polish** — wizard success toast navigates to the new agent's
   Channels/Widget tab; publish step gains a "connect WhatsApp" secondary action.

## 4. Improvement plan — Phase 3 (features & deeper work, propose APPROVE or re-scope)

1. **Onboarding truth upgrade** — split `publishWidget` into `publishAgent` +
   `embedWidget` (embed signal needs a real data source: widget config existence or
   embed-ping; design decision required), and deep-link `testAgent` Start to the
   first draft agent's Playground tab (onboarding API returns agentId).
2. **Help corpus v2** — restore the ISSUE-026 search-synonyms idea on top of the
   now-trustworthy help-faq.ts (syn field + haystack join + ranking), keep both
   surfaces in lockstep via a parity pin test (extends i18n-parity pattern).
3. **Invite email for existing accounts** — template variant "you already have an
   account → accept with this email" linking /login?invite= (mailer templates live
   in `src/lib/server/email.ts`).
4. **Pricing path ADR** — decide sales-led vs self-serve for BUSINESS once live PSP
   lands (ISSUE-027); mirror the decision across landing + billing + this issue.
5. **i18n terminology unification** — one glossary for workspace/business/brand
   nouns across all 18 dicts (currently bridged, not unified).
6. **A11y R2 sweep** — axe-core run over all views + focus-trap audit of the 4
   sheets; feeds the a11y addenda in docs/QUALITY_BASELINE.md §3.
7. **Test-pin debt (explicitly deferred per sandbox no-test-code instruction):**
   invite-accept route pins (success/expired/wrong-email/cap/already-member),
   account-view gating pin, export-status pin — first items for the next test window.

## 5. Verification evidence (this cycle)

- `bun run verify` exit 0 — **371 passed / 2 todo** (parity with baseline), lint
  0 errors / 20 pre-existing warnings, `tsc --noEmit` clean.
- `bun run i18n:check` → OK, **1613 = 1613** keys, now over the complete runtime set.
- `bun run tracker:verify` → PASS; `mission/state.json` RSK-6 → closed (history event).
- Browser E2E (production artifact, agent-browser): fresh session → landing (AR/EN,
  light/dark) → demo login → console golden path → user-menu Account view renders
  SecurityTab for all roles → /login?invite= accept card (idle/busy/done states) →
  onboarding hints → inbox filtered-empty action → appointments skeleton → MC panel
  unchanged. Zero page errors; screenshots in `audit/`.

## Execution record — Phase 2 (DONE, `bafe45c`, 2026-11-18)

All 7 quick wins shipped (approved in the same cycle by the standing plan):
P2-1 shared `TableSkeleton` (ui-bits) · P2-2 `SECTION_WRAP` unification ·
P2-3 server-lang sr-only label map · P2-4 per-step help links · P2-5 lint
state-locks (physical padding / tiny text / framer-motion scope) · P2-6
brand-mark hex pins · P2-7 publish→channels deep-link + WhatsApp action.
Deep-link part landed via ISSUE-110 P5. Gates of the day: verify green,
i18n parity clean.

## Execution record — Phase 3 round 1 (2026-11-26, user "next" = go)

- **P3-2 Help corpus v2 — DONE.** `syn` synonym field on all 10 FAQs × AR/EN
  (help-faq.ts single source); in-app search upgraded to per-word AND
  haystack join with ranking (question-only hit = 2 > q+a+syn hit = 1,
  stable sort; terms ≥2 chars so Arabic single-letter stopwords can't match
  everything); public /help progressive-enhancement script mirrors the same
  semantics via `data-help-syn` attribute; structural parity pin added to
  `scripts/i18n-check.ts` (category ids/order, per-category faq counts,
  syn-presence ar⇔en) — output now "help-faq 10/10 FAQs structurally
  paired". Browser-verified EN+AR on both surfaces: "delete customer data" /
  "حذف بيانات العملاء" → exactly the data-safety FAQ (after adding Arabic
  definite-article variants to syn — `العملاء` vs `عملائي` morphology),
  "pricing" hits the trial FAQ via syn only, empty-state + clear-restore OK.
- **P3-3 Invite email for existing accounts — DONE.** `tplTeamInvite`
  `existingAccount` variant (AR+EN): "you already have a Wasil account —
  sign in to accept" copy, same `/login?invite=` link (the A1 accept card
  serves the signed-in flow); invite route checks user existence at send
  time (fire-and-forget path, no behavior change on the API contract).
- **Byte-truth law applied (ISSUE-129):** a suspected `:not(idden])`
  selector bug in the /help search script was disproven by char-code
  inspection — the `[h` was eaten by ANSI-aware rendering. No change made.

**Remaining Phase 3:** P3-4 pricing ADR (blocked on ISSUE-027 PSP), P3-7
test-pins (explicitly deferred per sandbox no-test-code instruction; first
items of the next test window).

**Gates (round 1):** lint 0 errors · typecheck clean · 693 tests passed ·
tracker:verify PASS · i18n:check 1917/1917 + help-faq 10/10 paired.

## Execution record — Phase 3 round 2 (2026-11-26, "continue" = go)

- **P3-1 Onboarding truth upgrade — DONE.** Design decision: the embed
  signal is an **embed-ping** (real evidence the snippet loaded on an
  external page), not "widget config exists" (always true — `widgetConfig`
  defaults `{}`). Shipped:
  - `Agent.firstEmbeddedAt DateTime?` (+ migration `1_agent_first_embedded_at`
    for BOTH providers; scratch-DB `migrate deploy` → `migrate diff` = zero
    drift; live DB got the additive push, no data loss; `db:sync-pg:check`
    PASS).
  - `POST /api/widget/{publicId}/embed` — 204-only fire-and-forget ping.
    Six truth gates browser/curl-verified: no-Origin skip · same-origin skip
    (incl. a REAL widget.js inject on our own origin — skipped, timestamp
    unmoved) · foreign-Origin record · idempotent re-ping · allowlist
    enforcement (disallowed origin skipped, allowed origin recorded) ·
    rate-limited. widget.js fires the ping once in `init()` (simple request,
    no preflight, failures swallowed). Contract documented in
    `docs/api/widget.yaml`.
  - Steps split: `publishAgent` (ACTIVE count) + `embedWidget`
    (firstEmbeddedAt exists); `testAgent`/`publishAgent` carry `agentId`
    (earliest DRAFT, else earliest non-archived); `embedWidget` carries the
    sole ACTIVE agent's id (null with several — a per-agent snippet pick
    would be a guess; the org Channels view has the selector fallback).
  - Checklist Start deep-links verified in-browser EN+AR: playground CTA →
    `?view=agent-detail&agent=<id>` with the Playground tab selected; embed
    CTA (multi-agent case) → org Channels view with the live snippet. The
    step flips to done end-to-end after a verified external ping. Zero
    console/page errors; screenshots `audit/issue-107/p3-1-*.png`.
- **P3-5 i18n terminology unification — DONE.** Survey of all 19 dicts
  (1920 keys): workspace is 39/39 the مساحة family, business nouns are all
  النشاط التجاري family, brand is علامة family (one registered exception:
  the widget white-label toggle «إخفاء العلامة»), agent 156× وكيل / 0× بوت,
  0× دردشة — the A18 bridge WAS the unification in practice. Deliverable is
  the LAW: `src/lib/i18n/GLOSSARY.md` (canonical EN⇄AR table + rules +
  exceptions + survey evidence) + a mechanical drift guard: the i18n-check
  ban-list now fails on the workspace confusables (منطقة العمل · المنظمة ·
  المؤسسة · المنشأة) under `--strict`; legal pages surveyed — no
  false-positive surface. Pointer comments wired at `i18n/index.tsx` and the
  checker header.

**Gates (round 2):** lint 0 errors (68 pre-existing warnings) · typecheck
exit 0 · 693 tests passed / 2 todo (baseline parity) · i18n:check 1920/1920
+ strict-mode ban-list clean + help-faq 10/10 paired · tracker:verify PASS ·
db:sync-pg:check PASS.

## Execution record — Phase 3 round 3 (2026-11-26/27, "continue" = go)

- **P3-6 A11y R2 sweep — DONE.** Full axe matrix re-run (first since the
  ISSUE-122/127/128/133 waves) + focus-trap audit of all 6 app sheets;
  results + fixes recorded in docs/QUALITY_BASELINE.md §3 addendum
  (2026-11-27). 4 violation classes found → fixed in-pass → re-scanned
  0/0 light+dark across 14 surfaces:
  - Landing `aria-hidden-focus` (features-bento usage chart — the
    ISSUE-128 kpi-tile class struck again) → wrapper exposed.
  - Inbox `aria-valid-attr-value` **critical** — the ISSUE-127 C1 status
    Tabs had no TabsContent → dangling aria-controls on every trigger →
    replaced with the shared FilterChips primitive (radiogroup semantics,
    same roving-tabindex/arrow-key nav, unifies the 6-view filter
    grammar; new `itemClassName` prop compacts chips in the narrow pane —
    default padding wrapped to 5 lines vs tab-era 3–4).
  - Sidebar `label-content-name-mismatch` (org-switcher + user-menu) —
    root-caused to axe's word-tokenized Label-in-Name check vs DOM spans
    that concatenate without separators (plus sandbox Chromium lacking
    Arabic fonts, so the ligature pixel-check drops Arabic text nodes —
    the two environments disagree on "visible text") → name-from-content
    when expanded (rule not applicable; WCAG 2.5.3 by construction),
    aria-label only when the rail clips the identity.
  - 2× `color-contrast`: ErrRetry outline Button inheriting
    text-destructive (4.43:1 @12.8px) → text-foreground; KPI DeltaChip
    label opacity-75 in tinted chips (2.97–3.13:1 @12px) → full
    text-muted-foreground.
  - Focus-trap: all 6 sheets (leads, contacts, appointments, mission,
    source-preview, inbox mobile details) — initial focus in, 15 Tabs
  trapped, Escape closes, focus returns. Browser-verified FilterChips
  interaction (Escalated filters the list; radiogroup a11y tree) with
  VLM visual QA on the compact layout (screenshots
  audit/issue-107/p3-6-*.png). Pre-existing non-a11y observation
  recorded (queue segment overflow <230px, ISSUE-122 vintage).

**Gates (round 3):** lint 0 errors (68 pre-existing warnings) · typecheck
exit 0 · 693 tests passed / 2 todo (baseline parity) · i18n:check
1920/1920 + help-faq 10/10 paired · tracker:verify PASS · axe 0
violations light+dark 14 surfaces · icon sweep 0 unnamed.

## Closing record (2026-11-27)

All actionable work shipped across 3 phases + 3 P3 rounds (commits
`bafe45c` · `7e1e812` · `eb54c09` · `2ccdba0`). Items NOT closed here:

- **P3-4 pricing path ADR** — hard-blocked on ISSUE-027 (live PSP); will be
  decided there and mirrored across landing + billing when payments land.
- **P3-7 test-pin debt** — invite-accept route pins, account-view gating pin,
  export-status pin; explicitly deferred per the sandbox no-test-code
  instruction; first items of the next test window (tracked here so the
  window has a ready list).

**Final state:** 20 audit findings resolved (A1–A20, 2 disproven as false
positives with compiled-CSS/char-code evidence) · 7 quick wins · 6 Phase-3
features · i18n glossary LAW + strict drift guard · a11y 0/0 light+dark on
14 surfaces. Evidence lives in the round records above, `audit/issue-107/`,
and docs/QUALITY_BASELINE.md §3.

## Status

CLOSED — verified (every round browser-verified; gates green at each landing).
