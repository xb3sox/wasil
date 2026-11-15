# issues — Local Markdown Issue Tracker (master index)

Offline-friendly GitHub Issues alternative. One file = one issue: `open/|in-progress/|closed/NNN-slug.md`
with front-matter id `ISSUE-NNN`. Evidence snapshots (early repo assessment + coverage matrix)
live frozen in `docs/archive/` — the master index below is the live source of truth.
Landed-work history lives in `docs/CHANGELOG.md`.

## Layout & status

```
issues/
├── open/          ready or queued — the backlog
├── in-progress/   actively being worked (one issue per agent)
├── closed/        done & verified (ISSUE-001, ISSUE-031)
└── templates/     bug.md · feature.md · task.md — copy to start a new issue
```

**Status = folder.** Moving a file changes its status; git history preserves everything.
Never duplicate an issue across folders. `in-progress/` keeps a `.gitkeep` so the empty
folder survives clones.

## IDs & filenames

- IDs are stable and never reused: `ISSUE-NNN`, file `NNN-slug.md` (same number).
- **Next free ID: `ISSUE-099`.** Check the master index below + `rg -i "keyword" issues/`
  before filing — no duplicates.
- Closed issues keep their ID forever; re-opens move the file back to `open/`, history intact.

## Frontmatter schema (every file, no exceptions)

```yaml
---
name: "Title"
id: "ISSUE-NNN"
labels: ["epic:<slug>", "agent-ready", "production-grade", "priority:critical|high|medium|low"]
depends_on: ["ISSUE-NNN"]   # [] if none
assignees: []
milestone: "v1.0-readiness"
github: ""                  # set to "#N" only after explicit manual sync (see below)
---
```

Body sections, in order: **Overview · Current State & Identified Gap · Target Files & Path
Scope (Create / Modify / Do Not Modify) · Detailed Technical Requirements · Implementation
Constraints · Agent Self-Verification Commands · Acceptance Criteria · Context & Hints for
AI Agents.** Keep ≤ 110 lines/file.

## Filing workflow

1. Copy the right template (`templates/bug|feature|task.md`), assign the next free ID.
2. Duplicate check: grep the index + issue bodies for the topic.
3. Work: move file `open/` → `in-progress/` before the first commit.
4. Done = acceptance criteria checked + `bun run test` / `lint` / `typecheck` green +
   CHANGELOG entry → move to `closed/`.

## GitHub Issues mapping (explicit, never automatic)

- While offline / no GitHub: this tracker is the source of truth.
- When GitHub is available: **external** bug/feature reports go through the GitHub forms
  (`.github/ISSUE_TEMPLATE/`); **internal roadmap** stays here.
- Sync is **manual only**: to mirror an issue, create the GitHub issue, then set
  `github: "#N"` in this file's frontmatter (and vice-versa, link the local path in the
  GitHub issue body). Status changes are mirrored by hand — no automation is assumed.
- Never delete a local issue because a GitHub twin exists; the local file is the history.

## Epics & labels

`epic:repo-governance` (EP1) · `epic:agent-experience` (EP2) · `epic:security` (EP3) ·
`epic:data-scale` (EP4) · `epic:observability` (EP5) · `epic:product-quality` (EP6) ·
`epic:production-blockers` (EP7) · `epic:testing-qa` (EP8) · `epic:code-quality` (EP9).
Priority: `critical` = production blocker/security · `high` · `medium` · `low`.
ISSUE-030 is deliberately `high`, not `critical` (no payment/legal exposure) — conscious choice.
All issues carry `agent-ready` + `production-grade`.

## Landed

See `docs/CHANGELOG.md` (newest first) — every closed issue is recorded there with commit
hashes. Closed: ISSUE-001, 006, 008, 018, 031, 032, 037–045 (master index below).

## Master index

