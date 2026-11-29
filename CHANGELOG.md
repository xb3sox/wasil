# Changelog

Release-facing changelog (Keep a Changelog format). All notable changes to
this project are documented here; sections are cut into GitHub Releases when
a `vX.Y.Z` tag lands (see `.github/workflows/release.yml` and the
[version-bump discipline](./README.md#releases--version-bump)).

Round-by-round engineering mission history (pre-ISSUE-131) is frozen in
[docs/archive/CHANGELOG.md](./docs/archive/CHANGELOG.md) (newest first, per-issue
verification digests). Since ISSUE-131, per-issue digests live in the closed
issue files (`issues/closed/`); this file records *what* shipped — per release
and per issue.

## [Unreleased]

### Added
- **Browser E2E journey harness — MS-16 local leg (ISSUE-135 / D46):** the
  last not-started mission milestone is wired: `bun run e2e` runs a pinned
  Playwright 1.65.1 journey suite (14 tests, green in 1.4m) against the live
  dev server — the AR/EN × light/dark × 390px/desktop landing matrix with
  lang/dir/theme-class asserts, a differential reduced-motion contract
  (0.01ms blanket + animation:none guard vs named keyframes), auth journeys
  in AR+EN (wrong password keeps the field error and mints nothing; seeded
  credentials mount the app shell), inbox triage end-to-end (list →
  conversation → reply → send → resolve banner) and the public chat share
  page with a real SSE AI turn (desktop + mobile). Zero new dependencies
  (the pinned `playwright` bundles the runner); vitest's include set keeps
  the `*.spec.ts` files in a separate runner; workers=1 + settle windows
  keep the memory law (an un-settled first-hit inbox compile OOM-killed the
  dev server once — incident + in-harness fix recorded in the issue). CI
  execution stays blocked (BLK-4 Actions billing) — the workflow is
  deliberately untouched; the 2FA leg stays out (no seeded authenticator
  account — credential law). Selectors are the ISSUE-023 aria contract, so
  dict-copy drift now fails journeys loudly.
- **WhatsApp production package — approval is the only remaining step
  (ISSUE-030):** the simulate-vs-live gate closes the issue's code gap —
  "live WhatsApp" now has exactly ONE definition (`isWhatsAppLiveConfigured()`
  in config.ts, reading the same `WHATSAPP_APP_SECRET` slot the webhook
  verifies against), and the simulator refuses with a loud 403 BEFORE quota,
  rate limits, or the chat pipeline when live credentials exist (pinned both
  ways: 403 live with zero side-effects / gate-open path proceeds). The Meta
  app-review package is ready to file (`docs/whatsapp-app-review.md`:
  operator checklist, webhook config table, 3 permissions with review-form
  justifications, 2–3 min demo script, privacy URL, post-approval
  verification steps) and the template register is paste-ready
  (`docs/whatsapp-templates.md`: 5 UTILITY templates in lockstep with the
  engine's action set, AR+EN bodies, NOT SUBMITTED — WABA access absent,
  recorded blocked). The simulator UI carries a permanent "Non-production —
  testing only" badge (AR+EN, parity clean). The fail-closed webhook block is
  byte-untouched: 503-unconfigured proven live, 401-tampered suite-pinned.
- **PDPL evidence pack — data map + coverage-gap fixes (ISSUE-029, D45):**
  `docs/data-map.md` is now the single checklist for every personal-data
  claim — all 27 Prisma models + file/backup stores (data/storage, S3,
  backups/, .env) with purpose, retention class, deletion path and export
  coverage. Building the map exposed two real gaps, both closed: the
  data-subject export was missing `Notification` rows (contact PII rides
  escalation/lead titles — the same reason retention sweeps them; now
  exported with a declared 2000-row cap), and `delete-all` cascaded DB rows
  but **orphaned stored knowledge-file objects** — FILE-source keys are now
  collected pre-cascade and purged post-cascade (DB-first, best-effort,
  idempotent — the D42 contract). 3 integration pins
  (`data-privacy.test.ts`: export completeness, rows+object purge,
  wrong-password refusal) + live export round-trip on the demo org (200,
  288KB, 16 keys, truncation declared). Honest blocks recorded, never
  faked: privacy/terms dialogs STAY DRAFT and the DPA template is deferred
  (no legal sign-off in this environment — BLK-6 stays open);
  restore-then-purge for backups documented (bundle rotation ≈42h window).
- **ZATCA e-invoicing groundwork (ISSUE-028, D44):** phase decision
  (XML Phase 1 vs Fatoora Phase 2) stays deferred to the pending legal/tax
  review — nothing guessed. Shipped: the phase-neutral simplified-tax-invoice
  **QR TLV encoder/decoder** (`src/lib/server/zatca.ts` — 5 fixed tags,
  UTF-8, single-byte framing, base64 payload) with fail-closed validation
  (15-digit KSA VAT number, ISO-8601 timestamp, 2-decimal non-negative
  amounts, 255-byte TLV cap — a malformed QR can never be generated); the
  documented **invoice field map** (`ZATCA_QR_FIELD_MAP` + `buildQrFields`
  wired to `ZATCA_SELLER_NAME`/`ZATCA_SELLER_VAT`); and a **fail-closed
  Fatoora client stub** behind `ZATCA_MODE/BASE_URL/CLIENT_ID/CLIENT_SECRET`
  (`getZatcaClient()` null when unconfigured; operations throw
  not-implemented). 17 structural tests (Arabic multi-byte byte-length
  framing, truncation rejection, base64 inverse, spec tag order). Blocked
  legs recorded, never faked: legal spec review, ZATCA sandbox credentials +
  CSID, sample-validator run (no offline tooling), Phase-1 schema extension.
  Zero behavior change with no `ZATCA_*` env set; billing notice stays
  honest ("in setup — receipts are display only").
- **Payments provider adapter — PAYMENTS_PROVIDER registry (ISSUE-027, D43):**
  billing now runs behind a provider-agnostic adapter
  (`src/lib/server/payments/`: adapter · sandbox · stripe · moyasar) selected
  by `PAYMENTS_PROVIDER` (`sandbox|stripe|moyasar`; unset = legacy
  auto-detect so existing Stripe deployments never regress). Stripe is the
  extracted legacy flow with byte-parity (raw-bytes `constructEventAsync`
  verification, checkout session, superseded-subscription cleanup — all
  unchanged, proven by the signature-gate + billing-mode suites passing
  untouched). Moyasar (Saudi PSP — Mada/Apple Pay/SAR) ships as the first
  live-revenue provider: hosted Invoices payment pages (halalas,
  `metadata:{orgId,plan}`), zero-dependency Basic-auth fetch client, and
  double-gated fail-closed webhooks (timing-safe envelope `secret_token` +
  authoritative invoice fetch-back for both the envelope and the unsigned
  invoice-callback shape; plan-price integrity vs `plans.ts`). No native
  subscriptions — invoice-per-period, refunds/voids drop to TRIAL, renewal
  invoicing recorded as a future decision. The webhook route is now the
  provider-neutral state machine (idempotency / stale-replay / superseded
  guards preserved); plans API reports `provider` alongside `mode`; billing
  UI confirm copy is provider-aware (`confirmDescLivePsp` AR+EN) and the
  checkout return accepts `?payments=success|cancel` (legacy `?stripe=`
  still works). Credentialed test-key E2E recorded BLOCKED (no PSP creds in
  sandbox — never faked); entitlements path (`usage.ts`/`plans.ts`)
  untouched.
- **A11y R2 sweep + focus-trap audit (ISSUE-107 P3-6):** full axe-core
  matrix re-run (light + dark, 14 surfaces) — 4 violation classes found and
  fixed, re-scanned 0/0 everywhere; all 6 app sheets pass the focus-trap
  audit (initial focus in · 15 Tabs trapped · Escape closes · focus
  returns); icon sweep 0 unnamed. Fixes: landing usage-chart wrapper
  `aria-hidden-focus`; inbox status segment critical dangling
  `aria-controls` (Tabs with no content → shared FilterChips primitive,
  radiogroup semantics + new `itemClassName` compact prop); sidebar
  org-switcher/user-menu `label-content-name-mismatch` (name-from-content
  when the identity is visible, label only on the icon rail); ErrRetry +
  KPI DeltaChip `color-contrast` (2.97–4.43:1 → compliant). Results
  recorded in docs/QUALITY_BASELINE.md §3 (2026-11-27 addendum).
- **Onboarding truth upgrade (ISSUE-107 P3-1):** `publishWidget` split into
  `publishAgent` (ACTIVE agent exists) and `embedWidget` (real external
  embed). New `Agent.firstEmbeddedAt` column + `POST /api/widget/{publicId}/embed`
  embed-ping fired by widget.js on init — same-origin pings (the app's own
  live preview), no-origin pings, and non-allowlisted origins are never
  recorded; the stamp is idempotent. Agent-scoped onboarding steps now carry
  `agentId` so Start deep-links straight into the target agent's tab
  (playground / publish / widget snippet). Migrations committed for both
  providers (`1_agent_first_embedded_at`, sqlite + postgres); schema drift
  proven zero on a scratch DB.
- **UI terminology glossary (ISSUE-107 P3-5):** `src/lib/i18n/GLOSSARY.md` —
  the canonical EN⇄AR noun table (workspace/business/brand/agent/…) with
  rules and registered exceptions; `scripts/i18n-check.ts` bans the
  workspace-confusable variants (منطقة العمل · المنظمة · المؤسسة · المنشأة)
  as a mechanical drift guard. Survey evidence recorded: the 19 dicts
  (1920 keys) already comply — the glossary + guard make it law.
- **Help search synonyms + ranked haystack (ISSUE-107 P3-2):** every FAQ
  (AR+EN) carries a `syn` synonym field; the in-app Help search now joins
  q+a+syn per-word AND with question-hits ranked first, and the public /help
  progressive-enhancement filter mirrors it via `data-help-syn`. Structural
  parity pin (category ids, faq counts, syn-presence ar⇔en) added to
  `scripts/i18n-check.ts`.
- **Invite email for existing accounts (ISSUE-107 P3-3):** invitees who
  already have a Wasil account receive a sign-in-to-accept email variant
  (same `/login?invite=` link) instead of sign-up copy.
- **Product film + feature loops + social cutdowns (ISSUE-133, P4-complete):**
  `public/media/wasil-product-film.mp4` — 59s 720p silent product film
  (brand cards + REAL product captures: Living Console live Q&A, agent
  playground, shared inbox, knowledge, public chat widget with live Arabic
  replies); three feature loops (`loop-agents/inbox/widget.mp4`); two 9:16
  social cutdowns (`social-widget/hero-9x16.mp4`, 1080x1920 with brand end
  cards). Regenerable sources: `public/film-cards.html` (title-card scene) +
  `scripts/film/make-film.sh` (idempotent agent-browser+ffmpeg assembly).
  Sanctioned fallback pipeline (V1/V5 precedent); HyperFrames remains the
  documented upgrade path. VLM evidence in the closed issue file.
- **Prisma migrations baseline + Postgres path (ISSUE-014, D41):** committed
  migration baselines for both providers (`prisma/migrations/` sqlite — proven
  exact on a scratch DB: deploy + zero-drift diff; `prisma/postgres/migrations/`
  postgresql — offline `migrate diff`, executed-in-CI leg), a generated pg twin
  schema with a byte-exact drift gate (`db:sync-pg` / `db:sync-pg:check`),
  `docker-compose.yml` (local Postgres), and a re-runnable verified-count data
  migration (`db:migrate-sqlite-to-pg`, dry-run: 27 tables / 842 rows on the
  live dev DB). New scripts: `db:deploy` · `db:migrate:pg` · `db:deploy:pg` ·
  `db:generate:pg` · `db:sync-pg(:check)` · `db:migrate-sqlite-to-pg`. SQLite
  stays the sandbox/dev default — local DX unchanged.
- **Object storage for knowledge files (ISSUE-015, D42):** storage interface
  (`local` default under gitignored `./data/storage` · `s3` via a
  zero-dependency SigV4+fetch client — AWS/MinIO/R2, aws-sdk stays out), the
  previously-missing `POST /api/knowledge/upload` (AGENT_MANAGER guard, shared
  rate bucket, server-enforced 10MB + TXT/MD/PDF/DOCX allowlist, extraction
  via unpdf/mammoth on a sacrificial buffer, quota-failure orphan cleanup),
  the FILE tab restored in the add-source dialog (AR+EN, i18n 1917=1917),
  DB-first source deletion that idempotently removes the stored object, and a
  checksum-verified `db:migrate-storage` local→s3 copy script. Browser E2E
  green end-to-end; s3 leg executed-in-CI (no endpoint in sandbox).

### Changed
- **CI blocker precisely diagnosed — account billing, not code (ISSUE-036):**
  token-authenticated API inspection (2026-11-29) shows workflows trigger on
  every push but **every CI job dies at runner start** ("recent account
  payments have failed or your spending limit needs to be increased") —
  34/34 CI runs failed with zero steps executed, and **CI has never been
  green on this repo**. The 15 green runs are Dependabot's GitHub-hosted
  jobs (free tier), proving the workflow file itself is fine. BLK-4
  re-scoped from "allowance exhausted" to the exact billing failure with
  the single owner action (Billing & plans → fix payment / raise limit →
  re-run latest CI on main; merge draft PR #15 first to cut minute spend).
  Gate §1 + the 2026-11-29 re-run block record the diagnosis; verdict
  unchanged: NO-GO.
- **Readiness-gate re-run + mission reconciliation (ISSUE-036, @9b4afd6):**
  gate surface `docs/QUALITY_BASELINE.md` §6 re-verified post the
  014/015/107/027 wave (lint 0 errors · typecheck exit 0 · suite 693
  passed/2 todo · `/api/health` 200 · mission reconcile 0 warnings). §1 CI
  item re-scoped: the repo now lives on GitHub with `ci.yml` in place, but
  the shared **GitHub Actions allowance is exhausted** — runs cannot
  execute; draft PR #15 (`nox/ci-minute-savings`, 3 jobs → 1 runner) waits
  for restoration. §8 external-blocker table updated: ISSUE-027/014/015
  closed with their live legs honest red (PSP credentials, pg staging, s3
  provisioning). Mission state: MS-25 → implemented (EV-25-1 pins bead278),
  BLK-5 → resolved (storage interface shipped, D42), BLK-7 re-scoped (path
  shipped D41, staging proof pending), BLK-4 re-scoped to the Actions
  allowance, MS-31 remaining-work corrected (GATE-05 already pass; GATE-06/11
  fail + GATE-07/09 unverified). Verdict unchanged and honest: **NO-GO**.
- **Repo slimming — audit evidence policy (ISSUE-134):** untracked 28MB of
  process screenshots from git (156 loose `audit/*.png` captures +
  `audit/inspiration/` reference material — 160 index deletions, files remain
  on the QA machine, now gitignored). Curated evidence stays tracked:
  `audit/final-qa/`, `audit/issue-128/`, `audit/mission-110/` (39 files).
  Rationale: QA captures doubled repo weight with every feature wave;
  D28's screenshot-commit exemption is superseded by simply not tracking
  bulk captures anymore. No app code touched.
- **Global brand transformation — rounds P13–P15 (ISSUE-133):** closing
  polish wave of the Living Instrument redesign (P9–P12 round history with
  commit hashes in the issue file). Each round verified: lint 0 errors /
  typecheck / 530 tests / browser E2E.
  - **Added (P14) — hero background restored + polished:** `.hero-grid`
    hairline substrate, spotlight beam (entrance-only 1.2s, reduced-motion
    static settle) and a single primary wash — token colors, `aria-hidden`,
    RTL-safe; also fixed the old never-painting beam (conic 180deg→0deg had
    aimed the wedge off-element).
  - **Changed (P13) — design-system consistency sweep:** 3 expert agents,
    126 fixes across 50 files — tracking law unified on h2s (EN+AR); 92
    button-icons normalized to kit auto-scale; `dark:` color overrides
    removed; chat share page moved to kit Spinner + CHROME tokens; contacts
    search geometry unified; command-palette trigger moved to kit Button.
  - **Fixed (P15) — links/content/journeys audit:** 0 broken links
    (live-verified census); billing GROWTH badge "Most popular" →
    "Recommended" (honesty wording, AR+EN); agent-wizard step-5 publish
    summary was unreachable (Next now advances; Finish demoted to outline
    early-exit); sidebar legal links gained the canonical focus rings.

### Documentation
- **Docs core-consolidation round 2 (ISSUE-132, ADR D40):** live doc tree
  22 → 12 markdown files. The root `SECURITY.md` absorbs the threat model
  (§1–§8 numbering preserved — code-comment citations stay valid);
  `QUALITY_BASELINE.md` gains §7 observability (health probes + Sentry); the
  7-file `docs/runbooks/` folder merges into a single `RUNBOOKS.md`;
  `CONTRIBUTING.md` folds into `README.md` (workflow + PR rules + releases,
  anchor preserved); the completed v1 scope record `TASKS.md` freezes to
  `docs/archive/` (supersedes D39's keep clause). Eleven originals archived
  whole; ~50 live refs re-pointed (incl. 4 src code comments, 2 script
  headers, help-center AR+EN FAQ copy, 7 open issues).
- **Docs core-merge (ISSUE-131, ADR D39):** active docs tree 26 → 17 files.
  `CONSTITUTION.md` absorbs the marketing-honesty law (new article A11) and the
  Definition of Done (§7) — one law doc; `SECURITY_THREAT_MODEL.md` §8 absorbs
  the widget embed/loader policy; `OBSERVABILITY.md` merges probes + Sentry
  policy; `QUALITY_BASELINE.md` consolidates the five audit docs (tests, perf
  budgets, a11y re-run contract, endpoint triage, traceability, readiness
  gate) with append-only addenda for ISSUE-127/128; the 192KB
  `docs/CHANGELOG.md` digest log froze into `docs/archive/` — the root
  changelog is now the single changelog; `docs/DECISIONS.md` flattened from
  `decisions/`. Ten superseded originals archived whole; ~35 live refs
  re-pointed; verification digests now land in closed issue files.

### Security
- **a11y re-run with in-repo runners (ISSUE-128):** the §3 re-run contract
  is executable again — `scripts/a11y/{axe-audit,axe-auth,icon-sweep}.mjs`
  (ESM, Playwright + axe-core devDeps, real-form login). The axe 4.14 scan
  surfaced 7 violation classes; all fixed (kit ItemGroup `role="list"`
  removal, hero mock composer input→div, label-content-name-mismatch on
  language toggles + ⌘K trigger + leads rows, `role="img"` on Recharts
  pie Cells, stat-card sparkline aria-hidden removal, contrast: kit tabs
  `foreground/60`→`muted-foreground`, alert descriptions /90→full, chat
  share-page gray-400→gray-500). Re-scan: **0 violations, light + dark, all
  28 surface-runs; 0 unnamed icon buttons on 14 surfaces**; VLM-verified
  screenshots (audit/issue-128/) + impeccable zero detections.
- **Endpoint re-triage (ISSUE-127):** all 14 API routes added since the
  2026-11-13 triage classified — **zero unauthenticated mutation surfaces**;
  `QUALITY_BASELINE.md` §4 now covers 100/100 routes (dated addendum,
  routes 87–100). Five previously-unpinned routes (team invite accept,
  conversation rating, agent retrain, contacts, platform funnels) gained
  regression pins (`tests/integration/retriage-pins.test.ts`, +18 — suite
  512 → 530), including the invite-replay fail-close contract (a burned
  invite re-accept is an honest 404, never a second membership mint).

Seed baseline for the first `v1.0.0` tag — highlights from the conventional
commit history (full per-round detail in the frozen
[archive/CHANGELOG.md](./docs/archive/CHANGELOG.md) and the closed issue files).

### Features
- **Public website**: research-first premium redesign — new section spine
  (hero → proof band → features bento → how-it-works → solutions → showcase
  → comparison → pricing → FAQ → final CTA), honest product claims,
  AR-RTL/EN-LTR parity, browser matrix validated (ISSUE-104).
- **UI kit**: shadcn/ui full-registry adoption on the `radix-nova` preset
  (`shadcn apply --preset bJMSkkrY`) with project invariants reconciled on
  top — brand tokens, Arabic-first font chain, RTL logical utilities,
  localized close labels (ISSUE-101, ISSUE-103).
- **Security**: cookie-only dashboard auth with bearer fallback removed
  (D30), demotion revocation, security threat model (ISSUE-013); rate
  limiting unified under config-driven store selection (ISSUE-010, D31).
- **Assets**: fonts self-hosted via `next/font` (ISSUE-035, D29).
- **Widget**: embed hardening with opt-in `EMBED_FRAME_ANCESTORS` framing
  and CSP pins (ISSUE-025).
- **Help & onboarding**: help center corpus single-sourced (ISSUE-049),
  FAQ search with synonyms and deep links (ISSUE-026).
- **AI & retrieval**: BM25/IDF retrieval with a 26-case bilingual eval
  harness (ISSUE-121, D36); knowledge-gap mining merged via Arabic
  normalization (ISSUE-125); agent version history with diff + rollback
  (ISSUE-124).
- **Inbox & analytics**: collaboration v1 — labels, priorities,
  per-conversation assignment (ISSUE-122); measured-truth analytics — FRT,
  grounded-answer rate, appointment funnel, staff table (ISSUE-123).
- **Reliability**: durable job queue + transactional outbox for
  at-least-once async work (ISSUE-126, D38); vendored shadcn/tailwind CSS
  after the dependency purge (ISSUE-116 hotfix).
- **Positioning**: Arabic/English global-readiness passes — Gregorian
  billing dates (Hijri-rendering fix), Next 16 `proxy.ts` rename
  (ISSUE-117–119).

### Engineering system
- Project constitution (`docs/CONSTITUTION.md`): priority ladder, risk-tiered
  verification table, approval gates (§4), honest DORA contract (§5);
  `bun run verify` = lint + typecheck + test with a git pre-commit hook
  (ISSUE-097).
- Local agent-ready issue tracker (`issues/`) with reconcile
  cross-checking; verification stamps advanced only via
  `mission:reconcile --with-tests` (ISSUE-098–100, 102).

### Continuous integration
- ci.yml hardened: workflow concurrency cancel-in-progress, lockfile-keyed bun
  cache, test job, e2e-smoke job (build → seeded SQLite → boot standalone →
  login → 12 warm targets, fail on non-2xx), standalone artifact upload, bun
  pinned 1.3.14 (ISSUE-004). *Errata (ISSUE-129, 2026-11-20): the originally
  reported "corrupted push branch filter (`branches: ain]`)" was a phantom —
  byte-level archaeology (`git cat-file` + `od` on every ci.yml blob) shows
  the file has read `branches: [main]` since creation; the "corruption" was
  a terminal display layer consuming `[m` as an ANSI reset, rendering
  `[main]` as `ain]`. Push-CI has never run for the actual reason that no
  origin remote exists yet.*
- AR/EN dictionary parity enforced in CI (`bun run i18n:check`, 1398 keys
  both sides) with server-message inventory (ISSUE-022).

### Removed / hardening
- **Repository excellence pass (ISSUE-115)**: 30 verified-unused dependencies
  purged (25 individual `@radix-ui/react-*` shadowed by the unified `radix-ui`
  package, `uuid`, `@reactuses/core`, `shadcn` CLI, `sharp`, `vaul`); dead
  code deleted (never-wired sentiment module, 6 zero-importer UI primitives,
  4 orphan exports); CSP single-sourced to `src/lib/csp.ts` + middleware
  (silent `unsafe-inline` fallback removed); raw session token no longer
  echoed in auth response bodies (httpOnly cookie only, D30); `cookieFlags()`
  gated on `TRUST_PROXY`; empty `mini-services/` removed; stale doc facts
  corrected (demo credential, preset name, watchdog memory-cap story, dict
  count, ADR index). Verify suite identical to baseline (392/2 todo).

### Known gaps (tracked, not hidden)
- Production readiness gate (ISSUE-036) is intentionally red until external
  blockers land: live PSP (ISSUE-027), ZATCA e-invoicing (ISSUE-028), PDPL
  (ISSUE-029), production WhatsApp (ISSUE-030). Postgres migrations
  (ISSUE-014) and object storage (ISSUE-015) landed; their pg/s3 legs still
  need one executed CI run (no Docker in the sandbox).
- `db:push --accept-data-loss` is demoted to a throwaway-dev shortcut (kept
  by name for the CI globalSetup + Dockerfile BOOTSTRAP_DB emergency path);
  `db:migrate` / `db:deploy` are the documented workflow (D41).

[Unreleased]: https://github.com/wasil-ai/wasil-ai/compare/v0.0.0...HEAD