| ID | Folder | File | Title | Epic | Priority | Depends on |
|---|---|---|---|---|---|---|
| ISSUE-098 | closed | 098-mission-control.md | Mission Control implemented end-to-end (D27): persistent repo state `mission/state.json` (11 areas / 31 milestones / 7 blockers / 11 gates, evidence-pinned from a Stage-1 audit of 97 tracker issues + 300-test suite + 26 ADRs), zod schema with closed status vocabulary (unknown ≠ passed), pure compute engine (4 independent dimensions — delivery 73 / verification 82 / readiness 50 / evidence 77 at baseline; readiness = mandatory gates, release requires ALL pass), reconcile engine (`bun run mission:reconcile` — tracker cross-check + git commit-pin checks + `--with-tests` regression demotion verified→implemented + history), `/api/mission` (requireUser, 15s cache, tracing-include ships state into artifact), floating widget + RTL side panel (Task 7-a, 71 dict keys AR/EN, localized area/gate overlay, zero console errors, 390px no overflow). Protocol wired: issues/README §Mission Control + AGENTS.md. Evidence: verify exit 0 (325 tests / 25 new pins; suite caught 2 audit miscounts), reconcile 5/5 pins valid + 10 pre-existing tracker duplication drifts flagged, browser E2E AR/EN/dark/mobile screenshots in audit/mission-*.png. Readiness verdict: release blocked (BLK-1 platform hop critical; GATE-05/07/09 unverified; GATE-06/11 fail) | EP1 | high | ISSUE-097 |
| ISSUE-097 | closed | 097-ai-engineering-constitution.md | AI Engineering Constitution implemented (not docs-only): `docs/constitution.md` = 6-level precedence ladder + DISCOVER→…→DELIVER workflow with risk tiers + articles A1–A10 (Required/Prohibited/Enforcement/Verification, referencing existing authority files — no duplication) + human-approval matrix + honest DORA contract + amendment protocol; `docs/traceability-matrix.md` maps the 8 philosophies → controls → evidence. Automated enforcement: `bun run verify` (lint+typecheck+test, 27.8s) as pre-commit hook (`.githooks/` + `core.hooksPath`, escape hatch + rollback documented, gate-weakening needs ADR); ESLint Gate 1 = SDK server-only (`no-restricted-imports`, allowlist `src/lib/server/**`+`tests/**`), Gate 2 = gateway law (`no-restricted-syntax` bans localhost/loopback/:port URL literals in browser code, server contexts exempt) — both error-level on verified-clean baseline; negative probe → exit 1. Hygiene: AGENTS.md precedence section + verify command; stale "next free ID: 087" drift removed (single source = this file). Evidence: verify exit 0 identical to baseline (lint 0E/11W, tsc 0, vitest 300 passed/2 todo), :3000 health 200, adoption commit ran through the hook. ADR D26 | EP1 | high | — |
| ISSUE-096 | closed | 096-publish-rebuild-diagnostic.md | User re-published 16:44 — build failed in-sandbox without artifact (watchdog log). Reconstruction: publish window overlapped ISSUE-095 mid-edit source (16:42–16:51, commit 936e92c 16:51:09); single-checkpoint signature = processes died ≲30s (compile abort, set -e); no OOM (dmesg). Decisive experiment: coordinated rebuild of committed tree → exit 0, 56MB tar, 3170 entries, hostname pin + DB + no-WAL verified, watchdog swap OK, :3000 200. Verdict: build failure = mid-edit overlap (tree superseded); external 500 = platform-side deploy hop unchanged (ISSUE-094). Guard: publish between agent turns (clean git status) | EP4 | critical | ISSUE-094 |
| ISSUE-095 | closed | 095-inbox-three-pane-overflow.md | Measured audit of production artifact found: at 1280 the chat header min-content (376–404px: status pill + Resume AI + Resolve + avatar) overflowed its 350px pane — Resolve painted 26–54px beneath the details pane, contact title collapsed to 0px (AR+EN); at 1024–1279 the forced third column collapsed the chat pane to 94px (per-char thread/composer, unusable tablet-landscape). Root cause: viewport-breakpoint pane visibility vs actual card-width constraint. Fix (936e92c): details pane needs xl (sub-view pattern reaches it below via ⋯ menu at all widths), status badge rides title meta line, Resume/Resolve collapsed into overflow menu at all widths (two-click contract kept), takeover stays primary CTA. Live-DOM simulation: sw 376→350, title 0→172px; tsc 0/lint 0/vitest 300; pixel check of final artifact lands with next publish (sandbox cannot build — documented honestly) | EP6 | high | ISSUE-092, ISSUE-094 |
| ISSUE-094 | closed | 094-publish-link-500-full-chain-rca.md | "fix root cause of publish link not working (wasil.space-z.ai)": external URL = instant stable 500 on all paths (no warmup — no healthy backend registered). Full-chain RCA: local :3000 + Caddy :81 both 200; publish build exit 0 (56MB tar, 3261 entries intact); packaged server.js pins 0.0.0.0 (D23 fix present); packaged DB integrity ok; start.sh fatality paths satisfied; **exact extracted tarball booted under FC-identical env → Ready 109ms, /,/login,/robots.txt all 200**; packaged .env phantom-DB risk ruled out by decisive export-wins experiment; config gate passes. Verdict: failing hop = platform-side upload→FC deploy/warmup→domain binding (outside sandbox, no logs/trigger — same boundary as ISSUE-071). Deferred: trace slimming (typescript 20MB + skills 1.7MB zero-ref) needs build-verified change, banned in-sandbox (D18b) | EP4 | critical | ISSUE-071 |
| ISSUE-093 | closed | 093-inspiration-polish-wave.md | "See inspiration from web + generate designs as images to improve taste; fix all bugs; work as team": studied real dashboards/inbox references (Front/Airy) + generated concept boards → browser audit found 6 verified issues → orchestrator (series zero-fill, Avatar seed prop, StatCard CardAction) + 3 parallel subagents (9-a analytics chips/hints, 9-b inbox identity, 9-c hero first paint) with disjoint ownership. Trend charts draw real lines (was: single dot), KPI cards compact app-wide (dead grid CSS root-caused), topic chips bidi-safe, hero demo alive at first paint (SSR opener + loop never blank + static-bubble console error fixed), inbox avatars varied by conversation id. Honesty log: "$US 0.00" bidi non-issue, billing wrap already correct, dev-server OOM×2 environment-only. tsc 0/lint 0/vitest 300/i18n parity/browser AR-EN×light-dark×desktop+390px zero overflow console clean | EP6 | high | ISSUE-092 |
| ISSUE-092 | closed | 092-registry-selection-adoption-wave.md | "Review and select the best blocks/components from the shadcn registries": CLI-verified search across @shadcn + @tailark (+originui/Trace verdicts) → selection matrix → 4 disjoint-ownership waves: W1 sidebar-kit migration (collapsible icon rail, mobile Sheet parity, RTL audit), W2 agents power-UX (playground Resizable split, agent-detail Breadcrumb, HoverCard chunk previews), W3 inbox ContextMenu right-click parity, W4 ButtonGroup install + DataTable pagination cluster; blocks dashboard-01/login-*/tailark/chart-* rejected with rationale; i18n parity + full gate matrix | EP6 | high | ISSUE-091 |
| ISSUE-091 | closed | 091-fullstack-ux-modernization-orchestration.md | "Modernize the ENTIRE app — every page/route/screen/workflow, team of experts": 5 parallel read-only audits → strict-ownership implementation waves (agents/inbox+chat/business/marketing by subagents; shell+data-views+widget.js+auth by orchestrator). Shell: view-enter motion, UsageCard skeleton+near-limit tint, palette ungating+tokens, sidebar accent bars, org hierarchy inversion+monograms, mobile page title, banner/bell polish. Data views: chart-kit migration, platform→DataTable (dead code retired), KPI merge, localized audit labels, compact empties. Agents: playground stop/caret/copy/aria-live, wizard transitions+clickable steps+progress+dirty-guard, live widget preview, card skeletons+dots+search, Field-kit a11y, source filters/inline errors, template tones (skip: unarchive, no endpoint). Inbox+chat: preview line (md-stripped), mobile consolidation, msg time+copy, tel/wa.me links, 44px forms, role=log+reconnect strip+draft restore+thumbs-down note+light-color guard+watchdog, code copy, +N citations. Business: appt mobile slot+sheet, leads kbd+no fixed widths, contacts avatar honesty, channels gating+triad, billing band+DataTable+renewal, settings hash tabs+InputOTP+noValidate+match indicator+cap, help highlights. Marketing: global-error dark+brand, comparison sr-only fix+hover gate, marquee kbd pause, pricing per-plan CTAs+honest annual, header choreography, login elevation+mobile brand, legal TOC, footer single-source+mini-CTA, brand passes, viewportFit. widget.js: mirrored geometry, WCAG contrast+touch, launcher unread badge (closed-panel poll), safe rich-text renderer, cap+counter+restore, localized attribution, style dedupe, boot-race FIXED (isConnected staleness + sweep removes tags) — verified landing/dashboard lifecycle. Auth: InputOTP, password hint, mode transition, aria-busy, menu skeleton. In-flight fixes: coverage tone semantic, preview md strip, widget boot regression caught+fixed. tsc 0/lint 0/vitest 300/i18n 1363=1363/browser AR-EN×dark×desktop+390px zero overflow+live AI streaming+widget lifecycle | EP6 | high | ISSUE-090 |
| ISSUE-090 | closed | 090-e2e-ux-polish-orphans-dead-code-shadcn-sweep.md | "100% polished UX/UI end-to-end + shadcn upgrade": 3 parallel read-only audits → tsc was failing ~35 errors ALL in orphaned surfaces. Deleted 17 dead files (sections.tsx 935-line zero-importer monolith, campaigns view+4 API routes — send fabricates delivered counters, honesty rule, insights API, login-client, help-sheet w/ stale upload claim, carousel/form/logo-img/list-controls/brand-loader/gated-button/chart-config, Radix toast trio — sonner is the one system, lib/nav-config duplicate) + fixed webhook-replay test imports to renamed API. WIRED Contacts journey end-to-end (types/api.contacts/chatfix dict registered/View/nav BookUser/view-host/overview map + SearchField/ErrRetry/gap/ring polish). ⌘K palette LIVE (shell/nav-config import, cmd.* dicts, store agentWizardOpen flag, app-shell mount + trigger, agents-view consume; create-agent wizard cross-view verified). Share page: chip border no-op fixed, markdown LIVE (react-markdown+remark-gfm, bold/list/mailto verified on a real reply), timestamps via thread rows + SSE done frame (ai.ts StreamEvent.createdAt), composer auto-grow, BrandMark on unavailable card, CHROME.hoverMuted. Sweep: Spinner+disabled ×7 sites, WA phone live-validation reachable, danger zone→Alert destructive, sandbox→Alert, workspace Field grammar, webhook live hints, platform zero-state+badge-dedupe+kbd affordance, overview 5/6-col KPI hole, 8 focus-ring sites, bell unread aria-label, /login lang switcher, PageHeader wrap, globals cleanup (.font-display/.text-balance), legal reading surface+last-updated, /help metadata, audit-tab alignment, service-tag X button, hero nested role. DB drift repaired non-destructively (Invite tokenHash/tokenPrefix backfill, 4 duplicate Contact rows merged oldest-keeper) — login 500s gone. Rejected w/ rationale: next/font, cookie-sync error boundaries, data-table EmptyState-in-cell. tsc 0 (was 35e)/lint 0e/browser AR-EN×light-dark×desktop+390px: zero overflow, contacts+palette+markdown+timestamps verified live | EP6 | high | ISSUE-087, ISSUE-089 |
| ISSUE-089 | closed | 089-repo-cleanup-homepage-motion-law.md | "Clean up the repo + premium homepage": 8 oversized files (684–918 ln) split into 44 modules under ISSUE-087 protocol (chat-client/leads/app-shell/auth-panel client splits; ingest/chat-engine → fetch-guard/crawler/sse/directives/locks with facade re-exports; source-manager/agent-wizard step files) — public APIs byte-stable, security invariants verbatim, single-owner mutex Maps, AGENTS.md pin repointed, dead termsPreview deleted; homepage motion-law fix: hero converged 6 infinite loops → 1 ambient moment (scripted chat demo), AnimatedGridPattern→static .grid-pattern (component+registry entry removed), .gradient-pan→.gradient-text, ping/pulse/badge-float static; conversion pass: hero pills de-duplicated vs FactsBand (trustTrial maps to real TRIAL plan), all primary CTAs rounded-full (header h-8/pricing h-11/hero h-12), comparison trailing CTA pair, mobile Sheet sign-in, pricing numerals 4xl, capabilities h2 added, TrustStrip 3xl/4xl + quotes→dict export TRUST_QUOTES (6 illustrative personas), HowItWorks rail 46px CSS-var derivation, Solutions scenario aria-visible, FAQ text-sm, card-hover removed from static landing tiles, footer contact row (real sales mailbox; no CR/VAT fabrication); tsc 0/lint 0e/289 tests/browser AR-EN×light-dark×1440+390: zero overflow, zero console errors, /login golden path + RTL verified | EP6 | high | ISSUE-087, ISSUE-088 |
| ISSUE-088 | closed | 088-homepage-premium-header-pass.md | Homepage premium pass: scroll-reactive header — one passive rAF listener drives glass intensification (scrolled shadow), reading-progress hairline (scaleX, origin-left rtl:origin-right = grows from reading start both directions) and scroll-spy (35%-viewport reading line → text-foreground + 2px primary underline + aria-current=location on desktop, tinted row in mobile Sheet; SSR-neutral initial state, header height unchanged); trust strip persona row → initials Avatar fallback (no fabricated photos, honesty note stands) + stacked name/role; comparison row hover tint; popular plan card primary wash; no new deps (BorderBeam stays banned 082, hero keeps single spotlight moment); tsc 0/lint 0e/289 tests/browser AR-EN×light-dark×1440+390px: spy+hairline direction verified both ways, no overflow/no console errors | EP5 | high | ISSUE-087 |
| ISSUE-087 | closed | 087-repo-hygiene-split-oversized-files.md | User directive "clean up the repo, fix massive files": settings-view 1979→58-shell+6 tabs (consts co-located; key=activeOrg reset + dirty coupling intact), agent-detail 1928→411-container+5 tabs+pure custom-actions.ts 121 (vestigial CustomAction/WidgetConfigEx/AgentActionsEx dropped vs @/lib/types after verification), inbox-view 1199→408-orchestrator+5 presentational panes (ALL state/queries/mutations/deep-link stay in orchestrator; MessageScroller key + query-key namespacing intact), marketing/sections.tsx 935→deleted→sections/ 12 per-section files+shared.tsx (landing/site-header importers updated); verbatim sed extraction diff-checked, zero-prop app-shell contracts untouched, no barrels, no cycles; largest repo file now 763 lines; tsc 0 per split/lint 0e/289 tests/browser smoke AR-EN light-dark mobile | EP6 | high | [] |
| ISSUE-086 | closed | 086-landing-demo-self-heal.md | Landing demo widget self-heal: found live (public-demo session 404 on unseeded DB — fresh sandbox/first prod boot; publish+serve flow don't seed) → findAgentForWidget() heals ONLY a missing public-demo row (mirrors demo-login self-heal; existing paused/draft rows = operator state; non-demo ids never trigger seeding), wired into session+config widget routes, semantics/CORS/limits unchanged; 3 new tests (fast path/no-seed/delete→heal→ACTIVE); tsc 0/lint 0e/289 tests/live 404→200/browser: launcher+session 200+greeting+grounded streamed answer w/ citations | EP6 | high | [] |
| ISSUE-046 | open | 046-ux-audit-leftovers.md | UX audit leftovers — items 2/4/5 DELIVERED 2026-11-14 (sessions UI: GET+DELETE /api/auth/sessions, Session.userAgent device hint, AUTH_SESSION_REVOKE audit, Settings>Security devices card; sidebar legal links row mt-auto aside+Sheet; inbox conversationId server-scoped lookup on leads/appointments) — items 1 (needs 022 dict-arrays), 3 (legal review), 6 (help dedup) remain | EP6 | low | ISSUE-022 |
| ISSUE-085 | closed | 085-premium-registry-adoption.md | User directive "use popular free premium registries": adopted Magic UI ShimmerButton (MIT) → FinalCta via inspect-before-installing (upstream hardcoded colors/non-stock keyframes/corrupted class fixed; token colors, hover-gated sweep per motion law, kit grammar, reduced-motion 2 belts); TW4 finding recorded (--animate-* @theme tokens required for group-hover: variants); rejected w/ reasons: NumberTicker (078/081), AvatarStack (fabrication+budget), logo cloud (WASIL 2.0), BorderBeam family (082), Tremor (new dep), Aceternity Spotlight (low ROI), Origin/Kibo/diceUI (no fit); wasil-shimmer-button.json → 3 catalog items; tsc 0/lint 0e/275 tests/AR-EN×light-dark+mobile sweep/focus+click→auth/detector clean | EP5 | medium | ISSUE-083 |
| ISSUE-084 | closed | 084-mission-final-report.md | Mission section 7 — final A–E report at docs/shadcn-mission-report.md: A rules now governing UI work (D24/D25, styling laws, registry protocol, motion law) · B sourcing decisions table (adopted/rejected/paywalled with evidence, 0 deps added) · C delivered work 072→083 · D quality-gate evidence (tsc/lint/275 tests/browser sweeps/detector per turn) · E honest open risks (Safari unverified, public link pending authorized publish, catalog size, RTL-by-convention-not-CI); letter-mapping declared in-report | EP5 | medium | ISSUE-083 |
| ISSUE-083 | closed | 083-agents-rules-internal-registry-eval.md | Mission section 6: AGENTS.md consolidation (sandbox law → today's contract: dev :3000, build banned in-sandbox, publish platform-only; registry-block adoption protocol + motion law from 078–082; UI gates + impeccable detector; stale ID counter fixed) + internal registry eval with CLI experiments (path-only items = consumer-cwd-relative + silent no-op trap; inline-content = portable offline, verified 2/2 in throwaway project) → D25 adopted refining D24: minimal generator registry/build.ts → registry/dist from live sources (drift impossible by construction), catalog = vendored marquee + animated-grid-pattern, bun run registry:build, stock-CLI consume; tsc 0/lint 0e-7w (2 new no-console, seed.ts class)/275 tests/generator idempotent | EP5 | medium | ISSUE-082 |
| ISSUE-082 | closed | 082-remove-border-beam-artifact.md | User-reported (screenshot): @magicui border-beam renders as raw ~60px gradient square traveling the card border (hero chat + pricing popular) — vendored mask `[mask:…]+[mask-composite:intersect]+[mask-clip:…]` degrades to no-clip when composite loses generated-CSS order vs `mask` shorthand reset → removed everywhere per user, not repaired: deleted ui/border-beam.tsx (−1 component, 0 deps), popular plan keeps ring+badge+shadow, hero keeps spotlight as single authored moment; tsc 0/lint 0/275 tests/browser AR dark worst-case clean+EN light+390px+FAQ interaction+impeccable detect [] | EP5 | high | ISSUE-078 |
| ISSUE-081 | closed | 081-landing-factsband-kpi-cards.md | Landing turn 2 — FactsBand → KPI-card band: 4 facts on TILE_SURFACE grammar (registry stats pattern re-derived, registries paywalled), band bg-muted/40, dividers removed, truncate → wrap (Arabic labels clipped), mobile caught in verification (عربي/إنجليزي overflowed 390px by 13px → vertical cards on phones, sm:flex-row up, NO-OVERFLOW re-verified); values stay textual, zero copy/deps; tsc 0/lint 0/275 tests/EN+AR light+AR dark+390px browser | EP5 | medium | ISSUE-080 |
| ISSUE-080 | closed | 080-premium-landing-registry-pick-hero-v2.md | Premium registry pick + hero v2: CLI v5 sweep (@reui/@shadcnblocks paywalled-401 reported, @bundui rich=PRO, @smoothui header-5 concept-only — dark-locked violet + motion dep, @cult-ui shaders-react dep rejected, @aceternity re-rejected) → re-derive premium patterns custom, zero new deps; hero v2 = spotlight beam (conic color-mix --primary, React-gated), live-status badge (animate-ping), trust pills (glass), rounded-full CTAs, EN tracking-tight, hairline divider; copy/behavior untouched; tsc 0/lint 0/275 tests/browser AR+EN light/dark+390px no-overflow | EP5 | medium | ISSUE-078 |
| ISSUE-079 | closed | 079-hero-section-recreation.md | Hero recreation (section-by-section, turn 1): headline accent text-primary → .gradient-pan theme-adaptive teal sheen (paint-only, Arabic shaping intact, direction-free RTL, reduced-motion listed); badge +Sparkles+ring; primary CTA brand shadow + hover lift, outline secondary glass chip + MessageCircle; chat mock ambient glow + two offset card echoes (rtl:-mirrored rotations, DOM-order paint), status dot pulse, beam 70→60; no copy/behavior change; lint 0/tsc 0/275 tests/browser AR-RTL+EN+dark+mobile | EP5 | medium | ISSUE-078 |
| ISSUE-078 | closed | 078-shadcn-registry-landing-blocks.md | shadcn registry landing upgrade — vetted @magicui blocks via CLI search/view (animated-grid-pattern hero bg, border-beam chat mock + pricing popular, marquee testimonial ticker with RTL reverse + edge fade); number-ticker REJECTED (textual facts — no fabricated numerics; registry source has syntax error), blur-fade skipped (existing Reveal covers), aceternity pages rejected (EN-only, breaks RTL/brand); vendored adapted to framer-motion imports — ZERO new dependencies; repeat copies aria-hidden; reduced-motion double-guarded (CSS kill-switch + React gates); lint 0/tsc 0/browser AR-RTL+EN+mobile verified | EP5 | medium | ISSUE-077 |
| ISSUE-077 | closed | 077-landing-tile-grammar-focus.md | Landing engineering pass: TILE_SURFACE const dedupes 9 verbatim tile-surface stacks (issue file reconstructed from CHANGELOG record — work landed, file was missing); pricing popular span → kit Badge (pixel-identical); anchor nav focus management (scrollToSection moves focus + tabIndex targets) | EP5 | high | ISSUE-072 |
| ISSUE-001 | closed | 001-stop-tracking-runtime-db.md | Stop tracking the runtime SQLite DB; add idempotent seed | EP1 | high | — |
| ISSUE-002 | closed | 002-conventional-commits-pr-template.md | Conventional commits + PR template | EP1 | medium | — |
| ISSUE-003 | closed | 003-issue-templates-codeowners.md | Issue templates, labels, CODEOWNERS | EP1 | medium | — |
| ISSUE-004 | open | 004-harden-ci.md | Harden CI (cache, concurrency, test+E2E jobs, artifacts) | EP1 | high | ISSUE-031 |
| ISSUE-005 | open | 005-release-flow.md | Release flow: tags, changelog, GHCR | EP1 | medium | ISSUE-002 |
| ISSUE-006 | closed | 006-agents-md.md | AGENTS.md onboarding for autonomous agents | EP2 | high | — |
| ISSUE-007 | open | 007-definition-of-done.md | Definition of Done + verification protocol | EP2 | high | — |
| ISSUE-008 | closed | 008-consolidate-docs.md | Consolidate docs/ + ADR index | EP2 | medium | ISSUE-001 |
| ISSUE-009 | open | 009-csp-nonce-middleware.md | CSP nonce via middleware (drop unsafe-inline) | EP3 | high | — |
| ISSUE-010 | open | 010-shared-rate-limiting.md | Unify rate limiting; Redis adapter via config | EP3 | high | — |
| ISSUE-011 | closed | 011-security-md-dependabot.md | SECURITY.md + Dependabot | EP3 | high | — |
| ISSUE-012 | closed | 012-webhook-signature-replay-audit.md | Webhook audit + replay tolerance: docs/security-endpoint-audit.md (86 routes triaged, zero unverified mutation, raw-body rule), WhatsApp stale-envelope 300s skip + success-path seen-id cache (providerMessageId backstop unchanged), tests/integration/whatsapp-replay.test.ts (4 pins), live 503 fail-closed matrix; unblocks 027/030 (credential-gated); 265→269 tests | EP3 | critical | — |
| ISSUE-013 | open | 013-session-auth-hardening.md | Session/auth hardening review | EP3 | high | — |
| ISSUE-014 | open | 014-postgres-migrations.md | Prisma migrations baseline + Postgres path | EP4 | high | — |
| ISSUE-015 | open | 015-object-storage-knowledge.md | Object storage for knowledge files | EP4 | medium | ISSUE-014 |
| ISSUE-016 | closed | 016-backup-restore-runbook.md | Backup/restore runbook + drill: scripts/backup.sh (VACUUM INTO snapshot + secret bundle + sha256 manifest, 43 ms) + restore.sh (refuse-live-DB guard, 9 ms), docs/backup-restore-runbook.md, DECISIONS D22, RPO 6h / RTO ≈ 1 min, drill executed on db/drill.db (8-table parity, health db:up 200 in 3s, secrets byte-identity); unblocks 029 | EP4 | high | — |
| ISSUE-017 | open | 017-multi-instance-state-audit.md | Multi-instance shared-state audit | EP4 | medium | ISSUE-010 |
| ISSUE-018 | closed | 018-structured-logging-request-ids.md | Structured logging + request IDs | EP5 | high | — |
| ISSUE-019 | open | 019-sentry-wiring-alert-policy.md | Sentry wiring + alert policy | EP5 | medium | ISSUE-018 |
| ISSUE-020 | open | 020-health-endpoint-uptime.md | Health endpoint depth + uptime monitoring | EP5 | medium | — |
| ISSUE-021 | closed | 021-production-runbooks.md | Production runbooks (5 scenarios) | EP5 | high | — |
| ISSUE-022 | open | 022-i18n-parity-ci.md | i18n AR/EN parity CI + server messages | EP6 | medium | — |
| ISSUE-023 | open | 023-accessibility-audit.md | Accessibility audit + fixes | EP6 | high | — |
| ISSUE-024 | open | 024-performance-budgets-ci.md | Performance budgets in CI | EP6 | medium | — |
| ISSUE-025 | open | 025-widget-embed-hardening.md | Widget embed hardening (frame-ancestors, versioned loader) | EP6 | high | ISSUE-009 |
| ISSUE-026 | open | 026-help-onboarding-content.md | Help center & onboarding content | EP6 | medium | — |
| ISSUE-027 | open | 027-live-saudi-psp-payments.md | Live Saudi PSP + webhook verification | EP7 | critical | ISSUE-012 |
| ISSUE-028 | open | 028-zatca-e-invoicing.md | ZATCA e-invoicing | EP7 | critical | ISSUE-014, ISSUE-027 |
| ISSUE-029 | open | 029-pdpl-compliance.md | PDPL compliance completion | EP7 | critical | ISSUE-016 |
| ISSUE-030 | open | 030-whatsapp-production.md | WhatsApp production + templates | EP7 | high | ISSUE-012 |
| ISSUE-031 | closed | 031-test-infrastructure-regression-suite.md | Vitest infra + tenant-isolation/security regression suite | EP8 | high | — |
| ISSUE-032 | closed | 032-type-lint-strictness.md | Restore type/lint strictness (noImplicitAny, rules) | EP9 | high | ISSUE-031 |
| ISSUE-033 | open | 033-api-contract-openapi.md | OpenAPI contract for public/widget APIs | EP9 | medium | — |
| ISSUE-046 | open | 046-ux-audit-leftovers.md | UX audit leftovers (help i18n, sessions UI, legal, footer) | EP6 | low | ISSUE-022 |
| ISSUE-034 | open | 034-container-runtime-hardening.md | Container hardening + signal handlers | EP5 | high | ISSUE-014 |
| ISSUE-035 | open | 035-frontend-asset-hygiene.md | next/font, next/image, tailwind config fix | EP6 | medium | — |
| ISSUE-036 | open | 036-production-readiness-gate.md | Production readiness gate (final validation) | EP1 | critical | ISSUE-004, ISSUE-009, ISSUE-011, ISSUE-012, ISSUE-013, ISSUE-014, ISSUE-016, ISSUE-021, ISSUE-025, ISSUE-031, ISSUE-032, ISSUE-033, ISSUE-034 |
| ISSUE-037 | closed | 037-spa-view-error-boundaries.md | SPA view error boundaries | EP6 | medium | — |
| ISSUE-038 | closed | 038-billing-period-daily-reset-bug.md | Billing period is DAY-granular — monthly caps reset daily (found by ISSUE-031 suite) | EP6 | high | — |
| ISSUE-039 | closed | 039-mapped-ipv6-ssrf-bypass.md | SSRF blocklist bypass via IPv4-mapped IPv6 hex literals (found by ISSUE-031 suite) | EP3 | high | — |
| ISSUE-047 | closed | 047-shadcn-polish-wave-agent-avatar-input.md | shadcn polish wave: kit refresh (10 comps), avatar gradient redesign, destructive user menu, wizard RadioGroup/Alert, Input sweep | EP9 | high | ISSUE-040, ISSUE-041 |
| ISSUE-048 | closed | 048-auth-ux-brand-logo.md | Auth UX review + shared BrandMark (platform logo at 8 surfaces) + CreateOrgPanel polish | EP6 | high | ISSUE-047 |
| ISSUE-049 | closed | 049-wasil-brand-restore-cache-proof.md | Restore Wasil brand after rollback: inline-SVG BrandMark (cache-proof) + file-convention favicon, zero /logo.svg fetches | EP9 | high | ISSUE-048 |
| ISSUE-050 | closed | 050-auth-dedicated-page.md | Expert review → dedicated /login page (dialog retired): provider reuse, CTA intents, legacy deep-link shim, token refresh-resilience, 2FA error targeting, Try-the-agent widget fix | EP9 | high | ISSUE-048, ISSUE-049 |
| ISSUE-051 | closed | 051-brandmark-hydration-stable-id.md | Fix BrandMark hydration mismatch (useId skew → static gradient id), route loading.tsx shows the real mark, delete poisoned /logo.svg path (now 404s) | EP9 | critical | ISSUE-049 |
| ISSUE-052 | closed | 052-user-avatar-best-practices.md | User avatar best-practice review: AR "ال" initials fix (عر not عا), grapheme/email-safe derivation, size-scaled typography (numeric size prop), root aria-hidden | EP9 | medium | ISSUE-047, ISSUE-049 |
| ISSUE-053 | closed | 053-avatar-user-menu-best-practices.md | Avatar & menu: registry audit (kit ahead via RTL fixes), keyboard sign-out fix (onClick→onSelect), named aria-label, rotating chevron, ADMIN-gated Settings item, separator, collisionPadding | EP9 | high | ISSUE-052, ISSUE-047 |
| ISSUE-054 | closed | 054-user-menu-redesign.md | User-menu redesign per user feedback: deduplicate links (Help/Settings live only in sidebar), minimal identity header (drop role/staff/org details), w-56, designer-agent implementation | EP9 | medium | ISSUE-053, ISSUE-052 |
| ISSUE-055 | closed | 055-avatar-only-trigger.md | Trigger comparison → avatar-only (shadcn dashboard-01 user-nav pattern; drop name + chevron): size-10 ghost halo, data-state=open feedback, title tooltip, name-aware aria-label kept | EP9 | medium | ISSUE-054, ISSUE-052 |
| ISSUE-056 | closed | 056-design-system-audit.md | Design-system audit (QA + design agents, 44 findings): wave-1 fixes — missing errorDesc dict key, /login hydration via server searchParams, Toaster dir/theme in providers, /help BrandMark, kit RTL batch (alert-dialog/marker/bubble/calendar/toggle-group/input-otp/command/field), Spinner+scroller SR labels, onSelect alignment, tabIndex stops, aria-hidden sweep, stable row keys, copy toasts, billing banner guard | EP9 | high | ISSUE-055, ISSUE-052 |
| ISSUE-057 | closed | 057-error-callout-system.md | Error & callout system: one destructive recipe, Alert info/warning/success variants, 6 query-error shapes → ErrRetry rule | EP9 | high | ISSUE-056 |
| ISSUE-058 | closed | 058-focus-ring-grammar.md | One focus-ring recipe (ring-[3px] ring-ring/50) across kit/app/auth + kit Tabs port | EP9 | high | ISSUE-056 |
| ISSUE-059 | closed | 059-shared-controls.md | Extract FilterChips / IconChip / SearchField to ui-bits; retire 4 chip scales, 5 search geometries | EP9 | high | ISSUE-056 |
| ISSUE-060 | closed | 060-surface-rhythm.md | Card scale (padding/radius), /help route ↔ help-view unification, platform-view skeleton loading | EP9 | medium | ISSUE-056 |
| ISSUE-061 | closed | 061-toast-chrome-kit-policy.md | Toast-tone policy, chat share-page chrome tokens, orphan-kit adopt-or-prune ADR, touch targets, agents-card a11y | EP9 | medium | ISSUE-056 |
| ISSUE-062 | closed | 062-production-readiness-audit.md | Production-readiness audit (4 parallel auditors): 45 findings all dispositioned — SEC-1 invite hash-at-rest, PERF-1 RAG vector cache, analytics 26+6N→31 queries, SQLite WAL, LLM-endpoint rate limits, compliance audit trail, Sentry onRequestError, micro-type tokens, PageSpinner labels, OverviewView lazy + 35 new contract-pin tests | EP9 | high | ISSUE-056, ISSUE-055 |
| ISSUE-063 | closed | 063-production-readiness-audit-r2.md | Production-readiness audit R2 (5 parallel auditors, 44 findings): delivery-time SSRF guardedPublicFetch, 5 schema indexes/uniques + contact dedupe, retention Notification/Analytics purge, 2FA recovery + enable re-auth, re-publish/TOCTOU/takeover fixes, touch-target + lazy-load + selector sweeps, 174→238 tests | EP9 | high | ISSUE-056, ISSUE-062 |
| ISSUE-064 | closed | 064-production-readiness-audit-r3.md | Production-readiness audit R3 (5 parallel auditors, cross-team challenge): per-agent RAG cache key (+pin), Switch RTL mirror, Stripe stale-event replay guards, transfer-ownership TOCTOU, WA thread-resolve lock, cross-origin header strip, cron DEMO_MODE gate, requireApiKey suspension, share-page SSE error copy, inbox 409 refetch, P2034→409, FAILED-ingest toast, touch target, help marker RTL, D20 share card, focus-visible close, inbox index, pragmas, 240→241 tests | EP9 | high | ISSUE-056, ISSUE-063 |
| ISSUE-076 | closed | 076-agent-wizard-field-grammar.md | D24 Field grammar batch 2 — agent creation wizard (13 label-control stacks → Field/FieldLabel, hints → FieldDescription text-xs, tone Select id/htmlFor association, language/response-length RadioGroups gain aria-label); radio-card Labels + step-level error banner + knowledge form-level alert kept by design (no per-field error model); lint 0/tsc 0/275 tests/coordinated build swap/browser E2E AR-RTL+EN+dark+390px, zero console errors | EP5 | high | ISSUE-072 |
| ISSUE-072 | closed | 072-shadcn-ui-engineering-system.md | shadcn UI engineering system: audit via official skill + CLI (already 0 physical classes/semantic tokens clean/33 dialogs titled/state trio uniform); Field-kit adoption pilot (leads add-lead dialog: FieldGroup/Field/FieldLabel/FieldError, data-invalid+aria-invalid pair, role=alert + aria-describedby kept) — the D21-named form-polish pass; sweeps: FieldSeparator auth divider, notification EmptyState, quota Progress, localized Spinner loaders, cn() status dot, size-* pairs; evidenced non-adoptions (Badge-in-button HTML validity, data-icon, RHF+zod, sidebar B5, internal registry) → D24; AGENTS.md permanent UI-engineering section; lint 0/tsc 0/275 tests/coordinated build exit 0 + artifact swap/browser E2E on fresh artifact (AR-RTL+EN+dark+mobile) | EP5 | high | — |
| ISSUE-071 | closed | 071-publish-always-works-production-serving.md | Publish always works: root-caused the public link's permanent 500 to three stacked failures — (1) publish build OOM beside the 1.8GB dev server (third kill at 20:42: RSS-guard restart raced the build's mkdir), (2) HOSTNAME bind bug: Next standalone binds process.env.HOSTNAME (container runtimes always set it) → gateway localhost upstream refused → FC health-check timeout fails every deploy even with a good tarball, (3) hot 1.85MB WAL can tear during packaging cp -a; fixed: port 3000 serves the production standalone build (serve-production.sh boot entrypoint, 174MB vs 1.8GB anon), build script pins hostname='0.0.0.0' in every artifact, watchdog v5.0 race-hardened coordination (early dir+process detection, donor stop, repeated WAL checkpoints, :3000 stays up through publish, post-build artifact swap); E2E: platform build.sh beside live server → exit 0, 56MB tarball, 40/40 health polls 200, zero new OOMs, packaged DB extracted+verified, packaged server.js FC-safe; prod browser E2E landing+login+dashboard+widget; lint 0/tsc 0/275 tests (D23) | EP5 | critical | ISSUE-068 |
| ISSUE-070 | closed | 070-landing-ssr-seo-jsonld.md | Landing SSR (was ssr:false SPA shell — crawlers indexed zero content): page.tsx branches on wasil_session cookie → LandingRoot server-renders the landing (LandingGate promotes to AppGate loader-free on stale cookie) + static import replaces dynamic ssr:false; JSON-LD @graph (Organization/WebSite/SoftwareApplication SAR offers/FAQPage) built from the same plans+dict the page renders (6 pin tests, ENTERPRISE excluded); honest sample-data label on bento chart metrics; dev-DB public-demo agent healed via idempotent demo seed; lint 0/tsc 0/275 tests/browser SSR+AR-RTL+EN+widget E2E+login gold path verified | EP5 | high | ISSUE-069 |
| ISSUE-069 | closed | 069-landing-competitive-upgrade-saudi-templates.md | Landing competitive upgrade (Chatbase gap analysis): honest category-level Comparison section (Arabic-first, SAR flat pricing, WhatsApp day one, AI+human inbox, try-before-signup, 5-min setup — every cell verified against code) + Capabilities band (channels/security facts) + nav/footer anchor + hero SAR-pricing chip + 5 Saudi agent templates in wizard step 1 (prefill description→instructions, greeting, purpose, Saudi tone); browser E2E AR/EN RTL + wizard prefill verified; 269 tests | EP5 | high | — |
| ISSUE-068 | closed | 068-publish-oom-watchdog-standdown.md | Publish pipeline OOM: platform build.sh ran beside live dev → kernel OOM killed the build twice (empty /tmp/build_fullstack_* dirs, dmesg pid 6041) → "problem deploying" 500; watchdog v4.2 build-aware stand-down (stops dev on build detection, resumes after) + restart child closes inherited flock fd (lock-leak) + unconditional self-arm (recycled-pid false positive removed); E2E proof: build.sh beside dev → 43MB tarball, dev auto-returned | EP5 | critical | ISSUE-067 |
| ISSUE-067 | closed | 067-preview-self-arming-watchdog.md | Preview outage fix: sandbox recycle lost the watchdog → next-server ballooned to 2GB anon (preview hung); watchdog self-arms via package.json dev (pidfile fast path) + flock single-instance lock; production artifact verified in-sandbox (build 52s → standalone boots green with D19 fallback firing — the stale deployed 500 clears on next platform publish) | EP5 | high | ISSUE-062 |
| ISSUE-066 | closed | 066-production-readiness-audit-r5.md | Production-readiness audit R5 (3 auditors + independent verifier, ponytail mode): F-17 peer-admin guard on membership DELETE (+2 pins), chat-engine in-lock suspension re-read (+queued-turn pin), transactional knowledge cap (+1 pin), Stripe superseded-subscription cancel_at_period_end, reply-to-RESOLVED 409 terminal-state parity (+2 pins), WhatsApp legacy verify-token timing-safe compare, widget daily ceilings moved below resume, inbox confirm dialogs close-on-settle + state reset on switch, skip-link focusable mains, localized jump-to-end labels (sharepage ar/en), add-source form Enter-submit, color swatches aria-pressed, 2FA cancel clears password, footer Link client-nav; 4 deferrals dispositioned (WhatsApp drop persistence, staff LLM metering, agent-delete cascade, next/font migration); 259→265 tests | EP9 | high | ISSUE-064, ISSUE-065 |
| ISSUE-065 | closed | 065-production-readiness-audit-r4-rtl.md | Production-readiness audit R4 (RTL & Arabic completeness; 3 auditors + independent verifier): OTP placeholder Arabic-joining fix, Western-digit dict standardization (+15 numeral pins), chart tooltip per-lang locale, crawler pluralAr routing (+Few keys), calendar logical range rounding, EmptyTitle rtl:tracking-normal, error digest span, chat SendIcon flip-rtl, dev-FAQ bidi isolates, pagination/breadcrumb/scroll-area/sidebar kit logical classes, dev-only i18n key-leak warn, brand aria-label, 244→259 tests | EP9 | high | ISSUE-063, ISSUE-064 |
| ISSUE-040 | closed | 040-refresh-shadcn-kit-primitives.md | Refresh shadcn kit to current registry; add Field/InputGroup/Spinner/Empty/Item/Kbd | EP6 | high | — |
| ISSUE-041 | closed | 041-retire-ui-bits-hand-rolled.md | Retire hand-rolled ui-bits layer in favor of shadcn primitives | EP9 | high | ISSUE-040 |
| ISSUE-042 | closed | 042-consolidate-toast-sonner.md | Consolidate toast to sonner (radix-base standard) | EP9 | medium | ISSUE-041 |
| ISSUE-043 | closed | 043-adopt-idle-kit-components.md | Adopt idle shadcn kit where it accelerates features (Chart, ScrollArea, ToggleGroup, Calendar, Pagination) | EP6 | medium | ISSUE-041 |
| ISSUE-044 | closed | 044-chat-primitives-migration.md | Migrate chat surfaces to shadcn chat primitives (MessageScroller/Bubble/Trace) | EP6 | high | ISSUE-041, ISSUE-043 |
| ISSUE-045 | closed | 045-styling-rule-sweep.md | Styling rule sweep: space-*→gap, dark:→semantic tokens, animate-pulse→Skeleton | EP9 | low | ISSUE-041, ISSUE-042, ISSUE-043 |

## Execution waves (dependency-safe; within a wave = parallel-safe unless noted)

| Wave | Issues | Notes |
|---|---|---|
| 0 — shadcn/ui epic (skill-driven) | 040 → 041 → {042, 043} → 044 → 045 | Sequential spine 040→041; 042/043 parallel-safe after 041 (different files); 044 last structural; 045 final sweep. Verify each with test/lint/typecheck + browser spot-check. |
| 1 — foundations (docs/process/tests) | 002, 003, 006, 007, 011, 016, 020, 021, 022, 023, 031, 032, 033 | All parallel-safe; 032 after 031 (same wave). 023 touches many view files — run solo or coordinate. |
| 2 — security & CI core | 004 (after 031), 005 (after 002), 008 (after 001), 010, 012, 013, 014, 018, 024, 035, 038, 039 | Conflicts: 010 & 014 & 013 all touch `src/lib/server/*` — parallel-safe (different files), coordinate on `config.ts` (010). 038 touches `usage.ts` only; 039 touches `ingest.ts` only — both parallel-safe and unblock nothing. |
| 3 — scale, embed & resilience | 009, 015 (after 014), 017 (after 010), 025 (after 009), 026, 034 (after 014), 037 | 009 → 025 (both touch CSP config). 037 touches `app-shell.tsx` only — parallel-safe. |
| 4 — external prerequisites | 027 (after 012), 028 (after 027), 029 (after 016), 030 (after 012) | Blocked on credentials/legal; prepare code behind flags. |
| 5 — gate | 036 | Runs last; re-validates everything. |

## Agent contract

1. Read the issue; the do-not-regress invariants below are binding.
2. Check `depends_on`; if open, stop and report.
3. Inspect existing files before modifying; extend, never rebuild working functionality.
4. Obey **Do Not Modify** scopes; keep diffs minimal.
5. Verification in sandbox: `bun run lint`, `bun run typecheck`, `bun run test`,
   targeted browser checks. **Never `next build` beside the dev server** (D18b) — build
   verification happens in CI (ISSUE-004). Use `scripts/load-validate.sh` for memory/hot-path changes.
6. Never bypass failing checks, disable security controls, or claim done without running the
   issue's self-verification commands and pasting output.
7. Update the issue's checkboxes in the PR description; link evidence.
8. Shared files: `docs/decisions/DECISIONS.md` (root stub remains) — aim ADR entries there.
   `.env.example` (010, 014, 015, 018, 019, 020, 027, 030, 034) and `ci.yml` (004 owns; 019,
   022, 024 add) are multi-issue files — coordinate, one edit wins.

## Mission Control protocol (ISSUE-098 / D27)

- `mission/state.json` is the persistent product-delivery source of truth (not
  conversation memory). Milestones/blocks/gates update **when work lands**, not from
  memory: after closing/reopening an issue that maps to a milestone, edit the
  milestone status/evidence (status vocabulary + evidence schema in
  `src/lib/mission/schema.ts`), then run `bun run mission:reconcile`.
- Evidence is mandatory for any `verified` claim: test file, ADR, commit pin, or
  issue ref. No evidence → `implemented`, never `verified`. Unknown ≠ passed.
- Reconcile cross-checks tracker refs + commit pins and flags drift; `--with-tests`
  runs the regression suite and demotes verified→implemented when it fails
  (auto-reopen of previously verified work).
- Human approval gates for production release live in `docs/constitution.md` §4 —
  GATE failures block release by law, not by dashboard color.

## Do-not-regress invariants (binding on every issue)

- CSRF same-origin proof enforced inside `requireAuth/requireUser/requirePlatformAdmin`
  (`guard.ts`) — never add routes that bypass the guard (D15).
- Org scoping: orgId resolved server-side from the session only — never trust client-supplied
  orgId.
- Webhook HMAC verification fail-closed (`webhooks/whatsapp`) — keep fail-closed semantics.
- SSE pipeline disconnect-safe with localized error frames (`chat-engine.ts`).
- Quota reserve → settle → release (D16); failed turns never bill.
- Chat directive tokens `[[LEAD]] [[APPT]] [[ESCALATE]]` drive the handoff contract — never
  rename or scrub from persisted rows.
- Regression suite stays green: `bun run test`; extend pins when changing auth/tenancy/quota/
  SSRF/webhook behavior.
- i18n dict discipline: keys never renamed; AR + EN in sync (`src/lib/i18n/dicts/`).

## Residual risks (carry into execution)

- Redis limiter under real load is UNVERIFIED — exercised by ISSUE-010 verification.
- Docker runtime hardening (ISSUE-034) is verifiable only in CI/local-docker, not this sandbox.
- OpenAPI (ISSUE-033) will drift unless regenerated on route changes — mitigate via a CI check in ISSUE-004.
- Postgres migration (ISSUE-014) needs a real staging environment beyond compose.
- Backlog completion ≠ production readiness — the gate is ISSUE-036.
